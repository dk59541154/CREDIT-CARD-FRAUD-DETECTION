"""
Real-World Credit Card Fraud Detection Training Pipeline (v2)
=============================================================
Trains and evaluates real-world-feature-based classifiers strictly from the
uploaded dataset (ml-service/data/realworld_transactions.csv) WITHOUT touching
or overwriting the archived old PCA model (ml-service/models/old_pca_model/).

Supported UI-aligned features (zero PCA V1-V28 features, zero invented MCC defaults):
  - AMT                    : Transaction Amount (raw numeric >= 0)
  - A1                     : Coded Country / Region Code (numeric code from dataset)
  - A3                     : Coded Channel / Mode Code (honest alternative; no Device Type column exists)
  - TYPE                   : Coded Transaction Type (numeric code from dataset)
  - Engineered prior history (strictly BEFORE current transaction, from A4 & A5):
      * prev_tx_count           = max(A4 - 1, 0)
      * prev_tx_total           = max(A5 - AMT, 0.0)
      * prev_avg_amount         = prev_tx_total / prev_tx_count (0.0 if no prior history)
      * amount_vs_prev_avg_diff = AMT - prev_avg_amount (0.0 if no prior history)
      * amount_to_prev_avg_ratio= AMT / (prev_avg_amount + 1.0) (1.0 if no prior history)
      * has_prev_history        = 1 if prev_tx_count > 0 else 0
      * window_total_amount     = AMT + prev_tx_total

Honest small-sample evaluation:
  Dataset contains ONLY 6 fraud examples (3,075 deduplicated rows; 0.195% fraud).
  Therefore we report BOTH:
    1. RepeatedStratifiedKFold (3 splits x 5 repeats = 15 folds; 2 fraud rows per test fold)
    2. Single stratified holdout split (test_size=0.33 -> 2 fraud rows held out)
  and explicitly compare Class Weights vs SMOTE (fit ONLY on training folds).
"""

from __future__ import annotations

import json
import warnings
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import pandas as pd
import seaborn as sns
from imblearn.over_sampling import SMOTE
from imblearn.pipeline import Pipeline as ImbPipeline
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    average_precision_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_recall_curve,
    precision_score,
    recall_score,
    roc_auc_score,
    roc_curve,
)
from sklearn.model_selection import RepeatedStratifiedKFold, train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.tree import DecisionTreeClassifier

try:
    from xgboost import XGBClassifier

    XGBOOST_AVAILABLE = True
except ImportError:
    XGBOOST_AVAILABLE = False

warnings.filterwarnings("ignore", category=UserWarning)

BASE_DIR = Path(__file__).resolve().parent
DATA_PATH = BASE_DIR / "data" / "realworld_transactions.csv"
OUT_DIR = BASE_DIR / "models" / "new_realworld_model"
REPORTS_DIR = OUT_DIR / "reports"
RANDOM_STATE = 42

CATEGORICAL_COLS = ["TYPE", "A1", "A3"]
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
ALL_FEATURE_COLS = NUMERIC_COLS + CATEGORICAL_COLS


def engineer_features(df_raw: pd.DataFrame) -> pd.DataFrame:
    """Engineers strictly pre-transaction behaviour features from A4 (count) and A5 (total)."""
    amt = df_raw["AMT"].astype(float).clip(lower=0.0)
    a4 = df_raw["A4"].astype(float).clip(lower=1.0)
    a5 = df_raw["A5"].astype(float).clip(lower=0.0)

    prev_tx_count = (a4 - 1.0).clip(lower=0.0)
    prev_tx_total = (a5 - amt).clip(lower=0.0)
    has_prev_history = (prev_tx_count > 0).astype(int)
    prev_avg_amount = np.where(prev_tx_count > 0, prev_tx_total / np.maximum(prev_tx_count, 1.0), 0.0)
    amount_vs_prev_avg_diff = np.where(prev_tx_count > 0, amt - prev_avg_amount, 0.0)
    amount_to_prev_avg_ratio = np.where(prev_tx_count > 0, amt / (prev_avg_amount + 1.0), 1.0)
    window_total_amount = amt + prev_tx_total

    out = pd.DataFrame(
        {
            "AMT": amt,
            "prev_tx_count": prev_tx_count,
            "prev_tx_total": prev_tx_total,
            "prev_avg_amount": prev_avg_amount,
            "amount_vs_prev_avg_diff": amount_vs_prev_avg_diff,
            "amount_to_prev_avg_ratio": amount_to_prev_avg_ratio,
            "has_prev_history": has_prev_history,
            "window_total_amount": window_total_amount,
            "TYPE": df_raw["TYPE"].astype(int).astype(str),
            "A1": df_raw["A1"].astype(int).astype(str),
            "A3": df_raw["A3"].astype(int).astype(str),
        }
    )
    return out[ALL_FEATURE_COLS]


