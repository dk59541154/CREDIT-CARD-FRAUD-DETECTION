function validateEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Validates the real-world prediction contract consumed by FastAPI.
 * Returns { valid: true, features } or { valid: false, errors: [...] }.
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

  const requiredTextFields = [
    ["country_code", "Country / region code"],
    ["channel_code", "Channel code"],
    ["transaction_type", "Transaction type"],
  ];

  for (const [field, label] of requiredTextFields) {
    const rawValue = payload[field];
    if (rawValue === undefined || rawValue === null || rawValue === "") {
      errors.push(`${label} is required.`);
      continue;
    }
    if (typeof rawValue !== "string" && typeof rawValue !== "number") {
      errors.push(`${label} must be a string or code.`);
      continue;
    }
    const value = String(rawValue).trim();
    if (!value || value.length > 16) {
      errors.push(`${label} must contain between 1 and 16 characters.`);
      continue;
    }
    features[field] = value;
  }

  const amountRaw = payload.amount;
  if (amountRaw === undefined || amountRaw === null || amountRaw === "") {
    errors.push("Transaction amount is required.");
  } else {
    const amount = Number(amountRaw);
    if (!Number.isFinite(amount)) {
      errors.push("Transaction amount must be a valid finite number.");
    } else if (amount < 0) {
      errors.push("Transaction amount must be greater than or equal to 0.");
    } else {
      features.amount = amount;
    }
  }

  const behaviourPreset = payload.behaviour_preset ?? "normal_history";
  if (typeof behaviourPreset !== "string" || !behaviourPreset.trim() || behaviourPreset.length > 64) {
    errors.push("Previous transaction behaviour preset is invalid.");
  } else {
    features.behaviour_preset = behaviourPreset.trim();
  }

  const hasPrevCount = payload.prev_tx_count !== undefined && payload.prev_tx_count !== null && payload.prev_tx_count !== "";
  const hasPrevTotal = payload.prev_tx_total !== undefined && payload.prev_tx_total !== null && payload.prev_tx_total !== "";
  if (hasPrevCount !== hasPrevTotal) {
    errors.push("Provide both prev_tx_count and prev_tx_total, or use a behaviour_preset.");
  }
  if (hasPrevCount && hasPrevTotal) {
    const prevCount = Number(payload.prev_tx_count);
    const prevTotal = Number(payload.prev_tx_total);
    if (!Number.isInteger(prevCount) || prevCount < 0 || prevCount > 1000) {
      errors.push("Previous transaction count must be an integer between 0 and 1000.");
    } else if (!Number.isFinite(prevTotal) || prevTotal < 0) {
      errors.push("Previous transaction total must be a finite number greater than or equal to 0.");
    } else {
      features.prev_tx_count = prevCount;
      features.prev_tx_total = prevTotal;
      delete features.behaviour_preset;
    }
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
