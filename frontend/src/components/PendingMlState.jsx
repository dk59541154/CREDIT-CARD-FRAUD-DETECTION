import React from "react";
import { Cpu, RefreshCw, ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

export default function PendingMlState({
  title = "Awaiting FastAPI ML Service",
  description,
  onRetry,
  retrying = false,
}) {
  return (
    <div className="card-surface p-8 md:p-10 text-center max-w-2xl mx-auto">
      <div className="mx-auto h-14 w-14 rounded-2xl bg-blue-50 border border-blue-100 flex items-center justify-center text-blue-700 mb-4">
        <Cpu className="h-7 w-7" />
      </div>
      <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200 mb-3">
        Pending Member 1 ML Integration
      </span>
      <h3 className="text-xl font-bold text-[#0B192C]">{title}</h3>
      <p className="mt-2 text-sm text-slate-600 leading-relaxed max-w-xl mx-auto">
        {description ||
          "This page displays real outputs served directly by Member 1's Python FastAPI ML service. To maintain strict scientific integrity, no mock metrics, synthetic curves, or placeholder feature importances are displayed."}
      </p>
      <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
        {onRetry && (
          <button
            onClick={onRetry}
            disabled={retrying}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-[#1D4ED8] hover:bg-blue-700 text-white text-sm font-medium transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${retrying ? "animate-spin" : ""}`} />
            Check Connection
          </button>
        )}
        <Link
          to="/settings"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium transition-colors"
        >
          View Integration Settings
          <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
    </div>
  );
}
