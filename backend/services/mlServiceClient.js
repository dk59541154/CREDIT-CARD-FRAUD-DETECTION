const axios = require("axios");
const env = require("../config/env");

const mlClient = axios.create({
  baseURL: env.mlServiceUrl,
  timeout: env.mlServiceTimeoutMs,
  headers: {
    "Content-Type": "application/json",
  },
});

const PENDING_MESSAGE =
  "FastAPI ML service is not connected yet. Model artifacts, metrics, and feature importance will appear automatically once Member 1 starts the ML service.";

/**
 * Clearly labelled temporary development stub ONLY for Member 2 UI/API testing.
 * Never returns invented model probabilities or accuracy metrics.
 * Activated strictly when MOCK_ML_FALLBACK=true AND FastAPI is unreachable.
 */
function buildTemporaryMockPrediction(features) {
  // Simple transparent placeholder rule purely to allow testing both UI states
  const flaggedForUiTest = Number(features.amount) >= 5000;
  return {
    prediction: flaggedForUiTest ? 1 : 0,
    predictionLabel: flaggedForUiTest ? "Fraud" : "Genuine",
    fraudProbability: null,
    isMock: true,
    modelSource: "mock-dev",
    warning:
      "TEMPORARY DEVELOPMENT RESPONSE — Not produced by an ML model. Connect Member 1's FastAPI service for real predictions.",
  };
}

function createMlUnavailableError(originalError) {
  const err = new Error(
    `ML prediction service is unavailable at ${env.mlServiceUrl}. Start the Python FastAPI service or enable MOCK_ML_FALLBACK=true during Member 2 testing.`
  );
  err.statusCode = 503;
  err.details = originalError?.message || "Connection refused";
  return err;
}

async function checkMlHealth() {
  try {
    const response = await mlClient.get("/health", { timeout: 3000 });
    return {
      connected: true,
      url: env.mlServiceUrl,
      mockFallbackEnabled: env.mockMlFallback,
      mode: "ml-service",
      details: response.data,
    };
  } catch (error) {
    return {
      connected: false,
      url: env.mlServiceUrl,
      mockFallbackEnabled: env.mockMlFallback,
      mode: env.mockMlFallback ? "mock-dev" : "disconnected",
      message: env.mockMlFallback
        ? "FastAPI ML service offline. Temporary development mock responses are enabled for prediction testing only."
        : "FastAPI ML service is offline.",
      error: error.code || error.message,
    };
  }
}

async function getModelOverview() {
  try {
    const response = await mlClient.get("/model/overview");
    return {
      available: true,
      status: "connected",
      source: "ml-service",
      data: response.data,
    };
  } catch (_error) {
    return {
      available: false,
      status: "pending_ml_integration",
      source: "none",
      message: PENDING_MESSAGE,
      data: null,
    };
  }
}

async function getModelMetrics() {
  try {
    const response = await mlClient.get("/model/metrics");
    return {
      available: true,
      status: "connected",
      source: "ml-service",
      data: response.data,
    };
  } catch (_error) {
    return {
      available: false,
      status: "pending_ml_integration",
      source: "none",
      message: PENDING_MESSAGE,
      data: null,
    };
  }
}

async function getFeatureImportance() {
  try {
    const response = await mlClient.get("/model/feature-importance");
    return {
      available: true,
      status: "connected",
      source: "ml-service",
      data: response.data,
    };
  } catch (_error) {
    return {
      available: false,
      status: "pending_ml_integration",
      source: "none",
      message: PENDING_MESSAGE,
      data: null,
    };
  }
}

function normalizeMlPredictionResponse(raw) {
  // v2 returns a display label in `prediction` and the numeric class in
  // `prediction_class`; older FastAPI responses returned a numeric prediction.
  const predictionValue = raw.prediction_class ?? raw.class ?? raw.prediction;
  const prediction = typeof predictionValue === "string"
    ? ({ Fraud: 1, Genuine: 0 }[predictionValue] ?? Number(predictionValue))
    : Number(predictionValue);
  if (prediction !== 0 && prediction !== 1) {
    throw new Error("Invalid prediction class returned by ML service (expected 0 or 1).");
  }

  const probabilityRaw =
    raw.fraud_probability ?? raw.fraudProbability ?? raw.probability ?? null;
  const fraudProbability =
    probabilityRaw !== null && Number.isFinite(Number(probabilityRaw))
      ? Number(probabilityRaw)
      : null;

  return {
    prediction,
    predictionLabel: raw.prediction_label || raw.predictionLabel || (prediction === 1 ? "Fraud" : "Genuine"),
    fraudProbability,
    riskLevel: raw.risk_level || raw.riskLevel || null,
    modelVersion: raw.model_version || raw.modelVersion || null,
    behaviourFeatures: raw.behaviour_features || raw.behaviourFeatures || null,
    isMock: false,
    modelSource: "ml-service",
    warning: null,
  };
}

function formatMlValidationDetail(detail) {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (typeof item === "string") return item;
        const location = Array.isArray(item?.loc) ? item.loc.slice(1).join(".") : "input";
        return item?.msg ? `${location}: ${item.msg}` : JSON.stringify(item);
      })
      .join("; ");
  }
  return detail ? JSON.stringify(detail) : "ML service rejected the prediction input.";
}

async function predictSingle(features) {
  try {
    const response = await mlClient.post("/predict", features);
    return normalizeMlPredictionResponse(response.data);
  } catch (error) {
    if (error.response && error.response.status >= 400 && error.response.status < 500) {
      const err = new Error(
        formatMlValidationDetail(error.response.data?.detail)
      );
      err.statusCode = error.response.status;
      throw err;
    }

    if (env.mockMlFallback) {
      return buildTemporaryMockPrediction(features);
    }

    throw createMlUnavailableError(error);
  }
}

async function predictBulk(transactions) {
  try {
    const response = await mlClient.post("/predict/bulk", { transactions });
    const rawList = Array.isArray(response.data)
      ? response.data
      : response.data?.predictions || [];

    if (rawList.length !== transactions.length) {
      throw new Error("ML service returned a mismatched number of bulk predictions.");
    }

    return rawList.map((item) => normalizeMlPredictionResponse(item));
  } catch (error) {
    if (error.response && error.response.status >= 400 && error.response.status < 500) {
      const err = new Error(
        formatMlValidationDetail(error.response.data?.detail)
      );
      err.statusCode = error.response.status;
      throw err;
    }

    if (env.mockMlFallback) {
      return transactions.map((features) => buildTemporaryMockPrediction(features));
    }

    throw createMlUnavailableError(error);
  }
}

module.exports = {
  checkMlHealth,
  getModelOverview,
  getModelMetrics,
  getFeatureImportance,
  predictSingle,
  predictBulk,
};
