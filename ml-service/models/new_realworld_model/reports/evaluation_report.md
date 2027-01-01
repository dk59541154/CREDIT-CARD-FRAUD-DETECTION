# Real-World Credit Card Fraud Detection — Evaluation Report (v2)

> **Honesty & Uncertainty Warning:** Only **6 fraud transactions** exist in the uploaded dataset (`3,075` deduplicated rows, `0.1951%` fraud). These results MUST NOT be presented as production-ready reliability.

- **Selected Model:** XGBoost (scale_pos_weight)
- **Imbalance Strategy:** scale_pos_weight=511.5
- **Evaluation Protocol:** Repeated Stratified 3-Fold CV (5 repeats = 15 folds; 2 fraud rows per test fold) + Single 67/33 stratified holdout split
- **Raw Dataset:** `3,500` rows x `15` columns (`425` exact duplicates dropped, `2` missing `MCC` values)

## Model & Imbalance Strategy Comparison (Repeated 3x5 CV)

| Model | Accuracy | Precision | Recall | F1-Score | ROC-AUC | PR-AUC |
| --- | --- | --- | --- | --- | --- | --- |
| Logistic Regression (Class Weight) | 0.9936 | 0.1222 | 0.3667 | 0.1833 | 0.9017 | 0.1698 |
| Logistic Regression (SMOTE) | 0.9941 | 0.1325 | 0.3667 | 0.1947 | 0.8920 | 0.1657 |
| Decision Tree (Class Weight) | 0.9962 | 0.1282 | 0.1667 | 0.1449 | 0.5821 | 0.0173 |
| Decision Tree (SMOTE) | 0.9965 | 0.0714 | 0.0667 | 0.0690 | 0.6651 | 0.0563 |
| Random Forest (Class Weight) | 0.9967 | 0.1154 | 0.1000 | 0.1071 | 0.9941 | 0.1596 |
| Random Forest (SMOTE) | 0.9966 | 0.1892 | 0.2333 | 0.2090 | 0.9927 | 0.1577 |
| XGBoost (scale_pos_weight) | 0.9956 | 0.2319 | 0.5333 | 0.3232 | 0.9949 | 0.1950 |
| XGBoost (SMOTE) | 0.9958 | 0.1731 | 0.3000 | 0.2195 | 0.9954 | 0.1787 |

## Holdout Split Snapshot (67% Train / 33% Test, 2 Fraud Rows in Test)
- Accuracy: `0.9970` | Precision: `0.0000` | Recall: `0.0000` | F1: `0.0000` | ROC-AUC: `0.9978` | PR-AUC: `0.3667`
- Confusion Matrix: `TN=1012, FP=1, FN=2, TP=0`

## Feature & Mapping Limitations
- **Country:** Coded `A1` (49 numeric codes); no ISO country names present.
- **Device Type:** **Not present** in dataset. Coded channel/entry field `A3` is used honestly instead.
- **Transaction Type:** Coded `TYPE` (`0, 11, 21, 31, 32`); no text descriptions present.
- **Previous Behaviour:** Engineered strictly before the current transaction via `prev_tx_count = A4 - 1`, `prev_tx_total = A5 - AMT`, `prev_avg_amount`, deviation, and ratio. Raw customer IDs and timestamps are absent.
- **MCC Observation:** All 6 fraud rows share `MCC=[4511]`; excluded from the 5-field deployed pipeline to avoid arbitrary defaults at inference.

## Aggregated CV Classification Report (threshold=0.5)

```text
precision    recall  f1-score   support

     Genuine     0.9991    0.9965    0.9978     15345
       Fraud     0.2319    0.5333    0.3232        30

    accuracy                         0.9956     15375
   macro avg     0.6155    0.7649    0.6605     15375
weighted avg     0.9976    0.9956    0.9965     15375
```