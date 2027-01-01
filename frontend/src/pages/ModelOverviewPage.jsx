import React, { useEffect, useState, useCallback } from "react";
import {
  Database,
  GitBranch,
  Layers,
  Target,
  Cpu,
  CheckCircle2,
  ArrowRight,
  Scale,
} from "lucide-react";
import { modelService } from "../services/modelService";
import LoadingSpinner from "../components/LoadingSpinner";
import PendingMlState from "../components/PendingMlState";
import { REQUIRED_FEATURES } from "../utils/constants";

const WORKFLOW_STEPS = [
  "Data Ingestion (creditcard.csv)",
  "Stratified Train / Test Split",
  "Preprocessing / Scaling (fit on train only)",
  "SMOTE Resampling (train set only)",
  "Model Training & Cross-Validation",
  "Evaluation (Test Set Untouched)",
  "Joblib Serialization",
  "FastAPI Inference Service",
];

export default function ModelOverviewPage() {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const data = await modelService.getOverview();
      setResult(data);
    } catch {
      setResult({ available: false, data: null });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  if (loading) {
    return <LoadingSpinner label="Loading ML model overview..." />;
  }

  const info = result?.available ? result.data : null;

  return (
    <div className="space-y-6">
      {!info ? (
        <PendingMlState
          title="Trained Model Metadata Not Connected Yet"
          description="Runtime algorithm details, final hyperparameters, and actual SMOTE before/after class counts will populate automatically once Member 1 completes training and runs the FastAPI ML service. Below is the static project design specification only."
          onRetry={loadOverview}
          retrying={loading}
        />
      ) : (
        <div className="card-surface p-6 bg-gradient-to-r from-[#0B192C] to-[#1D4ED8] text-white">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-400/20 text-emerald-200 text-xs font-semibold border border-emerald-300/30">
                <CheckCircle2 className="h-3.5 w-3.5" />
                {info?.model_status === "archived"
                  ? "Archived Model • Review Only"
                  : "Active Production Model Connected"}
              </span>
              <h3 className="text-2xl font-extrabold mt-2 tracking-tight">
                {info.algorithm || info.model_name}
              </h3>
              <p className="text-sm text-blue-100 mt-1">
                {info.description || "Trained Credit Card Fraud Detection classifier"}
              </p>
            </div>
            <Cpu className="h-12 w-12 text-blue-200/70" />
          </div>
        </div>
      )}

      {info?.warning && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 leading-relaxed">
          <strong>Model Data Notice:</strong> {info.warning}
        </div>
      )}

      {/* Project Architecture Spec Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-5">
        <div className="card-surface p-5">
          <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center mb-3">
            <Cpu className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Selected Algorithm
          </p>
          <p className="text-base font-bold text-[#0B192C] mt-1">
            {info?.algorithm || info?.model_name || "Pending Member 1 Selection"}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            Evaluated across Logistic Regression, Decision Tree, Random Forest, and
            XGBoost (if available).
          </p>
        </div>

        <div className="card-surface p-5">
          <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center mb-3">
            <Database className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Dataset Specification
          </p>
          <p className="text-base font-bold text-[#0B192C] mt-1">
            {info?.dataset?.name || "creditcard.csv"}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {info?.dataset?.total_rows
              ? `${Number(info.dataset.total_rows).toLocaleString()} transactions • ${info.dataset.columns || 31} columns`
              : "Target spec: 284,807 transactions • 31 columns (Time, V1–V28, Amount, Class)."}
          </p>
        </div>

        <div className="card-surface p-5">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center mb-3">
            <Target className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Target Variable
          </p>
          <p className="text-base font-bold text-[#0B192C] mt-1">Class (Binary)</p>
          <p className="text-xs text-slate-500 mt-1">
            0 = Genuine transaction • 1 = Fraudulent transaction
          </p>
        </div>

        <div className="card-surface p-5">
          <div className="h-10 w-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center mb-3">
            <Scale className="h-5 w-5" />
          </div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Imbalance Strategy
          </p>
          <p className="text-base font-bold text-[#0B192C] mt-1">
            {info?.imbalance_handling?.method || "Not specified"}
          </p>
          <p className="text-xs text-slate-500 mt-1">
            {info?.imbalance_handling?.computed_from
              ? `Configured from ${info.imbalance_handling.computed_from}.`
              : "Imbalance handling details are not available."}
          </p>
        </div>
      </div>

      {/* Selected Features */}
      <div className="card-surface p-6">
        <div className="flex items-center gap-2 mb-3">
          <Layers className="h-5 w-5 text-blue-700" />
          <h3 className="text-base font-bold text-[#0B192C]">
            Selected Input Features (Exact Inference Order)
          </h3>
        </div>
        <p className="text-xs text-slate-500 mb-4">
          V1–V17 are anonymized PCA-transformed numerical components provided by the
          dataset; no invented real-world labels are attached to them.
        </p>
        <div className="flex flex-wrap gap-2.5">
          {(info?.features || REQUIRED_FEATURES).map((feat, idx) => (
            <span
              key={feat}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-50 border border-slate-200 text-sm font-mono font-semibold text-[#0B192C]"
            >
              <span className="text-[11px] font-sans font-bold text-blue-600">
                #{idx + 1}
              </span>
              {feat}
            </span>
          ))}
        </div>
      </div>

      {/* SMOTE Distribution (only rendered from real ML metadata) */}
      {info?.smote && (
        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-[#0B192C] mb-2">
            Actual SMOTE Class Distribution (Training Set)
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4">
              <p className="text-xs font-semibold uppercase text-slate-500">
                Before SMOTE
              </p>
              <p className="text-sm mt-2 text-slate-800">
                Genuine:{" "}
                <strong>
                  {Number(info.smote.before?.genuine ?? 0).toLocaleString()}
                </strong>
              </p>
              <p className="text-sm mt-1 text-slate-800">
                Fraud:{" "}
                <strong>
                  {Number(info.smote.before?.fraud ?? 0).toLocaleString()}
                </strong>
              </p>
            </div>
            <div className="rounded-xl bg-blue-50 border border-blue-200 p-4">
              <p className="text-xs font-semibold uppercase text-blue-700">
                After SMOTE
              </p>
              <p className="text-sm mt-2 text-slate-800">
                Genuine:{" "}
                <strong>
                  {Number(info.smote.after?.genuine ?? 0).toLocaleString()}
                </strong>
              </p>
              <p className="text-sm mt-1 text-slate-800">
                Fraud:{" "}
                <strong>
                  {Number(info.smote.after?.fraud ?? 0).toLocaleString()}
                </strong>
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Pipeline Workflow */}
      <div className="card-surface p-6">
        <div className="flex items-center gap-2 mb-4">
          <GitBranch className="h-5 w-5 text-blue-700" />
          <h3 className="text-base font-bold text-[#0B192C]">
            End-to-End ML Pipeline Architecture
          </h3>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {WORKFLOW_STEPS.map((step, i) => (
            <div
              key={step}
              className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex items-start gap-2.5"
            >
              <span className="h-6 w-6 rounded-lg bg-[#0B192C] text-white text-xs font-bold flex items-center justify-center shrink-0">
                {i + 1}
              </span>
              <p className="text-xs font-semibold text-slate-800 leading-relaxed">
                {step}
              </p>
            </div>
          ))}
        </div>
        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span className="font-semibold text-slate-700">Runtime Flow:</span>
          <span>React + Tailwind</span>
          <ArrowRight className="h-3.5 w-3.5" />
          <span>Node.js + Express</span>
          <ArrowRight className="h-3.5 w-3.5" />
          <span>Python FastAPI</span>
          <ArrowRight className="h-3.5 w-3.5" />
          <span>Saved ML Model</span>
          <ArrowRight className="h-3.5 w-3.5" />
          <span>MongoDB &amp; Dashboard</span>
        </div>
      </div>
    </div>
  );
}
