# Credit Card Fraud Detection System (ML + SMOTE)

A full-stack, fintech-grade **Credit Card Fraud Detection System** built with React, Tailwind CSS, Node.js, Express, MongoDB, and designed to integrate seamlessly with a Python FastAPI Machine Learning service trained using **SMOTE**.

---

## Project Architecture

```text
React + Tailwind CSS (Vite)
        ↓  (Axios + JWT)
Node.js + Express REST API
        ↓  (Axios -> ML_SERVICE_URL)
Python FastAPI ML Service  [Member 1 Deliverable]
        ↓
Saved ML Model (fraud_model.pkl + scaler.pkl)
        ↓
Prediction Results
        ↓
MongoDB Persistence & Real-Time Dashboard
```

---

## Two-Member Work Division & Status

| Role | Responsibilities | Status |
| --- | --- | --- |
| **Member 2 (Full-Stack)** | React + Tailwind frontend, Express REST API, JWT Auth, MongoDB schemas, CSV bulk upload validation, dashboard analytics, FastAPI proxy client, API docs | **Complete** |
| **Member 1 (Machine Learning)** | EDA on `creditcard.csv`, preprocessing, SMOTE (train only), model training & comparison, actual evaluation metrics, Joblib serialization, FastAPI service (`ml-service/`) | **Pending Delivery** |

> **Scientific Integrity Note:** During Member 2's independent development phase, **no accuracy, precision, recall, F1, ROC-AUC, PR-AUC, confusion matrix, or feature importance values are invented.** Model analytics pages clearly display *Pending Member 1 ML Integration* until the real FastAPI service is connected. Temporary prediction mock responses (when `MOCK_ML_FALLBACK=true`) are explicitly labelled `Dev Mock` with `fraudProbability: null`.

---

## Folder Structure

```text
credit-card-fraud-detection/
├── frontend/                  # React 18 + Vite + Tailwind CSS v4 + Recharts
│   ├── src/
│   │   ├── components/        # StatCard, StatusBadge, MockModeBanner, PendingMlState, Modal
│   │   ├── context/           # AuthContext (JWT state)
│   │   ├── hooks/             # useModelStatus
│   │   ├── layouts/           # AppLayout (responsive navy sidebar + header)
│   │   ├── pages/             # Login, Register, Dashboard, Detect, Bulk, History, Model pages, Settings
│   │   ├── services/          # Axios API client & modular services
│   │   └── utils/             # Feature list, formatters, CSV export
│   ├── vite.config.js
│   └── package.json
├── backend/                   # Node.js + Express + Mongoose
│   ├── config/                # env.js, db.js
│   ├── controllers/           # auth, dashboard, prediction, transaction, model
│   ├── middleware/            # authMiddleware, uploadMiddleware, errorMiddleware
│   ├── models/                # User.js, Transaction.js
│   ├── routes/                # auth, dashboard, prediction, transaction, model
│   ├── scripts/               # smokeTest.js
│   ├── services/              # mlServiceClient.js (FastAPI integration layer)
│   ├── utils/                 # validation.js, csvParser.js
│   ├── app.js
│   ├── server.js
│   └── package.json
├── ml-service/                # Reserved for Member 1's FastAPI ML service
├── API_DOCUMENTATION.md
├── .env.example
└── .gitignore
```

---

## Required Prediction Features

The exact 8 input features (in order) expected across UI, CSV upload, Express backend, and FastAPI service:

`V1, V2, V3, V4, V10, V14, V17, Amount`

> Note: `V1–V17` are anonymized PCA-transformed numerical components from `creditcard.csv`. No invented real-world labels are attached to them.

---

## Local Setup Instructions

### Prerequisites
- Node.js 18+ and npm
- MongoDB (local instance or MongoDB Atlas URI)
- Python 3.10+ (for Member 1's FastAPI ML service)

### 1. Configure & Start Backend
```bash
cd backend
cp .env.example .env
# Edit backend/.env with your MONGODB_URI and a strong JWT_SECRET
npm install
npm run test:smoke
npm run dev
```
Backend runs on `http://localhost:5000`.

### 2. Configure & Start Frontend
```bash
cd frontend
cp .env.example .env
npm install
npm run dev
```
Frontend runs on `http://localhost:5173`.

---

## Member 1 → Final ML Integration Steps

Once Member 1 completes ML development on `creditcard.csv`:

1. Place `ml_api.py`, `fraud_model.pkl`, `scaler.pkl`, `model_metadata.json`, `metrics.json`, `feature_importance.json`, and `requirements.txt` inside `ml-service/`.
2. Start the FastAPI server on port `8000`:
   ```bash
   uvicorn ml_api:app --host 127.0.0.1 --port 8000
   ```
3. In `backend/.env`, verify `ML_SERVICE_URL=http://127.0.0.1:8000` and set:
   ```env
   MOCK_ML_FALLBACK=false
   ```
4. Restart the Express backend. The top bar badge automatically switches from **Dev Mock Mode** to **ML Service Online**, and all Model Overview, Model Performance, Feature Importance, Single Prediction, and Bulk CSV Prediction features use live ML responses.

---

## Security Highlights
- Passwords hashed with **bcryptjs** (12 salt rounds)
- Signed **JWT** authentication on all private routes
- **Helmet**, strict **CORS** allowlist, and **express-rate-limit**
- Strict CSV validation: `.csv` only, 5 MB max size, 5,000 max rows, exact required column & finite number checks
- No sensitive cardholder numbers (PAN, CVV, expiry) collected or stored
- Trained model files remain isolated inside `ml-service/` and are never exposed as static assets
