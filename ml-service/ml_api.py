"""
Credit Card Fraud Detection - FastAPI ML Service (v2 Real-World Features)
=========================================================================
Active Model:
  ml-service/models/new_realworld_model/
    - pipeline.pkl (preprocessing ColumnTransformer + trained classifier; NO SMOTE)
    - model.pkl
    - preprocessing.pkl
    - model_metadata.json
    - metrics.json
    - feature_importance.json

Historical Archive (STRICTLY READ-ONLY — NEVER used for predictions):
  ml-service/models/old_pca_model/
    - model_metadata.json
    - metrics.json
    - feature_importance.json

Endpoints:
  GET  /health
  GET  /model/overview
  GET  /model/metrics
  GET  /model/feature-importance
  GET  /model/options
  GET  /model/legacy
  POST /predict
  POST /predict/bulk
"""

from __future__ import annotations

import json
import math
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, Optional

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field, field_validator

BASE_DIR = Path(__file__).resolve().parent
NEW_MODEL_DIR = BASE_DIR / "models" / "new_realworld_model"
OLD_MODEL_DIR = BASE_DIR / "models" / "old_pca_model"

NUMERIC_COLS = [
    "AMT",
    "prev_tx_count",
    "prev_tx_total",
    "prev_avg_amount",
    "amount_vs_prev_avg_diff",
    "amount_to_prev_avg_ratio",
    "has_prev_history",
    "window_total_amount",
]
CATEGORICAL_COLS = ["TYPE", "A1", "A3"]
ALL_FEATURE_COLS = NUMERIC_COLS + CATEGORICAL_COLS

state: dict[str, Any] = {
    "pipeline": None,
    "metadata": None,
    "metrics": None,
    "feature_importance": None,
    "preset_map": {},
    "legacy": None,
    "load_error": None,
}


def _read_json_if_exists(path: Path) -> Optional[dict[str, Any]]:
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def load_artifacts() -> None:
    state.update(
        {
            "pipeline": None,
            "metadata": None,
            "metrics": None,
            "feature_importance": None,
            "preset_map": {},
            "legacy": None,
            "load_error": None,
        }
    )

    old_meta = _read_json_if_exists(OLD_MODEL_DIR / "model_metadata.json")
    old_metrics = _read_json_if_exists(OLD_MODEL_DIR / "metrics.json")
    old_imp = _read_json_if_exists(OLD_MODEL_DIR / "feature_importance.json")
    if old_meta:
        old_meta["model_status"] = "archived"
        old_meta["prediction_enabled"] = False
        old_meta["warning"] = (
            "This is the retained PCA model archive. Its evaluation data is available "
            "for review, but its prediction pipeline is not enabled by this service."
        )
        state["metadata"] = old_meta
    if old_metrics:
        old_metrics["model_status"] = "archived"
        old_metrics["warning"] = (
            "These are evaluation results for the archived PCA model and do not describe an active prediction service."
        )
    state["metrics"] = old_metrics
    if old_imp:
        old_imp["model_status"] = "archived"
        old_imp["warning"] = (
            "These importance values belong to the archived PCA model. V1–V28 are anonymized components."
        )
    state["feature_importance"] = old_imp
    if old_meta or old_metrics or old_imp:
        state["legacy"] = {
            "model_version": "v1-pca-archived",
            "read_only": True,
            "note": "Archived PCA model information is available for review; predictions are disabled.",
            "overview": old_meta,
            "metrics": old_metrics,
            "feature_importance": old_imp,
        }

    pipeline_path = NEW_MODEL_DIR / "pipeline.pkl"
    if not pipeline_path.exists():
        state["load_error"] = (
            "No active prediction pipeline is installed. Archived model overview, "
            "evaluation metrics, and feature importance remain available."
        )
        return

    try:
        state["pipeline"] = joblib.load(pipeline_path)
        metadata = _read_json_if_exists(NEW_MODEL_DIR / "model_metadata.json")
        state["metadata"] = metadata
        state["metrics"] = _read_json_if_exists(NEW_MODEL_DIR / "metrics.json")
        state["feature_importance"] = _read_json_if_exists(NEW_MODEL_DIR / "feature_importance.json")

        if metadata and metadata.get("options", {}).get("behaviour_presets"):
            state["preset_map"] = {
                preset["id"]: preset for preset in metadata["options"]["behaviour_presets"]
            }

    except Exception as exc:  # pragma: no cover
        state["pipeline"] = None
        state["load_error"] = f"Failed to load new real-world ML artifacts: {exc}"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    load_artifacts()
    yield


