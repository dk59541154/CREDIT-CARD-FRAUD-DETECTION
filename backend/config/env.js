const dotenv = require("dotenv");

dotenv.config();

const REQUIRED_FEATURES = ["amount", "country_code", "channel_code", "transaction_type"];

const env = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || "development",
  mongodbUri:
    process.env.MONGODB_URI || "mongodb://127.0.0.1:27017/credit_card_fraud_detection",
  jwtSecret: process.env.JWT_SECRET || "dev_only_change_this_secret_before_deployment",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || "7d",
  clientOrigin: process.env.CLIENT_ORIGIN || "http://localhost:5173",
  mlServiceUrl: (process.env.ML_SERVICE_URL || "http://127.0.0.1:8000").replace(/\/+$/, ""),
  mlServiceTimeoutMs: Number(process.env.ML_SERVICE_TIMEOUT_MS) || 15000,
  mockMlFallback:
    String(process.env.MOCK_ML_FALLBACK || "false").toLowerCase() === "true",
  maxCsvFileSizeBytes: (Number(process.env.MAX_CSV_FILE_SIZE_MB) || 5) * 1024 * 1024,
  maxCsvRows: Number(process.env.MAX_CSV_ROWS) || 5000,
  requiredFeatures: REQUIRED_FEATURES,
};

module.exports = env;
