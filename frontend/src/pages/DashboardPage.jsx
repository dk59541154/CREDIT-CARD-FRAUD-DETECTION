import React, { useEffect, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import {
  Activity,
  ShieldCheck,
  ShieldAlert,
  Percent,
  ArrowRight,
  RefreshCw,
} from "lucide-react";
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Tooltip,
  AreaChart,
  Area,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Legend,
} from "recharts";
import { dashboardService } from "../services/dashboardService";
import { getApiErrorMessage } from "../services/api";
import StatCard from "../components/StatCard";
import MockModeBanner from "../components/MockModeBanner";
import LoadingSpinner from "../components/LoadingSpinner";
import { PredictionBadge, SourceBadge } from "../components/StatusBadge";
import TransactionDetailModal from "../components/TransactionDetailModal";
import { formatCurrency, formatDateTime } from "../utils/constants";

const PIE_COLORS = ["#10B981", "#EF4444"];

export default function DashboardPage() {
  const { modelHealth } = useOutletContext();
  const [stats, setStats] = useState(null);
  const [trend, setTrend] = useState([]);
  const [recent, setRecent] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedTxn, setSelectedTxn] = useState(null);

  const loadDashboard = async () => {
    setLoading(true);
    setError("");
    try {
      const [statsRes, recentRes] = await Promise.all([
        dashboardService.getStats(),
        dashboardService.getRecentTransactions(8),
      ]);
      setStats(statsRes.stats);
      setTrend(statsRes.trend || []);
      setRecent(recentRes.transactions || []);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to load dashboard data."));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading) {
    return <LoadingSpinner label="Loading fraud monitoring dashboard..." />;
  }

  const pieData = [
    { name: "Genuine", value: stats?.genuineTransactions || 0 },
    { name: "Fraudulent", value: stats?.fraudulentTransactions || 0 },
  ];
  const hasTransactions = (stats?.totalTransactions || 0) > 0;

  return (
    <div className="space-y-6">
      <MockModeBanner health={modelHealth} />

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 px-4 py-3 text-sm text-rose-800 flex items-center justify-between gap-4">
          <span>{error}</span>
          <button
            onClick={loadDashboard}
            className="text-xs font-semibold underline hover:text-rose-950"
          >
            Retry
          </button>
        </div>
      )}

      {/* Header actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-500">
            Real-time statistics aggregated from your saved MongoDB transactions.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            onClick={loadDashboard}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Refresh
          </button>
          <Link
            to="/detect"
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-xs font-semibold text-white transition-colors"
          >
            Analyze Transaction
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
        <StatCard
          title="Total Transactions"
          value={(stats?.totalTransactions || 0).toLocaleString()}
          subtitle={`Total volume: ${formatCurrency(stats?.totalAmount || 0)}`}
          icon={Activity}
          accent="navy"
        />
        <StatCard
          title="Genuine Transactions"
          value={(stats?.genuineTransactions || 0).toLocaleString()}
          subtitle="Classified as legitimate (Class 0)"
          icon={ShieldCheck}
          accent="green"
        />
        <StatCard
          title="Fraudulent Transactions"
          value={(stats?.fraudulentTransactions || 0).toLocaleString()}
          subtitle={`Flagged volume: ${formatCurrency(stats?.fraudAmount || 0)}`}
          icon={ShieldAlert}
          accent="red"
        />
        <StatCard
          title="Fraud Percentage"
          value={`${Number(stats?.fraudPercentage || 0).toFixed(2)}%`}
          subtitle="Share of flagged transactions"
          icon={Percent}
          accent="blue"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-5">
        {/* Pie Chart */}
        <div className="card-surface p-5 flex flex-col">
          <h3 className="text-sm font-bold text-[#0B192C]">
            Fraud vs Genuine Distribution
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Class breakdown across all recorded checks
          </p>
          <div className="flex-1 min-h-[260px] flex items-center justify-center mt-4">
            {hasTransactions ? (
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={62}
                    outerRadius={92}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {pieData.map((entry, idx) => (
                      <Cell key={entry.name} fill={PIE_COLORS[idx]} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(val) => [val.toLocaleString(), "Transactions"]}
                  />
                  <Legend verticalAlign="bottom" height={32} />
                </PieChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-slate-400 text-center px-4">
                No transactions recorded yet. Submit a transaction or upload a CSV to
                populate charts.
              </p>
            )}
          </div>
        </div>

        {/* Transaction Trend Area Chart */}
        <div className="card-surface p-5 xl:col-span-2 flex flex-col">
          <h3 className="text-sm font-bold text-[#0B192C]">Transaction Trend</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Daily total and genuine transaction volume
          </p>
          <div className="flex-1 min-h-[260px] flex items-center justify-center mt-4">
            {trend.length > 0 ? (
              <ResponsiveContainer width="100%" height={260}>
                <AreaChart data={trend}>
                  <defs>
                    <linearGradient id="totalGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1D4ED8" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#1D4ED8" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="genuineGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10B981" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748B" }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} />
                  <Tooltip />
                  <Legend />
                  <Area
                    type="monotone"
                    dataKey="total"
                    name="Total"
                    stroke="#1D4ED8"
                    strokeWidth={2}
                    fill="url(#totalGrad)"
                  />
                  <Area
                    type="monotone"
                    dataKey="genuine"
                    name="Genuine"
                    stroke="#10B981"
                    strokeWidth={2}
                    fill="url(#genuineGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <p className="text-sm text-slate-400">
                Daily trend data will appear once transactions are logged.
              </p>
            )}
          </div>
        </div>
      </div>

      {/* Fraud Detection Trend Line Chart */}
      <div className="card-surface p-5">
        <h3 className="text-sm font-bold text-[#0B192C]">Fraud Detection Trend</h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Daily count of transactions flagged as fraudulent (Class 1)
        </p>
        <div className="min-h-[240px] flex items-center justify-center mt-4">
          {trend.length > 0 ? (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11, fill: "#64748B" }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "#64748B" }} />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="fraud"
                  name="Fraudulent Transactions"
                  stroke="#EF4444"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: "#EF4444" }}
                  activeDot={{ r: 6 }}
                />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <p className="text-sm text-slate-400">
              Fraud trend chart will populate after transactions are analyzed.
            </p>
          )}
        </div>
      </div>

      {/* Recent Transactions Table */}
      <div className="card-surface overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-bold text-[#0B192C]">Recent Transactions</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Latest analyzed records from MongoDB
            </p>
          </div>
          <Link
            to="/history"
            className="text-xs font-semibold text-[#1D4ED8] hover:text-blue-800 inline-flex items-center gap-1"
          >
            View all
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-6 py-3 font-semibold">Transaction ID</th>
                <th className="px-6 py-3 font-semibold">Amount</th>
                <th className="px-6 py-3 font-semibold">Prediction</th>
                <th className="px-6 py-3 font-semibold">Fraud Probability</th>
                <th className="px-6 py-3 font-semibold">Source</th>
                <th className="px-6 py-3 font-semibold">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {recent.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-6 py-10 text-center text-slate-400 text-sm">
                    No recent transactions yet. Run a prediction from{" "}
                    <Link to="/detect" className="text-blue-600 font-semibold underline">
                      Fraud Detection
                    </Link>{" "}
                    or{" "}
                    <Link
                      to="/bulk-detection"
                      className="text-blue-600 font-semibold underline"
                    >
                      Bulk Detection
                    </Link>
                    .
                  </td>
                </tr>
              ) : (
                recent.map((txn) => (
                  <tr
                    key={txn._id}
                    onClick={() => setSelectedTxn(txn)}
                    className="hover:bg-blue-50/40 cursor-pointer transition-colors"
                  >
                    <td className="px-6 py-3.5 font-mono text-xs font-semibold text-[#0B192C]">
                      {txn.transactionId}
                    </td>
                    <td className="px-6 py-3.5 font-semibold text-slate-800">
                      {formatCurrency(txn.amount)}
                    </td>
                    <td className="px-6 py-3.5">
                      <PredictionBadge
                        prediction={txn.prediction}
                        label={txn.predictionLabel}
                        isMock={txn.isMock}
                      />
                    </td>
                    <td className="px-6 py-3.5 text-slate-600 font-mono text-xs">
                      {txn.fraudProbability !== null &&
                      txn.fraudProbability !== undefined
                        ? `${(txn.fraudProbability * 100).toFixed(2)}%`
                        : "N/A (Mock)"}
                    </td>
                    <td className="px-6 py-3.5">
                      <SourceBadge source={txn.source} />
                    </td>
                    <td className="px-6 py-3.5 text-xs text-slate-500">
                      {formatDateTime(txn.createdAt)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <TransactionDetailModal
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
      />
    </div>
  );
}
