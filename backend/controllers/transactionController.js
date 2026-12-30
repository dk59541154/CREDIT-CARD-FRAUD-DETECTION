const mongoose = require("mongoose");
const Transaction = require("../models/Transaction");
const { sanitizeRegex } = require("../utils/validation");

async function listTransactions(req, res, next) {
  try {
    const page = Math.max(Number(req.query.page) || 1, 1);
    const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 100);
    const skip = (page - 1) * limit;

    const filter = { userId: req.user._id };

    if (req.query.prediction === "0" || req.query.prediction === "1") {
      filter.prediction = Number(req.query.prediction);
    } else if (req.query.prediction === "genuine") {
      filter.prediction = 0;
    } else if (req.query.prediction === "fraud") {
      filter.prediction = 1;
    }

    if (req.query.source === "single" || req.query.source === "bulk") {
      filter.source = req.query.source;
    }

    if (req.query.isMock === "true") {
      filter.isMock = true;
    } else if (req.query.isMock === "false") {
      filter.isMock = false;
    }

    if (req.query.search && String(req.query.search).trim()) {
      const safe = sanitizeRegex(String(req.query.search).trim());
      filter.$or = [
        { transactionId: { $regex: safe, $options: "i" } },
        { predictionLabel: { $regex: safe, $options: "i" } },
        { batchId: { $regex: safe, $options: "i" } },
      ];
    }

    const [transactions, total] = await Promise.all([
      Transaction.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      Transaction.countDocuments(filter),
    ]);

    return res.status(200).json({
      success: true,
      transactions,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.max(Math.ceil(total / limit), 1),
      },
    });
  } catch (error) {
    return next(error);
  }
}

async function getTransactionById(req, res, next) {
  try {
    const { id } = req.params;
    const query = mongoose.Types.ObjectId.isValid(id)
      ? { _id: id, userId: req.user._id }
      : { transactionId: id, userId: req.user._id };

    const transaction = await Transaction.findOne(query).lean();

    if (!transaction) {
      return res.status(404).json({
        success: false,
        message: "Transaction record not found.",
      });
    }

    return res.status(200).json({
      success: true,
      transaction,
    });
  } catch (error) {
    return next(error);
  }
}

async function deleteTransaction(req, res, next) {
  try {
    const { id } = req.params;
    const query = mongoose.Types.ObjectId.isValid(id)
      ? { _id: id, userId: req.user._id }
      : { transactionId: id, userId: req.user._id };

    const deleted = await Transaction.findOneAndDelete(query);

    if (!deleted) {
      return res.status(404).json({
        success: false,
        message: "Transaction record not found.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Transaction deleted successfully.",
      deletedId: deleted._id,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listTransactions,
  getTransactionById,
  deleteTransaction,
};
