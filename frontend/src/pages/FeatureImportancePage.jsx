import React, { useEffect, useState, useCallback } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Cell,
} from "recharts";
import { Layers, Info } from "lucide-react";
import { modelService } from "../services/modelService";
import LoadingSpinner from "../components/LoadingSpinner";
import PendingMlState from "../components/PendingMlState";

const BAR_COLORS = [
  "#0B192C",
  "#1D4ED8",
  "#2563EB",
  "#3B82F6",
  "#4F46E5",
  "#6366F1",
  "#64748B",
  "#94A3B8",
];

export default function FeatureImportancePage() {
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(true);

  const loadImportance = useCallback(async () => {
    setLoading(true);
    try {
      const data = await modelService.getFeatureImportance();
      setResult(data);
    } catch {
      setResult({ available: false, data: null });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadImportance();
  }, [loadImportance]);

  if (loading) {
    return <LoadingSpinner label="Loading feature importance rankings..." />;
  }

  if (!result?.available || !result?.data) {
    return (
      <PendingMlState
        title="Feature Importance Pending Member 1 Model Delivery"
        description="Feature importance rankings are computed strictly from the trained ML model and served via FastAPI (/model/feature-importance). No synthetic rankings or invented meanings for anonymized PCA components (V1–V28) are displayed."
        onRetry={loadImportance}
        retrying={loading}
      />
    );
  }

  const rawItems = Array.isArray(result.data)
    ? result.data
    : result.data.features || result.data.importances || [];
  const method = result.data.method || "Model-derived feature importance";

  const ranked = [...rawItems]
    .map((item) => ({
      feature: item.feature || item.name,
      importance: Number(item.importance ?? item.value ?? 0),
    }))
    .sort((a, b) => b.importance - a.importance);

  return (
    <div className="space-y-6">
      <div className="card-surface p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
            <Layers className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#0B192C]">
              Model Feature Importance
            </h3>
            <p className="text-xs text-slate-500">
              Method: <span className="font-semibold text-slate-700">{method}</span>
            </p>
          </div>
        </div>
        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          {result.data.model_status === "archived" ? "Archived Model Values" : "Actual Model Values"}
        </span>
      </div>

      <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-3 flex items-start gap-2.5 text-xs text-blue-900">
        <Info className="h-4 w-4 shrink-0 mt-0.5 text-blue-700" />
        <p>
          Features <strong>V1–V17</strong> are anonymized Principal Component Analysis
          (PCA) components from the dataset. In accordance with data integrity
          standards, no real-world semantic labels are assigned to them.
        </p>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-5 gap-6">
        <div className="card-surface p-6 xl:col-span-3">
          <h4 className="text-sm font-bold text-[#0B192C] mb-4">
            Horizontal Importance Chart
          </h4>
          <div className="h-[340px]">
            <ResponsiveContainer width="100%" height={340}>
              <BarChart
                data={ranked}
                layout="vertical"
                margin={{ top: 5, right: 20, left: 20, bottom: 5 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis type="number" tick={{ fontSize: 11 }} />
                <YAxis
                  dataKey="feature"
                  type="category"
                  width={65}
                  tick={{ fontSize: 12, fontWeight: 600 }}
                />
                <Tooltip formatter={(val) => [Number(val).toFixed(5), "Importance"]} />
                <Bar dataKey="importance" radius={[0, 6, 6, 0]}>
                  {ranked.map((entry, idx) => (
                    <Cell
                      key={entry.feature}
                      fill={BAR_COLORS[idx % BAR_COLORS.length]}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card-surface overflow-hidden xl:col-span-2">
          <div className="px-5 py-4 border-b border-slate-100">
            <h4 className="text-sm font-bold text-[#0B192C]">Feature Rankings</h4>
          </div>
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3 font-semibold">Rank</th>
                <th className="px-5 py-3 font-semibold">Feature</th>
                <th className="px-5 py-3 font-semibold text-right">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ranked.map((item, idx) => (
                <tr key={item.feature} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-semibold text-slate-500">
                    #{idx + 1}
                  </td>
                  <td className="px-5 py-3 font-mono font-bold text-[#0B192C]">
                    {item.feature}
                  </td>
                  <td className="px-5 py-3 font-mono text-xs text-slate-700 text-right">
                    {item.importance.toFixed(5)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
