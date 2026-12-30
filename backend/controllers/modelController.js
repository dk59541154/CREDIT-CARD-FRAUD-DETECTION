const mlServiceClient = require("../services/mlServiceClient");

async function getOverview(_req, res, next) {
  try {
    const result = await mlServiceClient.getModelOverview();
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

async function getMetrics(_req, res, next) {
  try {
    const result = await mlServiceClient.getModelMetrics();
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

async function getFeatureImportance(_req, res, next) {
  try {
    const result = await mlServiceClient.getFeatureImportance();
    return res.status(200).json({
      success: true,
      ...result,
    });
  } catch (error) {
    return next(error);
  }
}

async function getHealth(_req, res, next) {
  try {
    const health = await mlServiceClient.checkMlHealth();
    return res.status(200).json({
      success: true,
      mlService: health,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getOverview,
  getMetrics,
  getFeatureImportance,
  getHealth,
};
