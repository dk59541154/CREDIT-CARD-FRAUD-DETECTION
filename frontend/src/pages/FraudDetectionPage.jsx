import React, { useState } from "react";
import { useOutletContext, Link } from "react-router-dom";
import {
  ShieldCheck,
  ShieldAlert,
  RotateCcw,
  Send,
  AlertCircle,
  FlaskConical,
  History,
} from "lucide-react";
import { predictionService } from "../services/predictionService";
import { getApiErrorMessage } from "../services/api";
import MockModeBanner from "../components/MockModeBanner";
import { FEATURE_FORM_META, formatCurrency, formatDateTime } from "../utils/constants";

const INITIAL_FORM = {
  V1: "",
  V2: "",
  V3: "",
  V4: "",
  V10: "",
  V14: "",
  V17: "",
  Amount: "",
};

export default function FraudDetectionPage() {
  const { modelHealth } = useOutletContext();
  const [form, setForm] = useState(INITIAL_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState(null);

  const handleChange = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const handleClear = () => {
    setForm(INITIAL_FORM);
    setError("");
    setResult(null);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setResult(null);

    const payload = {};
    for (const meta of FEATURE_FORM_META) {
      const raw = form[meta.key];
      if (raw === "" || raw === null || raw === undefined) {
        setError(`Please enter a numeric value for ${meta.key}.`);
        return;
      }
      const num = Number(raw);
      if (!Number.isFinite(num)) {
        setError(`${meta.key} must be a valid finite number.`);
        return;
      }
      if (meta.key === "Amount" && num < 0) {
        setError("Amount must be greater than or equal to 0.");
        return;
      }
      payload[meta.key] = num;
    }

    setSubmitting(true);
    try {
      const data = await predictionService.predictSingle(payload);
      setResult(data);
    } catch (err) {
      setError(getApiErrorMessage(err, "Failed to analyze transaction."));
    } finally {
      setSubmitting(false);
    }
  };

  const txn = result?.transaction;
  const isFraud = txn?.prediction === 1;

  return (
    <div className="space-y-6 max-w-5xl">
      <MockModeBanner health={modelHealth} />

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
        {/* Input Form */}
        <div className="card-surface p-6 lg:col-span-3">
          <div className="mb-5">
            <h3 className="text-lg font-bold text-[#0B192C]">
              Transaction Feature Input
            </h3>
            <p className="text-xs text-slate-500 mt-1">
              Enter the exact 8 features required by the trained ML model. PCA features
              (V1–V17) are anonymized numerical components; no real-world labels are
              assigned to them.
            </p>
          </div>

          {error && (
            <div className="mb-5 rounded-xl bg-rose-50 border border-rose-200 p-3.5 flex items-start gap-2.5 text-sm text-rose-800">
              <AlertCircle className="h-4.5 w-4.5 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {FEATURE_FORM_META.map((field) => (
                <div key={field.key}>
                  <label
                    htmlFor={`field-${field.key}`}
                    className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1.5"
                  >
                    <span>{field.label}</span>
                    <span className="text-[11px] font-normal text-slate-400">
                      {field.key === "Amount" ? "USD" : "PCA"}
                    </span>
                  </label>
                  <input
                    id={`field-${field.key}`}
                    type="number"
                    step={field.step}
                    min={field.min}
                    value={form[field.key]}
                    onChange={(e) => handleChange(field.key, e.target.value)}
                    placeholder={`Enter ${field.key}`}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm font-mono text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-600/20 focus:border-blue-600"
                  />
                  <p className="mt-1 text-[11px] text-slate-400">{field.helper}</p>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={submitting}
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#1D4ED8] hover:bg-blue-700 text-white text-sm font-semibold transition-colors shadow-sm disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-4 w-4" />
                {submitting ? "Analyzing..." : "Predict Transaction"}
              </button>
              <button
                type="button"
                onClick={handleClear}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                Clear Form
              </button>
            </div>
          </form>
        </div>

        {/* Result Panel */}
        <div className="lg:col-span-2">
          {!txn ? (
            <div className="card-surface p-6 h-full flex flex-col items-center justify-center text-center min-h-[320px]">
              <div className="h-14 w-14 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mb-4">
                <ShieldCheck className="h-7 w-7" />
              </div>
              <h4 className="text-base font-bold text-[#0B192C]">
                Prediction Result
              </h4>
              <p className="text-xs text-slate-500 mt-1.5 max-w-xs leading-relaxed">
                Submit all 8 transaction features to classify the record as Genuine
                (Class 0) or Fraudulent (Class 1). Results are saved to Transaction
                History.
              </p>
            </div>
          ) : (
            <div
              className={`rounded-2xl border-2 p-6 shadow-sm space-y-5 ${
                txn.isMock
                  ? "bg-amber-50/60 border-amber-300"
                  : isFraud
                  ? "bg-rose-50/70 border-rose-300"
                  : "bg-emerald-50/70 border-emerald-300"
              }`}
            >
              {txn.isMock && (
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-xs font-semibold">
                  <FlaskConical className="h-3.5 w-3.5" />
                  Temporary Dev Mock — NOT an ML Result
                </div>
              )}

              <div className="flex items-start gap-3.5">
                <div
                  className={`h-12 w-12 rounded-2xl flex items-center justify-center shrink-0 ${
                    isFraud
                      ? "bg-rose-600 text-white"
                      : "bg-emerald-600 text-white"
                  }`}
                >
                  {isFraud ? (
                    <ShieldAlert className="h-6 w-6" />
                  ) : (
                    <ShieldCheck className="h-6 w-6" />
                  )}
                </div>
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Classification Output (Class {txn.prediction})
                  </p>
                  <h4
                    className={`text-2xl font-extrabold mt-0.5 ${
                      isFraud ? "text-rose-800" : "text-emerald-800"
                    }`}
                  >
                    {txn.predictionLabel} Transaction
                  </h4>
                </div>
              </div>

              {result?.warning && (
                <p className="text-xs text-amber-900 bg-amber-100/70 rounded-xl p-3 border border-amber-200 leading-relaxed">
                  {result.warning}
                </p>
              )}

              <div className="bg-white/90 rounded-xl border border-slate-200 p-4 space-y-2.5 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Transaction ID</span>
                  <span className="font-mono text-xs font-semibold text-slate-900">
                    {txn.transactionId}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Amount</span>
                  <span className="font-bold text-slate-900">
                    {formatCurrency(txn.amount)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Fraud Probability</span>
                  <span className="font-mono font-semibold text-slate-900">
                    {txn.fraudProbability !== null &&
                    txn.fraudProbability !== undefined
                      ? `${(txn.fraudProbability * 100).toFixed(2)}%`
                      : "N/A (Mock Mode)"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Source</span>
                  <span className="text-xs font-semibold text-slate-700">
                    {txn.isMock ? "Temporary Dev Stub" : "FastAPI ML Model"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-500">Recorded At</span>
                  <span className="text-xs text-slate-600">
                    {formatDateTime(txn.createdAt)}
                  </span>
                </div>
              </div>

              <Link
                to="/history"
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#0B192C] hover:bg-[#11243E] text-white text-xs font-semibold transition-colors"
              >
                <History className="h-4 w-4" />
                View in Transaction History
              </Link>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