app = FastAPI(
    title="Credit Card Fraud Detection ML Service (v2 Real-World)",
    description="FastAPI service serving the real-world-feature fraud detection pipeline while isolating the historical v1 PCA model.",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class RealWorldTransactionInput(BaseModel):
    amount: float = Field(..., ge=0, description="Transaction Amount (AMT)")
    country_code: str = Field(..., min_length=1, max_length=16, description="Coded Country / Region Code (A1)")
    channel_code: str = Field(..., min_length=1, max_length=16, description="Coded Channel / Mode Code (A3)")
    transaction_type: str = Field(..., min_length=1, max_length=16, description="Coded Transaction Type (TYPE)")
    behaviour_preset: Optional[str] = Field(
        default="normal_history",
        description="Dataset-derived previous behaviour preset ID",
    )
    prev_tx_count: Optional[int] = Field(default=None, ge=0, le=1000)
    prev_tx_total: Optional[float] = Field(default=None, ge=0)

    @field_validator("amount")
    @classmethod
    def check_finite_amount(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Transaction amount must be a finite number.")
        return float(value)

    @field_validator("prev_tx_total")
    @classmethod
    def check_finite_prev_total(cls, value: Optional[float]) -> Optional[float]:
        if value is not None and not math.isfinite(value):
            raise ValueError("Previous transaction total must be a finite number.")
        return float(value) if value is not None else None


class BulkRealWorldRequest(BaseModel):
    transactions: list[RealWorldTransactionInput] = Field(..., min_length=1, max_length=5000)


def compute_risk_level(probability: float) -> str:
    thresholds = (state["metadata"] or {}).get("risk_thresholds", {})
    low_max = float(thresholds.get("low_max", 0.30))
    medium_max = float(thresholds.get("medium_max", 0.70))
    if probability < low_max:
        return "Low"
    if probability < medium_max:
        return "Medium"
    return "High"


def resolve_behaviour(tx: RealWorldTransactionInput) -> tuple[float, float, str]:
    if tx.prev_tx_count is not None and tx.prev_tx_total is not None:
        return float(tx.prev_tx_count), float(tx.prev_tx_total), "custom"

    preset_id = tx.behaviour_preset or "first_transaction"
    preset = state["preset_map"].get(preset_id)
    if preset is None:
        raise HTTPException(
            status_code=422,
            detail=(
                f"Invalid behaviour_preset '{preset_id}'. "
                f"Valid options: {list(state['preset_map'].keys())}, "
                "or provide explicit prev_tx_count and prev_tx_total."
            ),
        )
    return float(preset["prev_tx_count"]), float(preset["prev_tx_total"]), preset_id


def build_feature_row(tx: RealWorldTransactionInput) -> tuple[dict[str, Any], dict[str, Any]]:
    prev_tx_count, prev_tx_total, resolved_mode = resolve_behaviour(tx)
    amt = float(tx.amount)
    has_prev_history = 1 if prev_tx_count > 0 else 0
    prev_avg_amount = prev_tx_total / max(prev_tx_count, 1.0) if prev_tx_count > 0 else 0.0
    amount_vs_prev_avg_diff = amt - prev_avg_amount if prev_tx_count > 0 else 0.0
    amount_to_prev_avg_ratio = amt / (prev_avg_amount + 1.0) if prev_tx_count > 0 else 1.0
    window_total_amount = amt + prev_tx_total

    model_row = {
        "AMT": amt,
        "prev_tx_count": prev_tx_count,
        "prev_tx_total": prev_tx_total,
        "prev_avg_amount": prev_avg_amount,
        "amount_vs_prev_avg_diff": amount_vs_prev_avg_diff,
        "amount_to_prev_avg_ratio": amount_to_prev_avg_ratio,
        "has_prev_history": has_prev_history,
        "window_total_amount": window_total_amount,
        "TYPE": str(tx.transaction_type).strip(),
        "A1": str(tx.country_code).strip(),
        "A3": str(tx.channel_code).strip(),
    }

    behaviour_summary = {
        "mode": resolved_mode,
        "prev_tx_count": int(prev_tx_count),
        "prev_tx_total": round(prev_tx_total, 2),
        "prev_avg_amount": round(prev_avg_amount, 2),
        "window_total_amount": round(window_total_amount, 2),
        "amount_vs_prev_avg_diff": round(amount_vs_prev_avg_diff, 2),
        "amount_to_prev_avg_ratio": round(amount_to_prev_avg_ratio, 4),
    }
    return model_row, behaviour_summary


def require_pipeline():
    if state["pipeline"] is None:
        raise HTTPException(
            status_code=503,
            detail=state["load_error"] or "New real-world ML model is not loaded.",
        )
    return state["pipeline"]


def score_transactions(rows: list[RealWorldTransactionInput]) -> list[dict[str, Any]]:
    pipeline = require_pipeline()
    model_rows = []
    behaviours = []
    for tx in rows:
        mr, bh = build_feature_row(tx)
        model_rows.append(mr)
        behaviours.append(bh)

    X_df = pd.DataFrame(model_rows, columns=ALL_FEATURE_COLS)
    preds = pipeline.predict(X_df)
    probs = pipeline.predict_proba(X_df)[:, 1] if hasattr(pipeline, "predict_proba") else None

    metadata = state["metadata"] or {}
    results: list[dict[str, Any]] = []
    for idx, pred_raw in enumerate(preds):
        pred_class = int(pred_raw)
        prob_val = round(float(np.clip(probs[idx], 0.0, 1.0)), 6) if probs is not None else float(pred_class)
        risk_level = compute_risk_level(prob_val)
        results.append(
            {
                "prediction": "Fraud" if pred_class == 1 else "Genuine",
                "prediction_class": pred_class,
                "prediction_label": "Fraud" if pred_class == 1 else "Genuine",
                "fraud_probability": prob_val,
                "risk_level": risk_level,
                "model_version": "v2-realworld",
                "model_name": metadata.get("model_name"),
                "behaviour_features": behaviours[idx],
            }
        )
    return results


@app.get("/health")
def health() -> dict[str, Any]:
    if state["pipeline"] is None:
        return {
            "status": "degraded",
            "model_loaded": False,
            "model_version": None,
            "model_name": None,
            "message": state["load_error"] or "Model not loaded.",
            "legacy_archive_available": state["legacy"] is not None,
        }
    metadata = state["metadata"] or {}
    return {
        "status": "ok",
        "model_loaded": True,
        "model_version": "v2-realworld",
        "model_name": metadata.get("model_name"),
        "algorithm": metadata.get("algorithm"),
        "features": ALL_FEATURE_COLS,
        "legacy_archive_available": state["legacy"] is not None,
    }


@app.get("/ready")
def ready() -> dict[str, Any]:
    """Readiness check for callers that require an active prediction model."""
    if state["pipeline"] is None:
        raise HTTPException(status_code=503, detail=state["load_error"] or "Model not loaded.")
    return {"status": "ready", "model_loaded": True}


@app.get("/model/overview")
def model_overview() -> dict[str, Any]:
    if state["metadata"] is None:
        raise HTTPException(status_code=503, detail="New real-world model_metadata.json not found.")
    return state["metadata"]


@app.get("/model/options")
def model_options() -> dict[str, Any]:
    if state["metadata"] is None:
        raise HTTPException(status_code=503, detail="New real-world model metadata not found.")
    return {
        "model_version": "v2-realworld",
        "options": state["metadata"].get("options", {}),
        "field_limitations": state["metadata"].get("field_limitations", {}),
    }


@app.get("/model/metrics")
def model_metrics() -> dict[str, Any]:
    if state["metrics"] is None:
        raise HTTPException(status_code=503, detail="New real-world metrics.json not found.")
    return state["metrics"]


@app.get("/model/feature-importance")
def model_feature_importance() -> dict[str, Any]:
    if state["feature_importance"] is None:
        raise HTTPException(status_code=503, detail="New real-world feature_importance.json not found.")
    return state["feature_importance"]


@app.get("/model/legacy")
def model_legacy() -> dict[str, Any]:
    if state["legacy"] is None:
        raise HTTPException(status_code=404, detail="Historical Version 1 PCA model archive not found.")
    return state["legacy"]


@app.post("/predict")
def predict_single(transaction: RealWorldTransactionInput) -> dict[str, Any]:
    return score_transactions([transaction])[0]


@app.post("/predict/bulk")
def predict_bulk(payload: BulkRealWorldRequest) -> dict[str, Any]:
    predictions = score_transactions(payload.transactions)
    return {
        "count": len(predictions),
        "model_version": "v2-realworld",
        "predictions": predictions,
    }