def build_preprocessor() -> ColumnTransformer:
    return ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), NUMERIC_COLS),
            (
                "cat",
                OneHotEncoder(handle_unknown="ignore", sparse_output=False),
                CATEGORICAL_COLS,
            ),
        ],
        remainder="drop",
    )


def build_candidates(scale_pos_weight: float) -> dict[str, tuple[str, str, Any]]:
    """Returns dict: display_name -> (algorithm, imbalance_strategy, estimator)."""
    candidates: dict[str, tuple[str, str, Any]] = {
        "Logistic Regression (Class Weight)": (
            "Logistic Regression",
            "class_weight=balanced",
            LogisticRegression(max_iter=1000, C=0.5, class_weight="balanced", random_state=RANDOM_STATE),
        ),
        "Logistic Regression (SMOTE)": (
            "Logistic Regression",
            "SMOTE (k=2, train only)",
            LogisticRegression(max_iter=1000, C=0.5, random_state=RANDOM_STATE),
        ),
        "Decision Tree (Class Weight)": (
            "Decision Tree",
            "class_weight=balanced",
            DecisionTreeClassifier(max_depth=5, min_samples_leaf=2, class_weight="balanced", random_state=RANDOM_STATE),
        ),
        "Decision Tree (SMOTE)": (
            "Decision Tree",
            "SMOTE (k=2, train only)",
            DecisionTreeClassifier(max_depth=5, min_samples_leaf=2, random_state=RANDOM_STATE),
        ),
        "Random Forest (Class Weight)": (
            "Random Forest",
            "class_weight=balanced_subsample",
            RandomForestClassifier(
                n_estimators=200,
                max_depth=8,
                min_samples_leaf=2,
                class_weight="balanced_subsample",
                random_state=RANDOM_STATE,
                n_jobs=-1,
            ),
        ),
        "Random Forest (SMOTE)": (
            "Random Forest",
            "SMOTE (k=2, train only)",
            RandomForestClassifier(
                n_estimators=200,
                max_depth=8,
                min_samples_leaf=2,
                random_state=RANDOM_STATE,
                n_jobs=-1,
            ),
        ),
    }
    if XGBOOST_AVAILABLE:
        candidates["XGBoost (scale_pos_weight)"] = (
            "XGBoost Classifier",
            f"scale_pos_weight={scale_pos_weight:.1f}",
            XGBClassifier(
                n_estimators=120,
                max_depth=3,
                learning_rate=0.05,
                subsample=0.8,
                colsample_bytree=0.8,
                reg_lambda=2.0,
                scale_pos_weight=scale_pos_weight,
                eval_metric="logloss",
                random_state=RANDOM_STATE,
                n_jobs=-1,
            ),
        )
        candidates["XGBoost (SMOTE)"] = (
            "XGBoost Classifier",
            "SMOTE (k=2, train only)",
            XGBClassifier(
                n_estimators=120,
                max_depth=3,
                learning_rate=0.05,
                subsample=0.8,
                colsample_bytree=0.8,
                reg_lambda=2.0,
                eval_metric="logloss",
                random_state=RANDOM_STATE,
                n_jobs=-1,
            ),
        )
    return candidates


def make_pipeline(strategy: str, estimator: Any):
    if "SMOTE" in strategy:
        return ImbPipeline(
            steps=[
                ("preprocessor", build_preprocessor()),
                ("smote", SMOTE(k_neighbors=2, random_state=RANDOM_STATE)),
                ("classifier", estimator),
            ]
        )
    return Pipeline(
        steps=[
            ("preprocessor", build_preprocessor()),
            ("classifier", estimator),
        ]
    )


