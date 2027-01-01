import React, { useEffect, useState, useCallback } from "react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { modelService } from "../services/modelService";
import LoadingSpinner from "../components/LoadingSpinner";
import PendingMlState from "../components/PendingMlState";
import StatCard from "../components/StatCard";
import { Target, CheckCircle2, Activity, Gauge, Award, TrendingUp } from "lucide-react";

function formatMetric(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return "—";
  }
  const num = Number(value);
  return num <= 1 ? `${(num * 100).toFixed(2)}%` : num.toFixed(4);
}

export default function ModelPerformancePage() {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    try {
      const data = await modelService.getMetrics();
      setResult(data);
    } catch {
      setResult({ available: false, data: null });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMetrics();
  }, [loadMetrics]);

  if (loading) {
    return <LoadingSpinner label="Loading actual model evaluation metrics..." />;
  }

  if (!result?.available || !result?.data) {
    return (
      <PendingMlState
        title="Complete Dataset Evaluation Unavailable"
        description="The current model artifacts came from a truncated 1 MB snapshot and are blocked by FastAPI. Place the complete 284,807-row creditcard.csv in ml-service/ and run the training command to publish real stratified test metrics here."
        onRetry={loadMetrics}
        retrying={loading}
      />
    );
  }

  const data = result.data;
  const cm = data.confusion_matrix || data.confusionMatrix || null;
  const rocCurve = data.roc_curve || data.rocCurve || [];
  const prCurve = data.pr_curve || data.prCurve || [];
  const comparison = data.model_comparison || data.modelComparison || [];
  const evaluation = data.evaluation || {};

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-blue-700">
            {data.model_status === "archived"
              ? "Archived Test-Set Evaluation"
              : "Actual Test-Set Evaluation (Unmodified Distribution)"}
          </p>
          <h3 className="text-lg font-bold text-[#0B192C] mt-0.5">
            {data.model_name || data.algorithm || "Selected Best Model"}
          </h3>
        </div>
        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          {data.model_status === "archived" ? "Archived Model Metrics" : "Verified FastAPI Output"}
        </span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          ["Test samples", evaluation.test_samples],
          ["Genuine transactions", evaluation.genuine_count],
          ["Fraudulent transactions", evaluation.fraud_count],
        ].map(([label, value]) => (
          <div key={label} className="card-surface px-5 py-4">
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="text-xl font-bold text-[#0B192C] mt-1">
              {Number.isFinite(Number(value)) ? Number(value).toLocaleString() : "—"}
            </p>
          </div>
        ))}
      </div>

      {data.warning && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900 leading-relaxed">
          <strong>Evaluation Notice:</strong> {data.warning}
        </div>
      )}

      {/* KPI Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
        <StatCard
          title="Accuracy"
          value={formatMetric(data.accuracy)}
          subtitle="Overall correct classifications"
          icon={CheckCircle2}
          accent="navy"
        />
        <StatCard
          title="Precision (Fraud)"
          value={formatMetric(data.precision)}
          subtitle="Share of flagged alerts that are true fraud"
          icon={Target}
          accent="blue"
        />
        <StatCard
          title="Recall (Fraud)"
          value={formatMetric(data.recall)}
          subtitle="Share of actual fraud cases caught"
          icon={Activity}
          accent="green"
        />
        <StatCard
          title="F1-Score"
          value={formatMetric(data.f1_score ?? data.f1Score)}
          subtitle="Harmonic mean of precision & recall"
          icon={Award}
          accent="blue"
        />
        <StatCard
          title="ROC-AUC"
          value={formatMetric(data.roc_auc ?? data.rocAuc)}
          subtitle="Area under ROC curve"
          icon={Gauge}
          accent="navy"
        />
        <StatCard
          title="PR-AUC"
          value={formatMetric(data.pr_auc ?? data.prAuc)}
          subtitle="Area under Precision-Recall curve"
          icon={TrendingUp}
          accent="amber"
        />
      </div>

      {/* Confusion Matrix */}
      {cm && (
        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-[#0B192C] mb-1">Confusion Matrix</h3>
          <p className="text-xs text-slate-500 mb-4">
            Counts measured on the untouched stratified test split
          </p>
          <div className="grid grid-cols-2 gap-3 max-w-md">
            <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-4 text-center">
              <p className="text-[11px] font-semibold uppercase text-emerald-700">
                True Negative (TN)
              </p>
              <p className="text-2xl font-extrabold text-emerald-900 mt-1">
                {Number(cm.tn ?? cm[0]?.[0] ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-center">
              <p className="text-[11px] font-semibold uppercase text-amber-700">
                False Positive (FP)
              </p>
              <p className="text-2xl font-extrabold text-amber-900 mt-1">
                {Number(cm.fp ?? cm[0]?.[1] ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-4 text-center">
              <p className="text-[11px] font-semibold uppercase text-rose-700">
                False Negative (FN)
              </p>
              <p className="text-2xl font-extrabold text-rose-900 mt-1">
                {Number(cm.fn ?? cm[1]?.[0] ?? 0).toLocaleString()}
              </p>
            </div>
            <div className="rounded-xl bg-blue-50 border border-blue-200 p-4 text-center">
              <p className="text-[11px] font-semibold uppercase text-blue-700">
                True Positive (TP)
              </p>
              <p className="text-2xl font-extrabold text-blue-900 mt-1">
                {Number(cm.tp ?? cm[1]?.[1] ?? 0).toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      )}

      {data.classification_report && (
        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-[#0B192C] mb-3">Classification Report</h3>
          <pre className="overflow-x-auto rounded-xl bg-slate-50 border border-slate-200 p-4 text-xs leading-relaxed text-slate-700">
            {data.classification_report}
          </pre>
        </div>
      )}

      {/* Curves */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-5">
        {rocCurve.length > 0 && (
          <div className="card-surface p-5">
            <h3 className="text-sm font-bold text-[#0B192C]">ROC Curve</h3>
            <div className="h-[280px] mt-4">
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={rocCurve}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="fpr" type="number" domain={[0, 1]} tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="tpr"
                    name="TPR"
                    stroke="#1D4ED8"
                    dot={false}
                    strokeWidth={2.5}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {prCurve.length > 0 && (
          <div className="card-surface p-5">
            <h3 className="text-sm font-bold text-[#0B192C]">
              Precision-Recall Curve
            </h3>
            <div className="h-[280px] mt-4">
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={prCurve}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="recall" type="number" domain={[0, 1]} tick={{ fontSize: 11 }} />
                  <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend />
                  <Line
                    type="monotone"
                    dataKey="precision"
                    name="Precision"
                    stroke="#10B981"
                    dot={false}
                    strokeWidth={2.5}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
      </div>

      {/* Model Comparison */}
      {comparison.length > 0 && (
        <div className="card-surface p-6">
          <h3 className="text-base font-bold text-[#0B192C] mb-1">
            Model Comparison
          </h3>
          <p className="text-xs text-slate-500 mb-4">
            Precision, Recall, and F1-Score across evaluated candidate classifiers
          </p>
          <div className="h-[300px]">
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={comparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="model" tick={{ fontSize: 11 }} />
                <YAxis domain={[0, 1]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar dataKey="precision" name="Precision" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="recall" name="Recall" fill="#10B981" radius={[4, 4, 0, 0]} />
                <Bar dataKey="f1_score" name="F1-Score" fill="#0B192C" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
