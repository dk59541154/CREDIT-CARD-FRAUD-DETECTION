import React from "react";
import { AlertTriangle, FlaskConical } from "lucide-react";

export default function MockModeBanner({ health }) {
  if (!health || health.connected) return null;

  const isMock = health.mode === "mock-dev";

  return (
    <div
      className={`rounded-xl border px-4 py-3 flex items-start gap-3 text-sm ${
        isMock
          ? "bg-amber-50 border-amber-200 text-amber-900"
          : "bg-slate-100 border-slate-300 text-slate-800"
      }`}
    >
      {isMock ? (
        <FlaskConical className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
      ) : (
        <AlertTriangle className="h-5 w-5 text-slate-600 shrink-0 mt-0.5" />
      )}
      <div className="min-w-0">
        <p className="font-semibold">
          {isMock
            ? "Temporary Development Mode — FastAPI ML Service Not Connected"
            : "ML Prediction Service Disconnected"}
        </p>
        <p className="text-xs mt-0.5 leading-relaxed opacity-90">
          {isMock
            ? "Predictions returned right now are clearly labelled temporary mock responses for Member 2 frontend/backend testing only. No real ML predictions, probabilities, accuracy metrics, or feature importances are generated until Member 1 connects the FastAPI service."
            : "Connect and start the Python FastAPI service configured in ML_SERVICE_URL to enable live predictions and model analytics."}
        </p>
      </div>
    </div>
  );
}
