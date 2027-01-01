const Transaction = require("../models/Transaction");
const mlServiceClient = require("../services/mlServiceClient");
const { parseAndValidateCsv } = require("../utils/csvParser");
const {
  validateTransactionFeatures,
  generateTransactionId,
} = require("../utils/validation");

async function predictSingleTransaction(req, res, next) {
  try {
    const validation = validateTransactionFeatures(req.body);
    if (!validation.valid) {
      return res.status(400).json({
        success: false,
        message: "Invalid transaction input features.",
        details: validation.errors,
      });
    }

    const features = validation.features;
    const predictionResult = await mlServiceClient.predictSingle(features);

    const record = await Transaction.create({
      transactionId: generateTransactionId("TXN"),
      amount: features.amount,
      inputFeatures: features,
      prediction: predictionResult.prediction,
      predictionLabel: predictionResult.predictionLabel,
      fraudProbability: predictionResult.fraudProbability,
      riskLevel: predictionResult.riskLevel,
      modelVersion: predictionResult.modelVersion,
      behaviourFeatures: predictionResult.behaviourFeatures,
      isMock: predictionResult.isMock,
      modelSource: predictionResult.modelSource,
      source: "single",
      userId: req.user._id,
    });

    return res.status(201).json({
      success: true,
      message: predictionResult.isMock
        ? "Temporary development prediction generated (ML service not connected)."
        : "Transaction analyzed successfully by the ML model.",
      warning: predictionResult.warning,
      transaction: record,
    });
  } catch (error) {
    return next(error);
  }
}

async function predictBulkTransactions(req, res, next) {
  try {
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: "Please upload a valid .csv file under the 'file' field.",
      });
    }

    const rows = parseAndValidateCsv(req.file.buffer);
    const predictions = await mlServiceClient.predictBulk(rows);
    const batchId = generateTransactionId("BATCH");

    const documents = rows.map((features, index) => {
      const pred = predictions[index];
      return {
        transactionId: generateTransactionId("BLK"),
        amount: features.amount,
        inputFeatures: features,
        prediction: pred.prediction,
        predictionLabel: pred.predictionLabel,
        fraudProbability: pred.fraudProbability,
        riskLevel: pred.riskLevel,
        modelVersion: pred.modelVersion,
        behaviourFeatures: pred.behaviourFeatures,
        isMock: pred.isMock,
        modelSource: pred.modelSource,
        source: "bulk",
        batchId,
        userId: req.user._id,
      };
    });

    const savedTransactions = await Transaction.insertMany(documents, {
      ordered: true,
    });

    const genuineCount = savedTransactions.filter((t) => t.prediction === 0).length;
    const fraudCount = savedTransactions.filter((t) => t.prediction === 1).length;
    const isMock = savedTransactions.some((t) => t.isMock);

    return res.status(201).json({
      success: true,
      message: isMock
        ? `Processed ${savedTransactions.length} rows using temporary development mock responses (ML service not connected).`
        : `Successfully analyzed ${savedTransactions.length} transactions with the ML model.`,
      warning: isMock
        ? "TEMPORARY DEVELOPMENT RESPONSE — Not produced by an ML model. Connect Member 1's FastAPI service for real predictions."
        : null,
      batchId,
      isMock,
      summary: {
        totalProcessed: savedTransactions.length,
        genuineCount,
        fraudCount,
        fraudPercentage:
          savedTransactions.length > 0
            ? Number(((fraudCount / savedTransactions.length) * 100).toFixed(2))
            : 0,
      },
      results: savedTransactions,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { predictSingleTransaction, predictBulkTransactions };
