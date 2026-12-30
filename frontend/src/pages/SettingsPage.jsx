import React from "react";
import { useOutletContext } from "react-router-dom";
import {
  User,
  Cpu,
  Shield,
  RefreshCw,
  CheckCircle2,
  XCircle,
  FlaskConical,
  Server,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { formatDateTime } from "../utils/constants";

export default function SettingsPage() {
  const { user } = useAuth();
  const { modelHealth, checkingModel, refreshModelHealth } = useOutletContext();

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Account Profile */}
      <div className="card-surface p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="h-10 w-10 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
            <User className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#0B192C]">Analyst Account</h3>
            <p className="text-xs text-slate-500">
              Authenticated via JWT and persisted in MongoDB
            </p>
          </div>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            <p className="text-xs text-slate-500">Full Name</p>
            <p className="font-semibold text-[#0B192C] mt-0.5">{user?.name || "—"}</p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            <p className="text-xs text-slate-500">Email</p>
            <p className="font-semibold text-[#0B192C] mt-0.5 truncate">
              {user?.email || "—"}
            </p>
          </div>
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5">
            <p className="text-xs text-slate-500">Member Since</p>
            <p className="font-semibold text-[#0B192C] mt-0.5">
              {formatDateTime(user?.createdAt)}
            </p>
          </div>
        </div>
      </div>

      {/* ML Service Connection */}
      <div className="card-surface p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-[#0B192C]">
                FastAPI ML Service Integration
              </h3>
              <p className="text-xs text-slate-500">
                Live health check proxied through Express (`GET /api/model/health`)
              </p>
            </div>
          </div>
          <button
            onClick={refreshModelHealth}
            disabled={checkingModel}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${checkingModel ? "animate-spin" : ""}`} />
            Test Connection
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-3">
            {modelHealth?.connected ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
            ) : modelHealth?.mode === "mock-dev" ? (
              <FlaskConical className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
            ) : (
              <XCircle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            )}
            <div>
              <p className="text-xs text-slate-500">Connection Status</p>
              <p className="font-bold text-[#0B192C] mt-0.5">
                {modelHealth?.connected
                  ? "Connected (Live ML Model)"
                  : modelHealth?.mode === "mock-dev"
                  ? "Offline — Dev Mock Fallback Enabled"
                  : "Disconnected"}
              </p>
              {modelHealth?.message && (
                <p className="text-xs text-slate-600 mt-1">{modelHealth.message}</p>
              )}
            </div>
          </div>

          <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 flex items-start gap-3">
            <Server className="h-5 w-5 text-slate-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs text-slate-500">Configured FastAPI URL</p>
              <p className="font-mono text-xs font-semibold text-[#0B192C] mt-1">
                {modelHealth?.url || "Configured via backend/.env (ML_SERVICE_URL)"}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Set <code className="font-mono">MOCK_ML_FALLBACK=false</code> in{" "}
                <code className="font-mono">backend/.env</code> after Member 1
                integration.
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Security Checklist */}
      <div className="card-surface p-6">
        <div className="flex items-center gap-3 mb-4">
          <div className="h-10 w-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <Shield className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#0B192C]">
              Security &amp; Quality Controls
            </h3>
            <p className="text-xs text-slate-500">
              Active protections implemented in the Member 2 full-stack layer
            </p>
          </div>
        </div>
        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-slate-700">
          {[
            "Passwords hashed with bcrypt (12 salt rounds)",
            "Protected routes require signed JWT tokens",
            "Strict CSV column, type, row (5,000), and size (5 MB) limits",
            "Helmet security headers, CORS allowlist & rate limiting",
            "No sensitive cardholder numbers collected or stored",
            "Model artifacts isolated inside Python FastAPI service",
          ].map((item) => (
            <li
              key={item}
              className="flex items-start gap-2 rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 text-xs font-medium"
            >
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0 mt-0.5" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
