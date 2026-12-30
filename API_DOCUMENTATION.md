# API Documentation — Credit Card Fraud Detection System

Base URL (Development): `http://localhost:5000/api`

All endpoints except `/api/health`, `/api/auth/register`, and `/api/auth/login` require a JWT token in the `Authorization` header:

```http
Authorization: Bearer <jwt_token>
```

---

## 1. System Health

### `GET /api/health`
Returns Express backend status and ML integration configuration.

**Response `200 OK`:**
```json
{
  "success": true,
  "service": "credit-card-fraud-detection-backend",
  "status": "ok",
  "environment": "development",
  "mockMlFallbackEnabled": true,
  "mlServiceUrl": "http://127.0.0.1:8000",
  "timestamp": "2026-12-30T12:00:00.000Z"
}
```

---

## 2. Authentication

### `POST /api/auth/register`
Creates a new analyst user account with a bcrypt-hashed password (12 rounds).

**Request Body:**
```json
{
  "name": "Alex Morgan",
  "email": "analyst@example.com",
  "password": "securePassword123"
}
```

**Response `201 Created`:**
```json
{
  "success": true,
  "message": "Account registered successfully.",
  "token": "<jwt_token>",
  "user": {
    "id": "677...",
    "name": "Alex Morgan",
    "email": "analyst@example.com",
    "createdAt": "2026-12-30T12:00:00.000Z"
  }
}
```

### `POST /api/auth/login`
Authenticates an existing user and returns a signed JWT.

**Request Body:**
```json
{
  "email": "analyst@example.com",
  "password": "securePassword123"
}
```

### `GET /api/auth/profile`
Returns the authenticated user's profile (`Authorization` required).

---

## 3. Dashboard

### `GET /api/dashboard/stats`
Aggregates total, genuine, fraudulent counts, fraud percentage, total/flagged dollar volume, daily trend series, and count of temporary mock records for the logged-in user.

**Response `200 OK`:**
```json
{
  "success": true,
  "stats": {
    "totalTransactions": 120,
    "genuineTransactions": 116,
    "fraudulentTransactions": 4,
    "fraudPercentage": 3.33,
    "totalAmount": 24510.55,
    "fraudAmount": 8200.0,
    "mockTransactionsCount": 0
  },
  "trend": [
    { "date": "2026-12-30", "total": 120, "genuine": 116, "fraud": 4 }
  ]
}
```

### `GET /api/dashboard/recent-transactions?limit=8`
Returns the latest saved transactions for the logged-in user (`limit` clamped between 1 and 25).

---

## 4. Predictions

Both prediction routes forward requests to Member 1's Python FastAPI service configured via `ML_SERVICE_URL`.

> **Temporary Member 2 Development Mode:**  
> Only when `MOCK_ML_FALLBACK=true` **and** FastAPI is offline, prediction endpoints return a clearly labelled stub response with `"isMock": true`, `"modelSource": "mock-dev"`, `"fraudProbability": null`, and a `"warning"` message. Set `MOCK_ML_FALLBACK=false` once Member 1's FastAPI service is integrated.

### `POST /api/predictions/single`
Validates all 8 required numeric features, invokes FastAPI `POST /predict`, and saves the result in MongoDB.

**Request Body:**
```json
{
  "V1": -1.3598,
  "V2": -0.0727,
  "V3": 2.5363,
  "V4": 1.3781,
  "V10": 0.0907,
  "V14": -0.3111,
  "V17": 0.2079,
  "Amount": 149.62
}
```

**Response `201 Created`:**
```json
{
  "success": true,
  "message": "Transaction analyzed successfully by the ML model.",
  "warning": null,
  "transaction": {
    "_id": "677...",
    "transactionId": "TXN-...",
    "amount": 149.62,
    "inputFeatures": {
      "V1": -1.3598,
      "V2": -0.0727,
      "V3": 2.5363,
      "V4": 1.3781,
      "V10": 0.0907,
      "V14": -0.3111,
      "V17": 0.2079,
      "Amount": 149.62
    },
    "prediction": 0,
    "predictionLabel": "Genuine",
    "fraudProbability": 0.0214,
    "isMock": false,
    "modelSource": "ml-service",
    "source": "single",
    "createdAt": "2026-12-30T12:00:00.000Z"
  }
}
```

### `POST /api/predictions/bulk`
Accepts `multipart/form-data` with a `.csv` file under the field name `file`.

- **Required CSV columns:** `V1, V2, V3, V4, V10, V14, V17, Amount`
- **File size limit:** 5 MB (configurable via `MAX_CSV_FILE_SIZE_MB`)
- **Row limit:** 5,000 rows (configurable via `MAX_CSV_ROWS`)

Validates every row strictly before calling FastAPI `POST /predict/bulk` and inserts all results into MongoDB with a shared `batchId`.

---

## 5. Transaction History

### `GET /api/transactions`
Supports query parameters:
- `page` (default `1`)
- `limit` (default `10`, max `100`)
- `search` (matches `transactionId`, `predictionLabel`, or `batchId`)
- `prediction` (`genuine` | `fraud` | `0` | `1`)
- `source` (`single` | `bulk`)
- `isMock` (`true` | `false`)

### `GET /api/transactions/:id`
Fetch a single transaction by MongoDB `_id` or `transactionId` (scoped to logged-in user).

### `DELETE /api/transactions/:id`
Delete a transaction by MongoDB `_id` or `transactionId` (scoped to logged-in user).

---

## 6. Model Metadata & Health (FastAPI Proxy)

None of these routes invent metrics or feature importances. When FastAPI is offline, they return HTTP `200` with `{ "success": true, "available": false, "status": "pending_ml_integration", "data": null }`.

- `GET /api/model/health` → FastAPI `GET /health`
- `GET /api/model/overview` → FastAPI `GET /model/overview`
- `GET /api/model/metrics` → FastAPI `GET /model/metrics`
- `GET /api/model/feature-importance` → FastAPI `GET /model/feature-importance`

---

## FastAPI Contract Required from Member 1

| FastAPI Endpoint | Method | Purpose |
| --- | --- | --- |
| `/health` | `GET` | Return service health & model loaded status |
| `/model/overview` | `GET` | Algorithm name, dataset info, selected features, SMOTE distribution |
| `/model/metrics` | `GET` | Accuracy, Precision, Recall, F1, ROC-AUC, PR-AUC, Confusion Matrix, ROC/PR curves |
| `/model/feature-importance` | `GET` | Feature rankings and importance calculation method |
| `/predict` | `POST` | JSON with 8 features → `{ prediction, prediction_label, fraud_probability }` |
| `/predict/bulk` | `POST` | `{ transactions: [...] }` → list of prediction objects (same order) |
