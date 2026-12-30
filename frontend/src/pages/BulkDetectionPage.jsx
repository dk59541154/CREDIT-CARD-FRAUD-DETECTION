import React, { useState, useRef } from "react";
import { useOutletContext } from "react-router-dom";
import {
  UploadCloud,
  FileSpreadsheet,
  Download,
  AlertCircle,
  CheckCircle2,
  ShieldCheck,
  ShieldAlert,
  Percent,
  Trash2,
} from "lucide-react";
import { predictionService } from "../services/predictionService";
import { getApiErrorMessage } from "../services/api";
import MockModeBanner from "../components/MockModeBanner";
import StatCard from "../components/StatCard";
import { PredictionBadge } from "../components/StatusBadge";
import {
  REQUIRED_FEATURES,
  exportTransactionsToCsv,
  formatCurrency,
} from "../utils/constants";

export default function BulkDetectionPage() {
  const { modelHealth } = useOutletContext();
  const fileInputRef = useRef(null);

  const [selectedFile, setSelectedFile] = useState(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [response, setResponse] = useState(null);
  const [filter, setFilter] = useState("all");

  const validateAndSelectFile = (file) => {
    setError("");
    setResponse(null);
    if (!file) return;

    if (!file.name.toLowerCase().endsWith(".csv")) {
      setError("Only .csv files are supported for bulk detection.");
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setError("CSV file exceeds the safe 5 MB maximum upload limit.");
      return;
    }

    setSelectedFile(file);
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    validateAndSelectFile(file);
  };

  const handleUpload = async () => {
    if (!selectedFile) {
      setError("Please select a CSV file first.");
      return;
    }

    setUploading(true);
    setError("");
    try {
      const data = await predictionService.predictBulk(selectedFile);
      setResponse(data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Bulk prediction failed."));
    } finally {
      setUploading(false);
    }
  };

  const downloadTemplate = () => {
    const template = `${REQUIRED_FEATURES.join(",")}\n`;
    const blob = new Blob([template], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fraud_detection_template.csv";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const filteredResults = (response?.results || []).filter((item) => {
    if (filter === "genuine") return item.prediction === 0;
    if (filter === "fraud") return item.prediction === 1;
    return true;
  });

  return (
    <div className="space-y-6">
      <MockModeBanner health={modelHealth} />

      <div className="card-surface p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h3 className="text-lg font-bold text-[#0B192C]">
              Upload CSV for Bulk Fraud Detection
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Required columns:{" "}
              <span className="font-mono font-semibold text-slate-700">
                {REQUIRED_FEATURES.join(", ")}
              </span>{" "}
              • Max file size: 5 MB • Max rows: 5,000.
            </p>
          </div>
          <button
            type="button"
            onClick={downloadTemplate}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Download CSV Template
          </button>
        </div>

        {/* Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`rounded-2xl border-2 border-dashed p-10 text-center cursor-pointer transition-all ${
            dragging
              ? "border-blue-600 bg-blue-50/70"
              : "border-slate-300 hover:border-blue-400 hover:bg-slate-50"
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,text/csv"
            className="hidden"
            onChange={(e) => validateAndSelectFile(e.target.files?.[0])}
          />
          <div className="mx-auto h-14 w-14 rounded-2xl bg-blue-50 border border-blue-100 text-blue-700 flex items-center justify-center mb-3">
            <UploadCloud className="h-7 w-7" />
          </div>
          <p className="text-sm font-semibold text-[#0B192C]">
            Click to browse or drag and drop a CSV file here
          </p>
          <p className="text-xs text-slate-500 mt-1">
            All rows are validated strictly before forwarding to the prediction service.
          </p>
        </div>

        {selectedFile && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-slate-50 border border-slate-200 px-4 py-3">
            <div className="flex items-center gap-3 min-w-0">
              <FileSpreadsheet className="h-5 w-5 text-blue-700 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#0B192C] truncate">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-slate-500">
                  {(selectedFile.size / 1024).toFixed(1)} KB
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedFile(null);
                  if (fileInputRef.current) fileInputRef.current.value = "";
                }}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-700 cursor-pointer"
                aria-label="Remove file"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleUpload}
                disabled={uploading}
                className="px-4 py-2 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-sm font-semibold disabled:opacity-60 cursor-pointer"
              >
                {uploading ? "Processing CSV..." : "Run Bulk Detection"}
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 flex items-start gap-2.5 text-sm text-rose-800">
            <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}
      </div>

      {/* Results Section */}
      {response && (
        <div className="space-y-5">
          {response.warning && (
            <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 font-medium">
              {response.warning}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-5">
            <StatCard
              title="Total Processed"
              value={response.summary.totalProcessed.toLocaleString()}
              subtitle={`Batch ID: ${response.batchId}`}
              icon={CheckCircle2}
              accent="navy"
            />
            <StatCard
              title="Genuine Transactions"
              value={response.summary.genuineCount.toLocaleString()}
              subtitle="Predicted Class 0"
              icon={ShieldCheck}
              accent="green"
            />
            <StatCard
              title="Fraudulent Transactions"
              value={response.summary.fraudCount.toLocaleString()}
              subtitle="Predicted Class 1"
              icon={ShieldAlert}
              accent="red"
            />
            <StatCard
              title="Batch Fraud Rate"
              value={`${response.summary.fraudPercentage}%`}
              subtitle={response.isMock ? "Temporary mock results" : "ML model results"}
              icon={Percent}
              accent="blue"
            />
          </div>

          <div className="card-surface overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                {["all", "genuine", "fraud"].map((tab) => (
                  <button
                    key={tab}
                    onClick={() => setFilter(tab)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                      filter === tab
                        ? "bg-[#0B192C] text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
              <button
                onClick={() =>
                  exportTransactionsToCsv(
                    response.results,
                    `bulk_results_${response.batchId}.csv`
                  )
                }
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Download Results CSV
              </button>
            </div>

            <div className="overflow-x-auto max-h-[480px]">
              <table className="w-full text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500 sticky top-0">
                  <tr>
                    <th className="px-6 py-3 font-semibold">Transaction ID</th>
                    <th className="px-6 py-3 font-semibold">Amount</th>
                    <th className="px-6 py-3 font-semibold">Prediction</th>
                    <th className="px-6 py-3 font-semibold">Fraud Probability</th>
                    <th className="px-6 py-3 font-semibold">V14</th>
                    <th className="px-6 py-3 font-semibold">V17</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredResults.map((item) => (
                    <tr key={item._id} className="hover:bg-slate-50">
                      <td className="px-6 py-3 font-mono text-xs font-semibold text-[#0B192C]">
                        {item.transactionId}
                      </td>
                      <td className="px-6 py-3 font-semibold text-slate-800">
                        {formatCurrency(item.amount)}
                      </td>
                      <td className="px-6 py-3">
                        <PredictionBadge
                          prediction={item.prediction}
                          label={item.predictionLabel}
                          isMock={item.isMock}
                        />
                      </td>
                      <td className="px-6 py-3 font-mono text-xs text-slate-600">
                        {item.fraudProbability !== null &&
                        item.fraudProbability !== undefined
                          ? `${(item.fraudProbability * 100).toFixed(2)}%`
                          : "N/A (Mock)"}
                      </td>
                      <td className="px-6 py-3 font-mono text-xs text-slate-600">
                        {Number(item.inputFeatures?.V14).toFixed(4)}
                      </td>
                      <td className="px-6 py-3 font-mono text-xs text-slate-600">
                        {Number(item.inputFeatures?.V17).toFixed(4)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
