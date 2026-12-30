const express = require("express");
const {
  getOverview,
  getMetrics,
  getFeatureImportance,
  getHealth,
} = require("../controllers/modelController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect);
router.get("/overview", getOverview);
router.get("/metrics", getMetrics);
router.get("/feature-importance", getFeatureImportance);
router.get("/health", getHealth);

module.exports = router;
