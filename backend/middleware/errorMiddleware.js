const env = require("../config/env");

function notFoundHandler(req, res, _next) {
  res.status(404).json({
    success: false,
    message: `API route not found: ${req.method} ${req.originalUrl}`,
  });
}

function errorHandler(err, _req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || "Internal server error";

  if (err.code === "LIMIT_FILE_SIZE") {
    statusCode = 400;
    message = `Uploaded file exceeds the maximum allowed size of ${Math.round(
      env.maxCsvFileSizeBytes / (1024 * 1024)
    )} MB.`;
  } else if (err.name === "ValidationError") {
    statusCode = 400;
    message = Object.values(err.errors)
      .map((item) => item.message)
      .join(" ");
  } else if (err.name === "CastError") {
    statusCode = 400;
    message = `Invalid identifier format for field "${err.path}".`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyPattern || {});
    message = fields.length
      ? `A record with this ${fields.join(", ")} already exists.`
      : "Duplicate record detected.";
  }

  const response = {
    success: false,
    message,
  };

  if (err.details) {
    response.details = err.details;
  }

  if (env.nodeEnv === "development" && statusCode === 500) {
    response.stack = err.stack;
  }

  if (statusCode >= 500) {
    console.error("[Error]", err);
  }

  res.status(statusCode).json(response);
}

module.exports = { notFoundHandler, errorHandler };
