const express = require("express");
const {
  predictSingleTransaction,
  predictBulkTransactions,
} = require("../controllers/predictionController");
const { protect } = require("../middleware/authMiddleware");
const { csvUpload } = require("../middleware/uploadMiddleware");

const router = express.Router();

router.use(protect);
router.post("/single", predictSingleTransaction);
router.post("/bulk", csvUpload.single("file"), predictBulkTransactions);

module.exports = router;
