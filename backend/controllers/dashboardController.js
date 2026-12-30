const Transaction = require("../models/Transaction");

async function getDashboardStats(req, res, next) {
  try {
    const userId = req.user._id;

    const [totalsAgg, trendAgg, mockCount] = await Promise.all([
      Transaction.aggregate([
        { $match: { userId } },
        {
          $group: {
            _id: null,
            totalTransactions: { $sum: 1 },
            genuineTransactions: {
              $sum: { $cond: [{ $eq: ["$prediction", 0] }, 1, 0] },
            },
            fraudulentTransactions: {
              $sum: { $cond: [{ $eq: ["$prediction", 1] }, 1, 0] },
            },
            totalAmount: { $sum: "$amount" },
            fraudAmount: {
              $sum: { $cond: [{ $eq: ["$prediction", 1] }, "$amount", 0] },
            },
          },
        },
      ]),
      Transaction.aggregate([
        { $match: { userId } },
        {
          $group: {
            _id: {
              $dateToString: { format: "%Y-%m-%d", date: "$createdAt" },
            },
            total: { $sum: 1 },
            genuine: {
              $sum: { $cond: [{ $eq: ["$prediction", 0] }, 1, 0] },
            },
            fraud: {
              $sum: { $cond: [{ $eq: ["$prediction", 1] }, 1, 0] },
            },
          },
        },
        { $sort: { _id: 1 } },
        { $limit: 30 },
      ]),
      Transaction.countDocuments({ userId, isMock: true }),
    ]);

    const summary = totalsAgg[0] || {
      totalTransactions: 0,
      genuineTransactions: 0,
      fraudulentTransactions: 0,
      totalAmount: 0,
      fraudAmount: 0,
    };

    const fraudPercentage =
      summary.totalTransactions > 0
        ? Number(
            ((summary.fraudulentTransactions / summary.totalTransactions) * 100).toFixed(2)
          )
        : 0;

    const trend = trendAgg.map((item) => ({
      date: item._id,
      total: item.total,
      genuine: item.genuine,
      fraud: item.fraud,
    }));

    return res.status(200).json({
      success: true,
      stats: {
        totalTransactions: summary.totalTransactions,
        genuineTransactions: summary.genuineTransactions,
        fraudulentTransactions: summary.fraudulentTransactions,
        fraudPercentage,
        totalAmount: Number(summary.totalAmount.toFixed(2)),
        fraudAmount: Number(summary.fraudAmount.toFixed(2)),
        mockTransactionsCount: mockCount,
      },
      trend,
    });
  } catch (error) {
    return next(error);
  }
}

async function getRecentTransactions(req, res, next) {
  try {
    const limit = Math.min(Math.max(Number(req.query.limit) || 8, 1), 25);

    const transactions = await Transaction.find({ userId: req.user._id })
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean();

    return res.status(200).json({
      success: true,
      transactions,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = { getDashboardStats, getRecentTransactions };
