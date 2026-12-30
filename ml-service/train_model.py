"""
Member 1 - Credit Card Fraud Detection ML Training Pipeline
===========================================================
Phases covered:
  Phase 1: Dataset loading & schema validation (creditcard.csv)
  Phase 2: Exploratory Data Analysis (EDA) + plots
  Phase 3: Stratified train/test split + leakage-free StandardScaler
  Phase 4: SMOTE oversampling (STRICTLY on training split only)
  Phase 5: Train & compare Logistic Regression, Decision Tree, Random Forest, XGBoost (if installed)
  Phase 6: Evaluation on untouched test set + ROC / PR / Confusion Matrix / Comparison plots
  Phase 7: Serialize model, scaler, metadata, actual metrics, and feature importance

Usage:
  python train_model.py --data creditcard.csv
"""

from __future__ import annotations

import argparse
import json
import sys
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
from sklearn.model_selection import StratifiedKFold, cross_val_score, train_test_split
from sklearn.preprocessing import StandardScaler
from sklearn.tree import DecisionTreeClassifier

try:
    from xgboost import XGBClassifier

    XGBOOST_AVAILABLE = True
except ImportError:
    XGBOOST_AVAILABLE = False

# Exact feature order shared with backend (Express) and frontend (React)
FEATURES = ["V1", "V2", "V3", "V4", "V10", "V14", "V17", "Amount"]
TARGET = "Class"
BASE_DIR = Path(__file__).resolve().parent
REPORTS_DIR = BASE_DIR / "reports"


def downsample_curve(x: np.ndarray, y: np.ndarray, max_points: int = 200) -> tuple[np.ndarray, np.ndarray]:
    if len(x) <= max_points:
        return x, y
    indices = np.linspace(0, len(x) - 1, max_points, dtype=int)
    return x[indices], y[indices]


def run_eda(df: pd.DataFrame) -> dict[str, Any]:
    REPORTS_DIR.mkdir(parents=True, exist_ok=True)
    missing_total = int(df.isna().sum().sum())
    duplicates = int(df.duplicated().sum())
    class_counts = df[TARGET].value_counts().to_dict()
    genuine_count = int(class_counts.get(0, 0))
    fraud_count = int(class_counts.get(1, 0))
    total_rows = int(len(df))
    fraud_pct = round((fraud_count / total_rows) * 100, 4) if total_rows else 0.0

    # Outlier count via IQR on Amount
    q1 = float(df["Amount"].quantile(0.25))
    q3 = float(df["Amount"].quantile(0.75))
    iqr = q3 - q1
    upper_bound = q3 + 1.5 * iqr
    amount_outliers = int((df["Amount"] > upper_bound).sum())

    # Plot 1: Class distribution
    plt.figure(figsize=(6, 4))
    sns.barplot(x=["Genuine (0)", "Fraud (1)"], y=[genuine_count, fraud_count], palette=["#10B981", "#EF4444"])
    plt.title("Original Dataset Class Distribution")
    plt.ylabel("Transaction Count")
    plt.tight_layout()
    plt.savefig(REPORTS_DIR / "class_distribution.png", dpi=140)
    plt.close()

    # Plot 2: Amount distribution (clipped at 99th percentile for readability)
    clip_val = float(df["Amount"].quantile(0.99))
    plt.figure(figsize=(7, 4))
    sns.histplot(df.loc[df[TARGET] == 0, "Amount"].clip(upper=clip_val), bins=50, color="#1D4ED8", alpha=0.6, label="Genuine", stat="density")
    sns.histplot(df.loc[df[TARGET] == 1, "Amount"].clip(upper=clip_val), bins=50, color="#EF4444", alpha=0.6, label="Fraud", stat="density")
    plt.title("Transaction Amount Distribution (up to 99th percentile)")
    plt.xlabel("Amount")
    plt.legend()
    plt.tight_layout()
    plt.savefig(REPORTS_DIR / "amount_distribution.png", dpi=140)
    plt.close()

    # Plot 3: Correlation matrix (selected features + target)
    plt.figure(figsize=(8, 6))
    corr = df[FEATURES + [TARGET]].corr()
    sns.heatmap(corr, annot=True, fmt=".2f", cmap="coolwarm", center=0, square=True)
    plt.title("Correlation Matrix (Selected Features & Target)")
    plt.tight_layout()
    plt.savefig(REPORTS_DIR / "correlation_matrix.png", dpi=140)
    plt.close()

    return {
        "total_rows": total_rows,
        "columns": int(df.shape[1]),
        "missing_values": missing_total,
        "duplicate_rows": duplicates,
        "genuine_count": genuine_count,
        "fraud_count": fraud_count,
        "fraud_percentage": fraud_pct,
        "amount_stats": {
            "min": round(float(df["Amount"].min()), 4),
            "median": round(float(df["Amount"].median()), 4),
            "mean": round(float(df["Amount"].mean()), 4),
            "max": round(float(df["Amount"].max()), 4),
            "iqr_upper_outliers": amount_outliers,
        },
        "dtypes": {col: str(dtype) for col, dtype in df.dtypes.items()},
    }


