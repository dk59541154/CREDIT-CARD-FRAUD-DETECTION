const mongoose = require("mongoose");

const inputFeaturesSchema = new mongoose.Schema(
  {
    V1: { type: Number, required: true },
    V2: { type: Number, required: true },
    V3: { type: Number, required: true },
    V4: { type: Number, required: true },
    V10: { type: Number, required: true },
    V14: { type: Number, required: true },
    V17: { type: Number, required: true },
    Amount: { type: Number, required: true, min: 0 },
  },
  { _id: false }
);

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
    inputFeatures: {
      type: inputFeaturesSchema,
      required: true,
    },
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
