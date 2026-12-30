# Member 1 — ML Service & Training Pipeline

This folder contains the real Machine Learning training script and FastAPI inference server. It **never** fabricates data, predictions, metrics, or feature importances.

## 1. Install Python Dependencies (PowerShell)
```powershell
cd "C:\Users\DHRUV KUMAR\CREDIT CARD FRAUD DETECTION\ml-service"
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## 2. Train on Real `creditcard.csv`
Download the complete Kaggle dataset (or place its `creditcard.csv` in `ml-service/`):
```powershell
python -c "import kagglehub; print(kagglehub.dataset_download('mlg-ulb/creditcardfraud'))"
```

The Kaggle download is extracted to a local cache. Pass its `creditcard.csv` path to the trainer, for example:
```powershell
python train_model.py --data .kagglehub_cache/datasets/mlg-ulb/creditcardfraud/versions/3/creditcard.csv
```

*(On Google Colab: upload `train_model.py` and `creditcard.csv`, run `!python train_model.py --data /content/creditcard.csv`, then copy the generated `fraud_model.pkl`, `scaler.pkl`, `model_metadata.json`, `metrics.json`, and `feature_importance.json` into `ml-service/`.)*

This produces:
- `fraud_model.pkl`
- `scaler.pkl`
- `model_metadata.json`
- `metrics.json`
- `feature_importance.json`
- `reports/*.png` and `reports/evaluation_report.md`

## 3. Start FastAPI Server (Terminal 3)
```powershell
cd "C:\Users\DHRUV KUMAR\CREDIT CARD FRAUD DETECTION\ml-service"
.\.venv\Scripts\Activate.ps1
uvicorn ml_api:app --host 127.0.0.1 --port 8000
```

Verify health: `http://127.0.0.1:8000/health`

## 4. Disable Temporary Dev Mock in Backend
In `backend/.env`, set:
```env
MOCK_ML_FALLBACK=false
```
Then restart the Express backend (`npm run dev`). The **Temporary Development Mode** banner automatically disappears and switches to **ML Service Online**.
