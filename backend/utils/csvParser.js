const { parse } = require("csv-parse/sync");
const env = require("../config/env");
const { validateTransactionFeatures } = require("./validation");

const REQUIRED_CSV_COLUMNS = [
  "amount",
  "country_code",
  "channel_code",
  "transaction_type",
];

/**
 * Parses and validates an uploaded CSV buffer for bulk fraud prediction.
 * Requires real-world input columns: amount, country_code, channel_code,
 * transaction_type. behaviour_preset is optional and defaults in validation.
 */
function parseAndValidateCsv(buffer) {
  if (!buffer || buffer.length === 0) {
    const error = new Error("Uploaded CSV file is empty.");
    error.statusCode = 400;
    throw error;
  }

  let records;
  try {
    records = parse(buffer.toString("utf-8"), {
      columns: (headers) => headers.map((header) => String(header).trim()),
      skip_empty_lines: true,
      trim: true,
      bom: true,
    });
  } catch (err) {
    const error = new Error(`Invalid CSV format: ${err.message}`);
    error.statusCode = 400;
    throw error;
  }

  if (!Array.isArray(records) || records.length === 0) {
    const error = new Error("CSV file contains no transaction rows.");
    error.statusCode = 400;
    throw error;
  }

  if (records.length > env.maxCsvRows) {
    const error = new Error(
      `CSV row count (${records.length}) exceeds the safe maximum limit of ${env.maxCsvRows} rows.`
    );
    error.statusCode = 400;
    throw error;
  }

  const headers = Object.keys(records[0]);
  const missingColumns = REQUIRED_CSV_COLUMNS.filter((col) => !headers.includes(col));

  if (missingColumns.length > 0) {
    const error = new Error(
      `CSV is missing required column(s): ${missingColumns.join(", ")}. Required columns are: ${REQUIRED_CSV_COLUMNS.join(", ")}. Optional column: behaviour_preset.`
    );
    error.statusCode = 400;
    throw error;
  }

  const validRows = [];
  const rowErrors = [];

  records.forEach((row, index) => {
    const result = validateTransactionFeatures(row);
    if (!result.valid) {
      rowErrors.push({
        rowNumber: index + 2, // +2 accounts for header row and 1-based indexing
        errors: result.errors,
      });
    } else {
      validRows.push(result.features);
    }
  });

  if (rowErrors.length > 0) {
    const sample = rowErrors
      .slice(0, 5)
      .map((item) => `Row ${item.rowNumber}: ${item.errors.join(" ")}`)
      .join(" | ");
    const error = new Error(
      `CSV validation failed for ${rowErrors.length} row(s). ${sample}`
    );
    error.statusCode = 400;
    error.details = rowErrors.slice(0, 20);
    throw error;
  }

  return validRows;
}

module.exports = { parseAndValidateCsv };
