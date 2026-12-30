"""
Member 1 - FastAPI Machine Learning Inference Service
=====================================================
Serves real trained model artifacts located in ml-service/:
  - fraud_model.pkl
  - scaler.pkl
  - model_metadata.json
  - metrics.json
  - feature_importance.json

Supports BOTH:
  1. 8-feature models trained with train_model.py (V1, V2, V3, V4, V10, V14, V17, Amount)
  2. 30-feature uploaded XGBClassifier (Time, V1..V28, Amount) with StandardScaler on [Time, Amount]
     - Accepts the 8 required features from the web app (plus optional Time / V5..V28 if provided)
     - Defaults omitted features to 0.0 and preserves exact model.feature_names_in_ order

Endpoints:
  GET  /health
  GET  /model/overview
  GET  /model/metrics
  GET  /model/feature-importance
  POST /predict
  POST /predict/bulk

NOTE:
  - SMOTE is NEVER applied during inference.
  - This service NEVER fabricates predictions, probabilities, or metrics if artifacts are missing.
"""

from __future__ import annotations

import json
import math
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field, field_validator

BASE_DIR = Path(__file__).resolve().parent
REQUIRED_FEATURES = ["V1", "V2", "V3", "V4", "V10", "V14", "V17", "Amount"]

MODEL_PATH = BASE_DIR / "fraud_model.pkl"
SCALER_PATH = BASE_DIR / "scaler.pkl"
METADATA_PATH = BASE_DIR / "model_metadata.json"
METRICS_PATH = BASE_DIR / "metrics.json"
IMPORTANCE_PATH = BASE_DIR / "feature_importance.json"

artifacts: dict[str, Any] = {
    "model": None,
    "scaler": None,
    "model_features": REQUIRED_FEATURES,
    "scaler_features": [],
    "metadata": None,
    "metrics": None,
    "feature_importance": None,
    "load_error": None,
}


def load_artifacts() -> None:
    artifacts["model"] = None
    artifacts["scaler"] = None
    artifacts["model_features"] = REQUIRED_FEATURES
    artifacts["scaler_features"] = []
    artifacts["metadata"] = None
    artifacts["metrics"] = None
    artifacts["feature_importance"] = None
    artifacts["load_error"] = None

    if not MODEL_PATH.exists():
        artifacts["load_error"] = (
            "fraud_model.pkl not found in ml-service/. "
            "Run 'python train_model.py --data creditcard.csv' or place trained artifacts in ml-service/."
        )
        return

    try:
        model = joblib.load(MODEL_PATH)
        artifacts["model"] = model

        if hasattr(model, "feature_names_in_"):
            artifacts["model_features"] = [str(col) for col in model.feature_names_in_]
        else:
            artifacts["model_features"] = list(REQUIRED_FEATURES)

        if SCALER_PATH.exists():
            scaler = joblib.load(SCALER_PATH)
            artifacts["scaler"] = scaler
            if hasattr(scaler, "feature_names_in_"):
                artifacts["scaler_features"] = [str(col) for col in scaler.feature_names_in_]
            elif getattr(scaler, "n_features_in_", None) == len(artifacts["model_features"]):
                artifacts["scaler_features"] = list(artifacts["model_features"])

        if METADATA_PATH.exists():
            artifacts["metadata"] = json.loads(METADATA_PATH.read_text(encoding="utf-8"))
        if METRICS_PATH.exists():
            artifacts["metrics"] = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
        if IMPORTANCE_PATH.exists():
            artifacts["feature_importance"] = json.loads(IMPORTANCE_PATH.read_text(encoding="utf-8"))

        # Do not report the known truncated legacy model as an operational model.
        dataset_rows = (artifacts["metadata"] or {}).get("dataset", {}).get("total_rows", 0)
        evaluation = (artifacts["metrics"] or {}).get("evaluation", {})
        if dataset_rows < 280_000 or evaluation.get("fraud_count", 0) < 1:
            artifacts["model"] = None
            artifacts["load_error"] = (
                "The installed model artifacts were not evaluated on a complete dataset containing fraud. "
                "Place the complete creditcard.csv in ml-service/ and retrain with train_model.py."
            )
    except Exception as exc:  # pragma: no cover
        artifacts["model"] = None
        artifacts["load_error"] = f"Failed to load ML artifacts: {exc}"


@asynccontextmanager
async def lifespan(_app: FastAPI):
    load_artifacts()
    yield