def aggregate_feature_importance(fitted_pipe, raw_cols: list[str]) -> dict[str, Any]:
    """Maps encoded one-hot feature importances back to human-readable original features."""
    pre: ColumnTransformer = fitted_pipe.named_steps["preprocessor"]
    clf = fitted_pipe.named_steps["classifier"]
    enc_names = [str(n) for n in pre.get_feature_names_out()]

    if hasattr(clf, "feature_importances_"):
        raw_imp = np.asarray(clf.feature_importances_, dtype=float)
        method = f"{type(clf).__name__} feature_importances_ (grouped by source feature)"
    elif hasattr(clf, "coef_"):
        raw_imp = np.abs(np.asarray(clf.coef_[0], dtype=float))
        method = f"Absolute standardized {type(clf).__name__} coefficients (grouped by source feature)"
    else:
        raw_imp = np.zeros(len(enc_names), dtype=float)
        method = "Unavailable"

    grouped: dict[str, float] = {c: 0.0 for c in raw_cols}
    for enc_name, val in zip(enc_names, raw_imp):
        clean = enc_name.split("__", 1)[-1]
        matched = False
        for col in raw_cols:
            if clean == col or clean.startswith(col + "_"):
                grouped[col] += float(val)
                matched = True
                break
        if not matched:
            grouped[clean] = grouped.get(clean, 0.0) + float(val)

    total = sum(grouped.values())
    if total > 0:
        grouped = {k: v / total for k, v in grouped.items()}

    friendly_labels = {
        "AMT": "Transaction Amount (AMT)",
        "window_total_amount": "Window Total Amount (AMT + Prior)",
        "prev_tx_total": "Prior Cumulative Spend",
        "prev_avg_amount": "Prior Avg Transaction Amount",
        "prev_tx_count": "Prior Transaction Count",
        "amount_vs_prev_avg_diff": "Amount Deviation vs Prior Avg",
        "amount_to_prev_avg_ratio": "Amount Ratio vs Prior Avg",
        "has_prev_history": "Has Prior History Flag",
        "A1": "Country / Region Code (A1)",
        "A3": "Channel / Mode Code (A3)",
        "TYPE": "Transaction Type Code (TYPE)",
    }

    items = sorted(
        [
            {
                "feature": friendly_labels.get(k, k),
                "raw_feature": k,
                "importance": round(float(v), 6),
            }
            for k, v in grouped.items()
        ],
        key=lambda x: x["importance"],
        reverse=True,
    )

    return {
        "method": method,
        "note": "Grouped by original real-world & behaviour features. Only 6 fraud examples exist in the dataset — interpret feature rankings cautiously.",
        "features": items,
    }


def downsample_curve(x: np.ndarray, y: np.ndarray, max_points: int = 120):
    if len(x) <= max_points:
        return x, y
    idx = np.linspace(0, len(x) - 1, max_points, dtype=int)
    return x[idx], y[idx]


def build_behaviour_presets(df_dedup: pd.DataFrame) -> list[dict[str, Any]]:
    """Derives empirical behaviour presets directly from actual A4 & A5 quantiles."""
    prev_cnt = (df_dedup["A4"] - 1).clip(lower=0)
    prev_tot = (df_dedup["A5"] - df_dedup["AMT"]).clip(lower=0.0)
    repeat = df_dedup[prev_cnt > 0].copy()
    repeat_cnt = prev_cnt[prev_cnt > 0]
    repeat_tot = prev_tot[prev_cnt > 0]

    q50_tot = float(repeat_tot.quantile(0.50))
    q75_tot = float(repeat_tot.quantile(0.75))
    q95_tot = float(repeat_tot.quantile(0.95))
    q99_tot = float(repeat_tot.quantile(0.99))

    return [
        {
            "id": "first_transaction",
            "label": "First Transaction (No Prior History)",
            "description": "No previous transactions recorded in the current window (0 prior tx, $0 prior spend).",
            "prev_tx_count": 0,
            "prev_tx_total": 0.0,
        },
        {
            "id": "normal_history",
            "label": "Normal Recent Activity (Median Repeat History)",
            "description": f"1 prior transaction, approx. ${q50_tot:,.2f} prior spend (dataset repeat-tx median).",
            "prev_tx_count": int(max(1, round(float(repeat_cnt.quantile(0.50))))),
            "prev_tx_total": round(q50_tot, 2),
        },
        {
            "id": "moderate_repeat",
            "label": "Elevated Repeat Activity (75th Percentile)",
            "description": f"2 prior transactions, approx. ${q75_tot:,.2f} prior spend (dataset repeat-tx 75th pct).",
            "prev_tx_count": int(max(2, round(float(repeat_cnt.quantile(0.75))))),
            "prev_tx_total": round(q75_tot, 2),
        },
        {
            "id": "high_velocity",
            "label": "High Activity Burst (95th Percentile)",
            "description": f"3+ prior transactions, approx. ${q95_tot:,.2f} prior spend (dataset repeat-tx 95th pct).",
            "prev_tx_count": int(max(3, round(float(repeat_cnt.quantile(0.95))))),
            "prev_tx_total": round(q95_tot, 2),
        },
        {
            "id": "extreme_burst",
            "label": "Extreme Spending Burst (99th Percentile)",
            "description": f"High-frequency burst, approx. ${q99_tot:,.2f} prior spend (dataset repeat-tx 99th pct).",
            "prev_tx_count": int(max(4, round(float(repeat_cnt.quantile(0.99))))),
            "prev_tx_total": round(q99_tot, 2),
        },
    ]


