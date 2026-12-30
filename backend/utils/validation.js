const env = require("../config/env");

function validateEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Validates and normalizes the 8 required prediction input features.
 * Returns { valid: true, features } or { valid: false, errors: [...] }
 */
function validateTransactionFeatures(payload) {
  const errors = [];
  const features = {};

  if (!payload || typeof payload !== "object") {
    return {
      valid: false,
      errors: ["Transaction payload must be a JSON object."],
    };
  }

  for (const field of env.requiredFeatures) {
    const rawValue = payload[field];
    if (rawValue === undefined || rawValue === null || rawValue === "") {
      errors.push(`${field} is required.`);
      continue;
    }

    const numericValue = Number(rawValue);
    if (!Number.isFinite(numericValue)) {
      errors.push(`${field} must be a valid finite number.`);
      continue;
    }

    if (field === "Amount" && numericValue < 0) {
      errors.push("Amount must be greater than or equal to 0.");
      continue;
    }

    features[field] = numericValue;
  }

  if (errors.length > 0) {
    return { valid: false, errors };
  }

  return { valid: true, features };
}

function generateTransactionId(prefix = "TXN") {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 8).toUpperCase();
  return `${prefix}-${timestamp}-${random}`;
}

function sanitizeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

module.exports = {
  validateEmail,
  validateTransactionFeatures,
  generateTransactionId,
  sanitizeRegex,
};