app = FastAPI(
    title="Credit Card Fraud Detection ML Service",
    description="FastAPI service exposing real SMOTE-trained ML predictions and evaluation artifacts.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TransactionInput(BaseModel):
    model_config = ConfigDict(extra="allow")

    V1: float
    V2: float
    V3: float
    V4: float
    V10: float
    V14: float
    V17: float
    Amount: float = Field(..., ge=0)

    @field_validator("V1", "V2", "V3", "V4", "V10", "V14", "V17", "Amount")
    @classmethod
    def check_finite(cls, value: float) -> float:
        if not math.isfinite(value):
            raise ValueError("Feature values must be finite numbers.")
        return float(value)


class BulkPredictionRequest(BaseModel):
    transactions: list[TransactionInput] = Field(..., min_length=1, max_length=5000)


def require_model():
    if artifacts["model"] is None:
        raise HTTPException(
            status_code=503,
            detail=artifacts["load_error"] or "ML model is not loaded.",
        )
    return artifacts["model"], artifacts["scaler"]


def predict_rows(rows: list[TransactionInput]) -> list[dict[str, Any]]:
    model, scaler = require_model()
    model_features: list[str] = artifacts["model_features"]
    scaler_features: list[str] = artifacts["scaler_features"]

    # Build DataFrame in the exact column order expected by the loaded model.
    # For 30-feature models receiving the 8-feature web payload, omitted features default to 0.0.
    records: list[dict[str, float]] = []
    for row in rows:
        raw_dict = row.model_dump()
        record: dict[str, float] = {}
        for col in model_features:
            val = raw_dict.get(col, 0.0)
            try:
                num = float(val)
            except (TypeError, ValueError):
                raise HTTPException(
                    status_code=400,
                    detail=f"Optional feature '{col}' must be a finite number.",
                )
            if not math.isfinite(num):
                raise HTTPException(
                    status_code=400,
                    detail=f"Feature '{col}' must be a finite number.",
                )
            record[col] = num
        records.append(record)

    X_df = pd.DataFrame(records, columns=model_features)

    # Apply the exact scaler fitted during training (either subset [Time, Amount] or full feature set)
    if scaler is not None:
        if scaler_features and all(col in X_df.columns for col in scaler_features):
            X_df = X_df.copy()
            X_df[scaler_features] = scaler.transform(X_df[scaler_features])
            X_input = X_df
        elif getattr(scaler, "n_features_in_", None) == X_df.shape[1]:
            X_input = scaler.transform(X_df)
        else:
            X_input = X_df
    else:
        X_input = X_df

    preds = model.predict(X_input)
    probs = model.predict_proba(X_input)[:, 1] if hasattr(model, "predict_proba") else None

    results: list[dict[str, Any]] = []
    for idx, pred_raw in enumerate(preds):
        pred_class = int(pred_raw)
        prob_val = round(float(np.clip(probs[idx], 0.0, 1.0)), 6) if probs is not None else None
        results.append(
            {
                "prediction": pred_class,
                "prediction_label": "Fraud" if pred_class == 1 else "Genuine",
                "fraud_probability": prob_val,
            }
        )
    return results


@app.get("/health")
def health() -> dict[str, Any]:
    if artifacts["model"] is None:
        raise HTTPException(
            status_code=503,
            detail=artifacts["load_error"] or "ML model artifacts not loaded.",
        )
    metadata = artifacts["metadata"] or {}
    return {
        "status": "ok",
        "model_loaded": True,
        "scaler_loaded": artifacts["scaler"] is not None,
        "model_name": metadata.get("model_name") or type(artifacts["model"]).__name__,
        "model_feature_count": len(artifacts["model_features"]),
        "scaler_features": artifacts["scaler_features"],
        "api_features": REQUIRED_FEATURES,
    }


@app.get("/model/overview")
def model_overview() -> dict[str, Any]:
    if artifacts["model"] is None:
        raise HTTPException(status_code=503, detail=artifacts["load_error"] or "A valid evaluated model is not loaded.")
    if artifacts["metadata"] is None:
        raise HTTPException(
            status_code=503,
            detail="model_metadata.json not found. Train or export metadata first.",
        )
    return artifacts["metadata"]


@app.get("/model/metrics")
def model_metrics() -> dict[str, Any]:
    if artifacts["model"] is None:
        raise HTTPException(status_code=503, detail=artifacts["load_error"] or "A valid evaluated model is not loaded.")
    if artifacts["metrics"] is None:
        raise HTTPException(
            status_code=503,
            detail="metrics.json not found. Train or export metrics first.",
        )
    return artifacts["metrics"]


@app.get("/model/feature-importance")
def model_feature_importance() -> dict[str, Any]:
    if artifacts["model"] is None:
        raise HTTPException(status_code=503, detail=artifacts["load_error"] or "A valid evaluated model is not loaded.")
    if artifacts["feature_importance"] is None:
        raise HTTPException(
            status_code=503,
            detail="feature_importance.json not found. Train or export feature importance first.",
        )
    return artifacts["feature_importance"]


@app.post("/predict")
def predict_single(transaction: TransactionInput) -> dict[str, Any]:
    return predict_rows([transaction])[0]


@app.post("/predict/bulk")
def predict_bulk(payload: BulkPredictionRequest) -> dict[str, Any]:
    predictions = predict_rows(payload.transactions)
    return {
        "count": len(predictions),
        "predictions": predictions,
    }
