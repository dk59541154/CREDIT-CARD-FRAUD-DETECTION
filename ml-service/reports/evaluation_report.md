# Credit Card Fraud Detection — Model Evaluation Report

- **Best Model:** XGBoost Classifier
- **Dataset:** `creditcard.csv` (283,726 rows, 31 cols)
- **Class Imbalance:** 283,253 genuine vs 473 fraud (0.1667%)
- **Test Split:** 56,746 rows (56,651 genuine, 95 fraud)
- **Imbalance Handling:** `scale_pos_weight=599.476190` (training split only)

## Model Comparison (Untouched Test Set)

| Model | Accuracy | Precision | Recall | F1-Score | ROC-AUC | PR-AUC |
| --- | --- | --- | --- | --- | --- | --- |
| XGBoost Classifier | 0.9984 | 0.5101 | 0.8000 | 0.6230 | 0.9745 | 0.7485 |

## Best Model Classification Report

```text
precision    recall  f1-score   support

     Genuine     0.9997    0.9987    0.9992     56651
       Fraud     0.5101    0.8000    0.6230        95

    accuracy                         0.9984     56746
   macro avg     0.7549    0.8994    0.8111     56746
weighted avg     0.9988    0.9984    0.9986     56746
```