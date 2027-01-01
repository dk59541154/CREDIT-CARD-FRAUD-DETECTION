const mongoose = require("mongoose");

const transactionSchema = new mongoose.Schema(
  {
    transactionId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true,
    },
    amount: {
      type: Number,
      required: true,
      min: 0,
    },
    // Mixed keeps prior PCA transaction documents readable while allowing
    // new real-world feature payloads to be stored without lossy conversion.
    inputFeatures: { type: mongoose.Schema.Types.Mixed, required: true },
    prediction: {
      type: Number,
      required: true,
      enum: [0, 1],
      index: true,
    },
    predictionLabel: {
      type: String,
      required: true,
      enum: ["Genuine", "Fraud"],
    },
    fraudProbability: {
      type: Number,
      default: null,
      min: 0,
      max: 1,
    },
    riskLevel: {
      type: String,
      enum: ["Low", "Medium", "High"],
      default: null,
    },
    modelVersion: {
      type: String,
      default: null,
    },
    behaviourFeatures: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    isMock: {
      type: Boolean,
      default: false,
      index: true,
    },
    modelSource: {
      type: String,
      enum: ["ml-service", "mock-dev"],
      default: "ml-service",
    },
    source: {
      type: String,
      enum: ["single", "bulk"],
      default: "single",
      index: true,
    },
    batchId: {
      type: String,
      default: null,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    createdAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    versionKey: false,
  }
);

transactionSchema.index({ userId: 1, createdAt: -1 });
transactionSchema.index({ userId: 1, prediction: 1, createdAt: -1 });

module.exports = mongoose.model("Transaction", transactionSchema);
