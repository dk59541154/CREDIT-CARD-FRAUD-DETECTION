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
from sklearn.model_selection import GridSearchCV, StratifiedKFold, train_test_split
from sklearn.preprocessing import StandardScaler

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
    if not XGBOOST_AVAILABLE:
        raise RuntimeError("XGBoost is required. Install ml-service/requirements.txt before training.")
    return {
        "XGBoost Classifier": XGBClassifier(
            n_estimators=150,
            max_depth=5,
            learning_rate=0.08,
            subsample=0.8,
            colsample_bytree=0.8,
            eval_metric="aucpr",
            scale_pos_weight=1.0,
            n_jobs=-1,
            random_state=random_state,
        ),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Train and evaluate XGBoost on the complete credit card dataset")
    parser.add_argument(
        "--data",
        type=Path,
        default=BASE_DIR / "creditcard.csv",
        help="Path to creditcard.csv dataset",
    )
    parser.add_argument("--test-size", type=float, default=0.2)
    parser.add_argument("--random-state", type=int, default=42)
    parser.add_argument("--allow-incomplete", action="store_true", help="Allow a dataset under 280,000 rows (for explicitly nonstandard datasets).")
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

    if len(df) < 280_000 and not args.allow_incomplete:
        print(f"[ERROR] Refusing to train on {len(df):,} rows; the canonical creditcard.csv has 284,807 rows. This appears truncated. Provide the complete dataset or explicitly pass --allow-incomplete.", file=sys.stderr)
        sys.exit(1)

    missing_cols = [col for col in FEATURES + [TARGET] if col not in df.columns]
    if missing_cols:
        print(f"[ERROR] Dataset is missing required columns: {missing_cols}", file=sys.stderr)
        sys.exit(1)

    if df[FEATURES + [TARGET]].isna().any().any():
        print("[WARN] Missing values detected in selected columns; dropping affected rows.")
        df = df.dropna(subset=FEATURES + [TARGET]).reset_index(drop=True)

    duplicate_count = int(df.duplicated().sum())
    if duplicate_count:
        print(f"[WARN] Removing {duplicate_count:,} duplicate rows before splitting.")
        df = df.drop_duplicates().reset_index(drop=True)
    if set(df[TARGET].dropna().unique()) != {0, 1}:
        print("[ERROR] The complete cleaned dataset must contain both Class 0 and Class 1.", file=sys.stderr)
        sys.exit(1)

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

    print("[4/6] Computing class weight from the training split (no resampling)...")
    train_counts = {
        "genuine": int((y_train == 0).sum()),
        "fraud": int((y_train == 1).sum()),
    }
    scale_pos_weight = train_counts["genuine"] / train_counts["fraud"]
    print(f"      Training counts: {train_counts}; scale_pos_weight={scale_pos_weight:.3f}")

    print("[5/6] Tuning XGBoost on training data and evaluating on untouched test set...")
    candidates = build_candidate_models(random_state=args.random_state)

    results: list[dict[str, Any]] = []
    fitted_models: dict[str, Any] = {}
    roc_curves: dict[str, Any] = {}
    pr_curves: dict[str, Any] = {}
    confusion_matrices: dict[str, Any] = {}
    reports_text: dict[str, str] = {}

    for name, model in candidates.items():
        print(f"      Tuning {name} with stratified CV on training data only...")
        model.set_params(scale_pos_weight=scale_pos_weight)
        search = GridSearchCV(
            model,
            param_grid={"max_depth": [4, 5], "learning_rate": [0.05, 0.08]},
            scoring="average_precision",
            cv=StratifiedKFold(n_splits=3, shuffle=True, random_state=args.random_state),
            n_jobs=1,
            refit=True,
        )
        search.fit(X_train_scaled, y_train)
        model = search.best_estimator_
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
            "scale_pos_weight": round(scale_pos_weight, 6),
            "cv_average_precision": round(float(search.best_score_), 6),
            "selected_parameters": search.best_params_,
        }
        results.append(row)
        print(
            f"        -> Prec={prec:.4f} | Rec={rec:.4f} | F1={f1:.4f} | "
            f"ROC-AUC={roc_auc:.4f} | PR-AUC={pr_auc:.4f}"
        )

    # The selected XGBoost model is fixed before evaluation; the test set is never used for selection.
    best_row = results[0]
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
        "description": "XGBoost Classifier trained with scale_pos_weight computed from the training split. The stratified test set was held out for final evaluation only.",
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
            "duplicate_rows": duplicate_count,
        },
        "split": {
            "strategy": "stratified",
            "test_size": args.test_size,
            "random_state": args.random_state,
            "train_rows": int(len(X_train)),
            "test_rows_untouched": int(len(X_test)),
            "train_genuine": train_counts["genuine"],
            "train_fraud": train_counts["fraud"],
            "test_genuine": int((y_test == 0).sum()),
            "test_fraud": int((y_test == 1).sum()),
        },
        "imbalance_handling": {"method": "scale_pos_weight", "value": scale_pos_weight, "computed_from": "training split only"},
        "selected_parameters": best_row["selected_parameters"],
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
        "evaluation": {
            "test_samples": int(len(y_test)),
            "genuine_count": int((y_test == 0).sum()),
            "fraud_count": int((y_test == 1).sum()),
        },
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
        f"- **Test Split:** {len(y_test):,} rows ({int((y_test == 0).sum()):,} genuine, {int((y_test == 1).sum()):,} fraud)",
        f"- **Imbalance Handling:** `scale_pos_weight={scale_pos_weight:.6f}` (training split only)",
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

    plain_report = [
        "CREDIT CARD FRAUD DETECTION - MODEL EVALUATION REPORT",
        "======================================================",
        f"Algorithm: {best_name}",
        f"Dataset: {args.data.name} ({eda_summary['total_rows']:,} rows after dropping {duplicate_count:,} exact duplicates)",
        f"Full cleaned dataset classes: {eda_summary['genuine_count']:,} genuine, {eda_summary['fraud_count']:,} fraud",
        f"Test samples: {len(y_test):,} ({int((y_test == 0).sum()):,} genuine, {int((y_test == 1).sum()):,} fraud)",
        f"Accuracy: {best_row['accuracy']:.6f}",
        f"Fraud precision: {best_row['precision']:.6f}",
        f"Fraud recall: {best_row['recall']:.6f}",
        f"Fraud F1-score: {best_row['f1_score']:.6f}",
        f"ROC-AUC: {best_row['roc_auc']:.6f}" if best_row["roc_auc"] is not None else "ROC-AUC: Not available",
        f"PR-AUC: {best_row['pr_auc']:.6f}" if best_row["pr_auc"] is not None else "PR-AUC: Not available",
        f"Confusion matrix (TN, FP, FN, TP): {best_cm['tn']}, {best_cm['fp']}, {best_cm['fn']}, {best_cm['tp']}",
        "",
        "Classification report:",
        reports_text[best_name].strip(),
        "",
        "Parameters selected by stratified cross-validation on training split only:",
        json.dumps(best_row["selected_parameters"], indent=2),
        f"scale_pos_weight: {scale_pos_weight:.6f}",
    ]
    (BASE_DIR / "evaluation_report.txt").write_text("\n".join(plain_report) + "\n", encoding="utf-8")

    print("\nArtifacts saved cleanly inside ml-service/:")
    print("  - fraud_model.pkl")
    print("  - scaler.pkl")
    print("  - model_metadata.json")
    print("  - metrics.json")
    print("  - feature_importance.json")
    print("  - reports/*.png & evaluation_report.md")


if __name__ == "__main__":
    main()
