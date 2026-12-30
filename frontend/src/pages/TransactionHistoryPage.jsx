import React, { useEffect, useState, useCallback } from "react";
import {
  Search,
  Download,
  Eye,
  Trash2,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
} from "lucide-react";
import { transactionService } from "../services/transactionService";
import { getApiErrorMessage } from "../services/api";
import { PredictionBadge, SourceBadge } from "../components/StatusBadge";
import TransactionDetailModal from "../components/TransactionDetailModal";
import LoadingSpinner from "../components/LoadingSpinner";
import {
  exportTransactionsToCsv,
  formatCurrency,
  formatDateTime,
} from "../utils/constants";

export default function TransactionHistoryPage() {
  const [transactions, setTransactions] = useState([]);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });
  const [search, setSearch] = useState("");
  const [predictionFilter, setPredictionFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedTxn, setSelectedTxn] = useState(null);

  const fetchTransactions = useCallback(
    async (page = 1) => {
      setLoading(true);
      setError("");
      try {
        const params = {
          page,
          limit: pagination.limit,
        };
        if (search.trim()) params.search = search.trim();
        if (predictionFilter !== "all") params.prediction = predictionFilter;
        if (sourceFilter !== "all") params.source = sourceFilter;

        const data = await transactionService.list(params);
        setTransactions(data.transactions || []);
        setPagination(data.pagination || { page: 1, limit: 10, total: 0, totalPages: 1 });
      } catch (err) {
        setError(getApiErrorMessage(err, "Failed to load transaction history."));
      } finally {
        setLoading(false);
      }
    },
    [search, predictionFilter, sourceFilter, pagination.limit]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchTransactions(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [fetchTransactions]);

  const handleDelete = async (txn) => {
    const confirmed = window.confirm(
      `Delete transaction ${txn.transactionId}? This action cannot be undone.`
    );
    if (!confirmed) return;

    try {
      await transactionService.remove(txn._id);
      if (selectedTxn?._id === txn._id) {
        setSelectedTxn(null);
      }
      fetchTransactions(pagination.page);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to delete transaction."));
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="card-surface p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-[260px]">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Transaction ID or Batch ID..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
            />
          </div>

          <select
            value={predictionFilter}
            onChange={(e) => setPredictionFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            <option value="all">All Classes</option>
            <option value="genuine">Genuine (0)</option>
            <option value="fraud">Fraud (1)</option>
          </select>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 bg-white text-sm text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
          >
            <option value="all">All Sources</option>
            <option value="single">Single Entry</option>
            <option value="bulk">Bulk CSV</option>
          </select>
        </div>

        <button
          onClick={() =>
            exportTransactionsToCsv(
              transactions,
              `transaction_history_page_${pagination.page}.csv`
            )
          }
          disabled={transactions.length === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B192C] hover:bg-[#11243E] text-white text-xs font-semibold disabled:opacity-40 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          Export Page CSV
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 flex items-start gap-2.5 text-sm text-rose-800">
          <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Table */}
      <div className="card-surface overflow-hidden">
        {loading ? (
          <LoadingSpinner label="Fetching transaction records..." />
        ) : (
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
                  <th className="px-6 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.length === 0 ? (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-6 py-12 text-center text-slate-400 text-sm"
                    >
                      No matching transactions found.
                    </td>
                  </tr>
                ) : (
                  transactions.map((txn) => (
                    <tr key={txn._id} className="hover:bg-slate-50/80 transition-colors">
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
                      <td className="px-6 py-3.5 font-mono text-xs text-slate-600">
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
                      <td className="px-6 py-3.5 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            onClick={() => setSelectedTxn(txn)}
                            className="p-2 rounded-lg text-slate-500 hover:bg-blue-50 hover:text-blue-700 cursor-pointer"
                            title="View Details"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          <button
                            onClick={() => handleDelete(txn)}
                            className="p-2 rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
                            title="Delete Record"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-600">
          <p>
            Showing <span className="font-semibold">{transactions.length}</span> of{" "}
            <span className="font-semibold">{pagination.total}</span> total records
          </p>
          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchTransactions(pagination.page - 1)}
              disabled={pagination.page <= 1 || loading}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </button>
            <span className="font-semibold text-slate-800 px-2">
              Page {pagination.page} of {pagination.totalPages}
            </span>
            <button
              onClick={() => fetchTransactions(pagination.page + 1)}
              disabled={pagination.page >= pagination.totalPages || loading}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 cursor-pointer"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <TransactionDetailModal
        transaction={selectedTxn}
        onClose={() => setSelectedTxn(null)}
        onDelete={handleDelete}
      />
    </div>
  );
}