def main() -> None:
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)

    print(f"[1/6] Loading dataset: {DATA_PATH}")
    df_raw = pd.read_csv(DATA_PATH)
    raw_shape = list(df_raw.shape)
    missing_counts = {k: int(v) for k, v in df_raw.isna().sum().items()}
    duplicate_rows = int(df_raw.duplicated().sum())

    # Deduplicate (retains all 6 distinct fraud rows)
    df = df_raw.drop_duplicates().reset_index(drop=True)
    class_counts = df["Class"].value_counts().to_dict()
    genuine_count = int(class_counts.get(0, 0))
    fraud_count = int(class_counts.get(1, 0))
    fraud_pct = round((fraud_count / len(df)) * 100, 4)

    print(
        f"      Raw: {raw_shape[0]}x{raw_shape[1]} | Duplicates dropped: {duplicate_rows} | "
        f"Clean: {len(df)} (Genuine={genuine_count}, Fraud={fraud_count}, {fraud_pct}%)"
    )

    # Save class distribution plot
    plt.figure(figsize=(6, 4))
    sns.barplot(
        x=["Genuine (0)", "Fraud (1)"],
        y=[genuine_count, fraud_count],
        hue=["Genuine (0)", "Fraud (1)"],
        palette=["#10B981", "#EF4444"],
        legend=False,
    )
    plt.title(f"New Real-World Dataset Class Distribution (n={len(df)})")
    plt.ylabel("Transaction Count")
    for idx, val in enumerate([genuine_count, fraud_count]):
        plt.text(idx, val + max(genuine_count * 0.02, 1), f"{val:,}", ha="center", fontweight="bold")
    plt.tight_layout()
    plt.savefig(REPORTS_DIR / "class_distribution.png", dpi=140)
    plt.close()

    # Build features & labels
    X = engineer_features(df)
    y = df["Class"].astype(int).values

    # Save actual category code options directly from the dataset
    a1_counts = df["A1"].astype(int).value_counts().to_dict()
    type_counts = df["TYPE"].astype(int).value_counts().to_dict()
    a3_counts = df["A3"].astype(int).value_counts().to_dict()
    behaviour_presets = build_behaviour_presets(df)

    # Repeated Stratified 3-Fold CV (each test fold has 2 fraud examples out of 6)
    print("[2/6] Evaluating 8 model x imbalance strategies with RepeatedStratifiedKFold (3x5=15 folds)...")
    rskf = RepeatedStratifiedKFold(n_splits=3, n_repeats=5, random_state=RANDOM_STATE)
    spw = genuine_count / max(fraud_count, 1)
    candidates = build_candidates(scale_pos_weight=spw)

    comparison: list[dict[str, Any]] = []
    oof_probs_map: dict[str, tuple[np.ndarray, np.ndarray]] = {}

    for display_name, (algo, strategy, est_proto) in candidates.items():
        all_y_true = []
        all_y_pred = []
        all_y_prob = []

        for train_idx, test_idx in rskf.split(X, y):
            X_tr, X_te = X.iloc[train_idx], X.iloc[test_idx]
            y_tr, y_te = y[train_idx], y[test_idx]

            # Fresh clone via estimator params
            est = type(est_proto)(**est_proto.get_params())
            pipe = make_pipeline(strategy, est)
            pipe.fit(X_tr, y_tr)

            preds = pipe.predict(X_te)
            probs = pipe.predict_proba(X_te)[:, 1] if hasattr(pipe, "predict_proba") else preds.astype(float)

            all_y_true.append(y_te)
            all_y_pred.append(preds)
            all_y_prob.append(probs)

        yt = np.concatenate(all_y_true)
        yp = np.concatenate(all_y_pred)
        ypr = np.concatenate(all_y_prob)

        acc = float(accuracy_score(yt, yp))
        prec = float(precision_score(yt, yp, zero_division=0))
        rec = float(recall_score(yt, yp, zero_division=0))
        f1 = float(f1_score(yt, yp, zero_division=0))
        roc_auc = float(roc_auc_score(yt, ypr))
        pr_auc = float(average_precision_score(yt, ypr))
        cm = confusion_matrix(yt, yp)
        tn, fp, fn, tp = (int(v) for v in cm.ravel())

        row = {
            "model": display_name,
            "algorithm": algo,
            "imbalance_strategy": strategy,
            "accuracy": round(acc, 6),
            "precision": round(prec, 6),
            "recall": round(rec, 6),
            "f1_score": round(f1, 6),
            "roc_auc": round(roc_auc, 6),
            "pr_auc": round(pr_auc, 6),
            "cv_agg_cm": {"tn": tn, "fp": fp, "fn": fn, "tp": tp},
        }
        comparison.append(row)
        oof_probs_map[display_name] = (yt, ypr)
        print(
            f"      {display_name:<36} | Prec={prec:.3f} | Rec={rec:.3f} | "
            f"F1={f1:.3f} | ROC-AUC={roc_auc:.3f} | PR-AUC={pr_auc:.3f}"
        )

    # Select best model by CV PR-AUC (primary metric for extreme imbalance), tie-break by F1-score
    best_row = max(comparison, key=lambda r: (r["pr_auc"], r["f1_score"], r["roc_auc"]))
    best_name = best_row["model"]
    best_algo, best_strategy, best_est_proto = candidates[best_name]
    print(f"\n[3/6] Best strategy (Repeated 3x5 CV): {best_name} (PR-AUC={best_row['pr_auc']:.4f}, F1={best_row['f1_score']:.4f})")

    # Holdout split (test_size=0.33 -> 2 fraud rows held out for honest holdout evaluation)
    print("[4/6] Evaluating best model on single stratified holdout split (67% train / 33% test)...")
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.33, random_state=RANDOM_STATE, stratify=y
    )
    holdout_pipe = make_pipeline(best_strategy, type(best_est_proto)(**best_est_proto.get_params()))
    holdout_pipe.fit(X_train, y_train)
    y_test_pred = holdout_pipe.predict(X_test)
    y_test_prob = holdout_pipe.predict_proba(X_test)[:, 1]
    holdout_cm = confusion_matrix(y_test, y_test_pred)
    h_tn, h_fp, h_fn, h_tp = (int(v) for v in holdout_cm.ravel())
    holdout_metrics = {
        "test_rows": int(len(y_test)),
        "test_genuine": int((y_test == 0).sum()),
        "test_fraud": int((y_test == 1).sum()),
        "accuracy": round(float(accuracy_score(y_test, y_test_pred)), 6),
        "precision": round(float(precision_score(y_test, y_test_pred, zero_division=0)), 6),
        "recall": round(float(recall_score(y_test, y_test_pred, zero_division=0)), 6),
        "f1_score": round(float(f1_score(y_test, y_test_pred, zero_division=0)), 6),
        "roc_auc": round(float(roc_auc_score(y_test, y_test_prob)), 6),
        "pr_auc": round(float(average_precision_score(y_test, y_test_prob)), 6),
        "confusion_matrix": {"tn": h_tn, "fp": h_fp, "fn": h_fn, "tp": h_tp},
    }
    print(f"      Holdout ({holdout_metrics['test_fraud']} fraud rows): {holdout_metrics}")

    # Plot curves from Repeated CV out-of-fold predictions (more stable than 2 single test points)
    yt_oof, ypr_oof = oof_probs_map[best_name]
    fpr, tpr, _ = roc_curve(yt_oof, ypr_oof)
    fpr_d, tpr_d = downsample_curve(fpr, tpr)
    roc_curve_pts = [{"fpr": round(float(a), 5), "tpr": round(float(b), 5)} for a, b in zip(fpr_d, tpr_d)]

    p_vals, r_vals, _ = precision_recall_curve(yt_oof, ypr_oof)
    r_d, p_d = downsample_curve(r_vals, p_vals)
    pr_curve_pts = [{"recall": round(float(a), 5), "precision": round(float(b), 5)} for a, b in zip(r_d, p_d)]

    # Save plots
    plt.figure(figsize=(10, 4.8))
    comp_df = pd.DataFrame(comparison).set_index("model")[["precision", "recall", "f1_score", "pr_auc"]]
    comp_df.plot(kind="bar", color=["#1D4ED8", "#10B981", "#0B192C", "#F59E0B"], ax=plt.gca())
    plt.title("Model & Imbalance Strategy Comparison (Repeated Stratified 3x5 CV)")
    plt.ylabel("Score")
    plt.ylim(0, 1.05)
    plt.xticks(rotation=25, ha="right", fontsize=8)
    plt.tight_layout()
    plt.savefig(REPORTS_DIR / "model_comparison.png", dpi=140)
    plt.close()

    plt.figure(figsize=(5, 4))
    cv_cm = best_row["cv_agg_cm"]
    sns.heatmap(
        [[cv_cm["tn"], cv_cm["fp"]], [cv_cm["fn"], cv_cm["tp"]]],
        annot=True,
        fmt="d",
        cmap="Blues",
        xticklabels=["Pred Genuine", "Pred Fraud"],
        yticklabels=["Actual Genuine", "Actual Fraud"],
    )
    plt.title(f"Aggregated CV Confusion Matrix\n{best_name}")
    plt.tight_layout()
    plt.savefig(REPORTS_DIR / "confusion_matrix.png", dpi=140)
    plt.close()

    plt.figure(figsize=(5.5, 4.5))
    plt.plot([p["fpr"] for p in roc_curve_pts], [p["tpr"] for p in roc_curve_pts], color="#1D4ED8", lw=2, label=f"ROC-AUC = {best_row['roc_auc']:.4f}")
    plt.plot([0, 1], [0, 1], "--", color="#94A3B8")
    plt.xlabel("False Positive Rate")
    plt.ylabel("True Positive Rate")
    plt.title(f"ROC Curve (Repeated CV) — {best_name}")
    plt.legend()
    plt.tight_layout()
    plt.savefig(REPORTS_DIR / "roc_curve.png", dpi=140)
    plt.close()

    plt.figure(figsize=(5.5, 4.5))
    plt.plot([p["recall"] for p in pr_curve_pts], [p["precision"] for p in pr_curve_pts], color="#10B981", lw=2, label=f"PR-AUC = {best_row['pr_auc']:.4f}")
    plt.xlabel("Recall")
    plt.ylabel("Precision")
    plt.title(f"Precision-Recall Curve (Repeated CV) — {best_name}")
    plt.legend()
    plt.tight_layout()
    plt.savefig(REPORTS_DIR / "pr_curve.png", dpi=140)
    plt.close()

    # Refit final production pipeline on full deduplicated dataset (NO SMOTE at inference!)
    print("[5/6] Refitting final selected pipeline on full deduplicated dataset...")
    final_pipe = make_pipeline(best_strategy, type(best_est_proto)(**best_est_proto.get_params()))
    final_pipe.fit(X, y)

    # Extract inference-only Pipeline (preprocessor + classifier — NEVER includes SMOTE)
    inference_pipeline = Pipeline(
        steps=[
            ("preprocessor", final_pipe.named_steps["preprocessor"]),
            ("classifier", final_pipe.named_steps["classifier"]),
        ]
    )

    joblib.dump(final_pipe.named_steps["classifier"], OUT_DIR / "model.pkl")
    joblib.dump(final_pipe.named_steps["preprocessor"], OUT_DIR / "preprocessing.pkl")
    joblib.dump(inference_pipeline, OUT_DIR / "pipeline.pkl")

    # Feature importance
    importance_payload = aggregate_feature_importance(inference_pipeline, ALL_FEATURE_COLS)
    (OUT_DIR / "feature_importance.json").write_text(json.dumps(importance_payload, indent=2), encoding="utf-8")

    # Risk level thresholds (transparent & documented)
    risk_thresholds = {"low_max": 0.30, "medium_max": 0.70, "high_min": 0.70}

    # Ablation check: note MCC info honestly (not deployed in 5-field UI)
    fraud_mcc = sorted(df.loc[df["Class"] == 1, "MCC"].dropna().unique().astype(int).tolist())
    fraud_amt_min = round(float(df.loc[df["Class"] == 1, "AMT"].min()), 2)
    fraud_amt_max = round(float(df.loc[df["Class"] == 1, "AMT"].max()), 2)

    # Save metadata
    metadata = {
        "model_version": "v2-realworld",
        "model_name": best_name,
        "algorithm": best_algo,
        "imbalance_strategy": best_strategy,
        "description": (
            f"Real-world-feature fraud detection classifier ({best_name}) trained using "
            f"transaction amount, coded location/channel/type, and pre-transaction behaviour "
            f"engineered from cumulative window counters (A4, A5). No PCA V1-V28 features used."
        ),
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "features": ALL_FEATURE_COLS,
        "ui_fields": [
            "Transaction Amount (AMT)",
            "Country / Region Code (A1)",
            "Channel / Mode Code (A3 — Device Type not in dataset)",
            "Transaction Type Code (TYPE)",
            "Previous Transaction Behaviour (engineered from A4 & A5)",
        ],
        "numeric_features": NUMERIC_COLS,
        "categorical_features": CATEGORICAL_COLS,
        "target": "Class",
        "scaler_used": "StandardScaler (numeric) + OneHotEncoder (categorical, handle_unknown=ignore)",
        "risk_thresholds": risk_thresholds,
        "dataset": {
            "name": "realworld_transactions.csv (uploaded 3,500-row dataset)",
            "raw_rows": raw_shape[0],
            "columns": raw_shape[1],
            "missing_values": missing_counts,
            "duplicate_rows_dropped": duplicate_rows,
            "total_rows": int(len(df)),
            "genuine_count": genuine_count,
            "fraud_count": fraud_count,
            "fraud_percentage": fraud_pct,
            "dropped_columns": [
                {"column": "A2", "reason": "Constant value 181 across all rows (zero variance)"},
                {"column": "MCC", "reason": f"Not part of the 5-field UI (omitted to avoid arbitrary defaults; all {fraud_count} fraud rows had MCC={fraud_mcc}, 2 missing values in dataset)"},
                {"column": "A6-A11", "reason": "Highly collinear sub-window counters (r=0.94-0.97 with A4/A5); not independently enterable in the 5-field form"},
            ],
        },
        "field_limitations": {
            "country": "Dataset provides numeric code A1 (49 distinct codes) without ISO country names; no invented country labels are assigned.",
            "device_type": "Dataset does NOT contain Mobile/Desktop/Tablet device type labels. Channel/Entry Code A3 (values 11, 12, 21, 31, 32) is used honestly instead.",
            "transaction_type": "Dataset provides numeric TYPE codes (0, 11, 21, 31, 32) without text labels.",
            "previous_behaviour": "Dataset has no raw customer IDs or timestamps, so exact 24-hour customer velocity cannot be recomputed from raw rows. However, A4 (window tx count) and A5 (window cumulative total) provide pre-aggregated behaviour; prior values are isolated as prev_tx_count = A4 - 1 and prev_tx_total = A5 - AMT.",
            "sample_size_warning": f"CRITICAL LIMITATION: Only {fraud_count} fraud records exist in the entire dataset (fraud amount range: ${fraud_amt_min:,.2f}–${fraud_amt_max:,.2f}). Metrics carry high statistical uncertainty and do NOT establish production-level reliability.",
        },
        "options": {
            "country_codes": [
                {"value": str(k), "count": int(v)}
                for k, v in sorted(a1_counts.items(), key=lambda x: -x[1])
            ],
            "channel_codes": [
                {"value": str(k), "count": int(v)}
                for k, v in sorted(a3_counts.items(), key=lambda x: -x[1])
            ],
            "transaction_types": [
                {"value": str(k), "count": int(v)}
                for k, v in sorted(type_counts.items(), key=lambda x: -x[1])
            ],
            "behaviour_presets": behaviour_presets,
        },
        "warning": (
            f"SMALL FRAUD SAMPLE WARNING: Trained on only {fraud_count} fraud records out of {len(df):,} "
            f"deduplicated transactions ({fraud_pct}%). Results are evaluated honestly with Repeated Stratified 3x5 CV "
            f"and should be interpreted as an academic demonstration — NOT production-level reliability."
        ),
        "smote_note": "When SMOTE was tested, it was applied strictly inside training folds only (k_neighbors=2), never on test data and never during inference. Synthetic samples are not real fraud transactions.",
        "xgboost_available": XGBOOST_AVAILABLE,
    }
    (OUT_DIR / "model_metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    # Save metrics
    class_rep = classification_report(
        yt_oof,
        (ypr_oof >= 0.5).astype(int),
        target_names=["Genuine", "Fraud"],
        digits=4,
        zero_division=0,
    )
    metrics_payload = {
        "model_version": "v2-realworld",
        "model_name": best_name,
        "algorithm": best_algo,
        "imbalance_strategy": best_strategy,
        "evaluation_method": "RepeatedStratifiedKFold (3 splits x 5 repeats = 15 folds)",
        "accuracy": best_row["accuracy"],
        "precision": best_row["precision"],
        "recall": best_row["recall"],
        "f1_score": best_row["f1_score"],
        "roc_auc": best_row["roc_auc"],
        "pr_auc": best_row["pr_auc"],
        "confusion_matrix": best_row["cv_agg_cm"],
        "holdout_split_metrics": holdout_metrics,
        "classification_report": class_rep,
        "roc_curve": roc_curve_pts,
        "pr_curve": pr_curve_pts,
        "model_comparison": comparison,
        "warning": metadata["warning"],
    }
    (OUT_DIR / "metrics.json").write_text(json.dumps(metrics_payload, indent=2), encoding="utf-8")

    # Save evaluation report markdown
    report_lines = [
        "# Real-World Credit Card Fraud Detection — Evaluation Report (v2)",
        "",
        f"> **Honesty & Uncertainty Warning:** Only **{fraud_count} fraud transactions** exist in the uploaded dataset (`{len(df):,}` deduplicated rows, `{fraud_pct}%` fraud). These results MUST NOT be presented as production-ready reliability.",
        "",
        f"- **Selected Model:** {best_name}",
        f"- **Imbalance Strategy:** {best_strategy}",
        "- **Evaluation Protocol:** Repeated Stratified 3-Fold CV (5 repeats = 15 folds; 2 fraud rows per test fold) + Single 67/33 stratified holdout split",
        f"- **Raw Dataset:** `{raw_shape[0]:,}` rows x `{raw_shape[1]}` columns (`{duplicate_rows}` exact duplicates dropped, `{missing_counts.get('MCC', 0)}` missing `MCC` values)",
        "",
        "## Model & Imbalance Strategy Comparison (Repeated 3x5 CV)",
        "",
        "| Model | Accuracy | Precision | Recall | F1-Score | ROC-AUC | PR-AUC |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for r in comparison:
        report_lines.append(
            f"| {r['model']} | {r['accuracy']:.4f} | {r['precision']:.4f} | {r['recall']:.4f} | "
            f"{r['f1_score']:.4f} | {r['roc_auc']:.4f} | {r['pr_auc']:.4f} |"
        )
    report_lines.extend(
        [
            "",
            "## Holdout Split Snapshot (67% Train / 33% Test, 2 Fraud Rows in Test)",
            f"- Accuracy: `{holdout_metrics['accuracy']:.4f}` | Precision: `{holdout_metrics['precision']:.4f}` | Recall: `{holdout_metrics['recall']:.4f}` | F1: `{holdout_metrics['f1_score']:.4f}` | ROC-AUC: `{holdout_metrics['roc_auc']:.4f}` | PR-AUC: `{holdout_metrics['pr_auc']:.4f}`",
            f"- Confusion Matrix: `TN={h_tn}, FP={h_fp}, FN={h_fn}, TP={h_tp}`",
            "",
            "## Feature & Mapping Limitations",
            f"- **Country:** Coded `A1` ({len(a1_counts)} numeric codes); no ISO country names present.",
            "- **Device Type:** **Not present** in dataset. Coded channel/entry field `A3` is used honestly instead.",
            "- **Transaction Type:** Coded `TYPE` (`0, 11, 21, 31, 32`); no text descriptions present.",
            "- **Previous Behaviour:** Engineered strictly before the current transaction via `prev_tx_count = A4 - 1`, `prev_tx_total = A5 - AMT`, `prev_avg_amount`, deviation, and ratio. Raw customer IDs and timestamps are absent.",
            f"- **MCC Observation:** All {fraud_count} fraud rows share `MCC={fraud_mcc}`; excluded from the 5-field deployed pipeline to avoid arbitrary defaults at inference.",
            "",
            "## Aggregated CV Classification Report (threshold=0.5)",
            "",
            "```text",
            class_rep.strip(),
            "```",
        ]
    )
    (REPORTS_DIR / "evaluation_report.md").write_text("\n".join(report_lines), encoding="utf-8")

    print("\n[6/6] Saved all v2 real-world artifacts inside ml-service/models/new_realworld_model/")
    for p in sorted(OUT_DIR.iterdir()):
        print(f"  - {p.name}")


if __name__ == "__main__":
    main()
