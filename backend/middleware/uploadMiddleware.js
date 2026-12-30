const multer = require("multer");
const path = require("path");
const env = require("../config/env");

const storage = multer.memoryStorage();

function fileFilter(_req, file, cb) {
  const ext = path.extname(file.originalname || "").toLowerCase();
  const allowedMimes = [
    "text/csv",
    "application/csv",
    "application/vnd.ms-excel",
    "text/plain",
  ];

  if (ext !== ".csv" && !allowedMimes.includes(file.mimetype)) {
    const error = new Error("Only .csv files are allowed for bulk fraud detection.");
    error.statusCode = 400;
    return cb(error, false);
  }

  return cb(null, true);
}

const csvUpload = multer({
  storage,
  limits: {
    fileSize: env.maxCsvFileSizeBytes,
    files: 1,
  },
  fileFilter,
});

module.exports = { csvUpload };