def extract_feature_importance(model: Any, feature_names: list[str]) -> dict[str, Any]:
    if hasattr(model, "feature_importances_"):
        importances = np.asarray(model.feature_importances_, dtype=float)
        method = "Tree-based feature importance (feature_importances_)"
    elif hasattr(model, "coef_"):
        importances = np.abs(np.asarray(model.coef_[0], dtype=float))
        method = "Absolute standardized Logistic Regression coefficients (|coef_|)"
    else:
        importances = np.zeros(len(feature_names), dtype=float)
        method = "Unavailable for selected estimator"

    total = float(importances.sum())
    if total > 0:
        importances = importances / total

    items = [
        {"feature": name, "importance": round(float(score), 6)}
        for name, score in zip(feature_names, importances)
    ]
    items.sort(key=lambda x: x["importance"], reverse=True)

    return {
        "method": method,
        "note": "V1-V17 are anonymized PCA components. No real-world semantic meanings are assigned.",
        "features": items,
    }


def build_candidate_models(random_state: int = 42) -> dict[str, Any]:
    models: dict[str, Any] = {
        "Logistic Regression": LogisticRegression(
            max_iter=1000,
            C=1.0,
            random_state=random_state,
        ),
        "Decision Tree": DecisionTreeClassifier(
            max_depth=10,
            min_samples_split=10,
            min_samples_leaf=4,
            random_state=random_state,
        ),
        "Random Forest": RandomForestClassifier(
            n_estimators=150,
            max_depth=14,
            min_samples_leaf=2,
            n_jobs=-1,
            random_state=random_state,
        ),
    }
    if XGBOOST_AVAILABLE:
        models["XGBoost"] = XGBClassifier(
            n_estimators=150,
            max_depth=6,
            learning_rate=0.1,
            subsample=0.8,
            colsample_bytree=0.8,
            eval_metric="logloss",
            n_jobs=-1,
            random_state=random_state,
        )
    return models


