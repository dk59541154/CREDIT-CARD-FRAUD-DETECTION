const express = require("express");
const {
  listTransactions,
  getTransactionById,
  deleteTransaction,
} = require("../controllers/transactionController");
const { protect } = require("../middleware/authMiddleware");

const router = express.Router();

router.use(protect);
router.get("/", listTransactions);
router.get("/:id", getTransactionById);
router.delete("/:id", deleteTransaction);

module.exports = router;