def main() -> None:
    parser = argparse.ArgumentParser(description="Train Credit Card Fraud Detection models with SMOTE")
    parser.add_argument(
        "--data",
        type=Path,
        default=BASE_DIR / "creditcard.csv",
        help="Path to creditcard.csv dataset",
    )
    parser.add_argument("--test-size", type=float, default=0.2)
    parser.add_argument("--random-state", type=int, default=42)
    args = parser.parse_args()

    if not args.data.exists():
        print(
            f"[ERROR] Dataset not found at: {args.data}\n"
            "Place creditcard.csv inside ml-service/ or pass --data <path-to-creditcard.csv>.\n"
            "Training aborted (no synthetic/fake data will be invented).",
            file=sys.stderr,
        )
        sys.exit(1)

    print(f"[1/6] Loading dataset: {args.data}")
    df = pd.read_csv(args.data)

    missing_cols = [col for col in FEATURES + [TARGET] if col not in df.columns]
    if missing_cols:
        print(f"[ERROR] Dataset is missing required columns: {missing_cols}", file=sys.stderr)
        sys.exit(1)

    if df[FEATURES + [TARGET]].isna().any().any():
        print("[WARN] Missing values detected in selected columns; dropping affected rows.")
        df = df.dropna(subset=FEATURES + [TARGET]).reset_index(drop=True)

    print("[2/6] Running EDA and generating plots...")
    eda_summary = run_eda(df)
    print(
        f"      Rows: {eda_summary['total_rows']:,} | Genuine: {eda_summary['genuine_count']:,} "
        f"| Fraud: {eda_summary['fraud_count']:,} ({eda_summary['fraud_percentage']}%)"
    )

    print("[3/6] Stratified train/test split & leakage-free StandardScaler...")
    X = df[FEATURES].astype(float)
    y = df[TARGET].astype(int)

    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=args.test_size,
        random_state=args.random_state,
        stratify=y,
    )

    scaler = StandardScaler()
    X_train_scaled = scaler.fit_transform(X_train)
    X_test_scaled = scaler.transform(X_test)

    print("[4/6] Applying SMOTE strictly to the training set...")
    before_counts = {
        "genuine": int((y_train == 0).sum()),
        "fraud": int((y_train == 1).sum()),
    }
    smote = SMOTE(random_state=args.random_state)
    X_train_bal, y_train_bal = smote.fit_resample(X_train_scaled, y_train)
    after_counts = {
        "genuine": int((y_train_bal == 0).sum()),
        "fraud": int((y_train_bal == 1).sum()),
    }
    print(f"      Before SMOTE: {before_counts}")
    print(f"      After  SMOTE: {after_counts}")

    # Plot SMOTE distribution
    fig, axes = plt.subplots(1, 2, figsize=(9, 4))
    sns.barplot(x=["Genuine (0)", "Fraud (1)"], y=[before_counts["genuine"], before_counts["fraud"]], palette=["#10B981", "#EF4444"], ax=axes[0])
    axes[0].set_title("Training Set Before SMOTE")
    sns.barplot(x=["Genuine (0)", "Fraud (1)"], y=[after_counts["genuine"], after_counts["fraud"]], palette=["#10B981", "#EF4444"], ax=axes[1])
    axes[1].set_title("Training Set After SMOTE")
    plt.tight_layout()
    plt.savefig(REPORTS_DIR / "smote_distribution.png", dpi=140)
    plt.close()

    print("[5/6] Training and evaluating candidate models on untouched test set...")
    candidates = build_candidate_models(random_state=args.random_state)
    cv = StratifiedKFold(n_splits=3, shuffle=True, random_state=args.random_state)

    results: list[dict[str, Any]] = []
    fitted_models: dict[str, Any] = {}
    roc_curves: dict[str, Any] = {}
    pr_curves: dict[str, Any] = {}
    confusion_matrices: dict[str, Any] = {}
    reports_text: dict[str, str] = {}

    for name, model in candidates.items():
        print(f"      Training {name}...")
        cv_f1 = float(cross_val_score(model, X_train_bal, y_train_bal, cv=cv, scoring="f1", n_jobs=-1).mean())
        model.fit(X_train_bal, y_train_bal)
        fitted_models[name] = model

        y_pred = model.predict(X_test_scaled)
        y_prob = model.predict_proba(X_test_scaled)[:, 1] if hasattr(model, "predict_proba") else None

        acc = float(accuracy_score(y_test, y_pred))
        prec = float(precision_score(y_test, y_pred, zero_division=0))
        rec = float(recall_score(y_test, y_pred, zero_division=0))
        f1 = float(f1_score(y_test, y_pred, zero_division=0))
        roc_auc = float(roc_auc_score(y_test, y_prob)) if y_prob is not None else None
        pr_auc = float(average_precision_score(y_test, y_prob)) if y_prob is not None else None
        cm = confusion_matrix(y_test, y_pred)

        tn, fp, fn, tp = (int(v) for v in cm.ravel())
        confusion_matrices[name] = {"tn": tn, "fp": fp, "fn": fn, "tp": tp}
        reports_text[name] = classification_report(y_test, y_pred, target_names=["Genuine", "Fraud"], digits=4)

        if y_prob is not None:
            fpr, tpr, _ = roc_curve(y_test, y_prob)
            fpr_d, tpr_d = downsample_curve(fpr, tpr)
            roc_curves[name] = [
                {"fpr": round(float(a), 5), "tpr": round(float(b), 5)}
                for a, b in zip(fpr_d, tpr_d)
            ]
            p_vals, r_vals, _ = precision_recall_curve(y_test, y_prob)
            r_d, p_d = downsample_curve(r_vals, p_vals)
            pr_curves[name] = [
                {"recall": round(float(a), 5), "precision": round(float(b), 5)}
                for a, b in zip(r_d, p_d)
            ]

        row = {
            "model": name,
            "accuracy": round(acc, 6),
            "precision": round(prec, 6),
            "recall": round(rec, 6),
            "f1_score": round(f1, 6),
            "roc_auc": round(roc_auc, 6) if roc_auc is not None else None,
            "pr_auc": round(pr_auc, 6) if pr_auc is not None else None,
            "cv_f1_smote_train": round(cv_f1, 6),
        }
        results.append(row)
        print(
            f"        -> Prec={prec:.4f} | Rec={rec:.4f} | F1={f1:.4f} | "
            f"ROC-AUC={roc_auc:.4f} | PR-AUC={pr_auc:.4f}"
        )

    # Select best model by PR-AUC (primary for imbalanced fraud detection), tie-break by F1-score
    best_row = max(results, key=lambda r: (r["pr_auc"] or 0.0, r["f1_score"]))
    best_name = best_row["model"]
    best_model = fitted_models[best_name]
    print(f"\n[6/6] Best model selected: {best_name} (PR-AUC={best_row['pr_auc']}, F1={best_row['f1_score']})")

    # Save visual evaluation plots
    comp_df = pd.DataFrame(results).set_index("model")[["precision", "recall", "f1_score"]]
    comp_df.plot(kind="bar", figsize=(8, 4.5), color=["#1D4ED8", "#10B981", "#0B192C"])
    plt.title("Model Comparison (Fraud Class — Untouched Test Set)")
    plt.ylabel("Score")
    plt.ylim(0, 1.05)
    plt.xticks(rotation=15, ha="right")
    plt.tight_layout()
    plt.savefig(REPORTS_DIR / "model_comparison.png", dpi=140)
    plt.close()

    best_cm = confusion_matrices[best_name]
    plt.figure(figsize=(5, 4))
    sns.heatmap(
        [[best_cm["tn"], best_cm["fp"]], [best_cm["fn"], best_cm["tp"]]],
        annot=True,
        fmt="d",
        cmap="Blues",
        xticklabels=["Pred Genuine", "Pred Fraud"],
        yticklabels=["Actual Genuine", "Actual Fraud"],
    )
    plt.title(f"Confusion Matrix — {best_name}")
    plt.tight_layout()
    plt.savefig(REPORTS_DIR / "confusion_matrix.png", dpi=140)
    plt.close()

    if best_name in roc_curves:
        pts = roc_curves[best_name]
        plt.figure(figsize=(5.5, 4.5))
        plt.plot([p["fpr"] for p in pts], [p["tpr"] for p in pts], color="#1D4ED8", lw=2, label=f"{best_name} (AUC={best_row['roc_auc']:.4f})")
        plt.plot([0, 1], [0, 1], "--", color="#94A3B8")
        plt.xlabel("False Positive Rate")
        plt.ylabel("True Positive Rate")
        plt.title("ROC Curve (Test Set)")
        plt.legend()
        plt.tight_layout()
        plt.savefig(REPORTS_DIR / "roc_curve.png", dpi=140)
        plt.close()

    if best_name in pr_curves:
        pts = pr_curves[best_name]
        plt.figure(figsize=(5.5, 4.5))
        plt.plot([p["recall"] for p in pts], [p["precision"] for p in pts], color="#10B981", lw=2, label=f"{best_name} (PR-AUC={best_row['pr_auc']:.4f})")
        plt.xlabel("Recall")
        plt.ylabel("Precision")
        plt.title("Precision-Recall Curve (Test Set)")
        plt.legend()
        plt.tight_layout()
        plt.savefig(REPORTS_DIR / "pr_curve.png", dpi=140)
        plt.close()

    # Save Joblib artifacts & JSON metadata
    joblib.dump(best_model, BASE_DIR / "fraud_model.pkl")
    joblib.dump(scaler, BASE_DIR / "scaler.pkl")

    metadata = {
        "model_name": best_name,
        "algorithm": best_name,
        "description": f"Best-performing classifier selected by test-set PR-AUC and F1-score after SMOTE balancing on training data only.",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "features": FEATURES,
        "target": TARGET,
        "scaler_used": "StandardScaler (fit on training split only)",
        "dataset": {
            "name": args.data.name,
            "total_rows": eda_summary["total_rows"],
            "columns": eda_summary["columns"],
            "genuine_count": eda_summary["genuine_count"],
            "fraud_count": eda_summary["fraud_count"],
            "fraud_percentage": eda_summary["fraud_percentage"],
            "missing_values": eda_summary["missing_values"],
            "duplicate_rows": eda_summary["duplicate_rows"],
        },
        "split": {
            "strategy": "stratified",
            "test_size": args.test_size,
            "random_state": args.random_state,
            "train_rows_before_smote": int(len(X_train)),
            "test_rows_untouched": int(len(X_test)),
        },
        "smote": {
            "applied_to": "training_set_only",
            "applied_at_inference": False,
            "before": before_counts,
            "after": after_counts,
        },
        "xgboost_available": XGBOOST_AVAILABLE,
    }
    (BASE_DIR / "model_metadata.json").write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    metrics_payload = {
        "model_name": best_name,
        "algorithm": best_name,
        "accuracy": best_row["accuracy"],
        "precision": best_row["precision"],
        "recall": best_row["recall"],
        "f1_score": best_row["f1_score"],
        "roc_auc": best_row["roc_auc"],
        "pr_auc": best_row["pr_auc"],
        "confusion_matrix": best_cm,
        "classification_report": reports_text[best_name],
        "roc_curve": roc_curves.get(best_name, []),
        "pr_curve": pr_curves.get(best_name, []),
        "model_comparison": results,
    }
    (BASE_DIR / "metrics.json").write_text(json.dumps(metrics_payload, indent=2), encoding="utf-8")

    importance_payload = extract_feature_importance(best_model, FEATURES)
    (BASE_DIR / "feature_importance.json").write_text(json.dumps(importance_payload, indent=2), encoding="utf-8")

    # Save markdown evaluation report
    report_lines = [
        "# Credit Card Fraud Detection — Model Evaluation Report",
        "",
        f"- **Best Model:** {best_name}",
        f"- **Dataset:** `{args.data.name}` ({eda_summary['total_rows']:,} rows, {eda_summary['columns']} cols)",
        f"- **Class Imbalance:** {eda_summary['genuine_count']:,} genuine vs {eda_summary['fraud_count']:,} fraud ({eda_summary['fraud_percentage']}%)",
        f"- **SMOTE (Train Only):** Before `{before_counts}` -> After `{after_counts}`",
        "",
        "## Model Comparison (Untouched Test Set)",
        "",
        "| Model | Accuracy | Precision | Recall | F1-Score | ROC-AUC | PR-AUC |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for r in results:
        report_lines.append(
            f"| {r['model']} | {r['accuracy']:.4f} | {r['precision']:.4f} | {r['recall']:.4f} | "
            f"{r['f1_score']:.4f} | {r['roc_auc'] or 0:.4f} | {r['pr_auc'] or 0:.4f} |"
        )
    report_lines.extend(["", "## Best Model Classification Report", "", "```text", reports_text[best_name].strip(), "```"])
    (REPORTS_DIR / "evaluation_report.md").write_text("\n".join(report_lines), encoding="utf-8")

    print("\nArtifacts saved cleanly inside ml-service/:")
    print("  - fraud_model.pkl")
    print("  - scaler.pkl")
    print("  - model_metadata.json")
    print("  - metrics.json")
    print("  - feature_importance.json")
    print("  - reports/*.png & evaluation_report.md")


if __name__ == "__main__":
    main()
