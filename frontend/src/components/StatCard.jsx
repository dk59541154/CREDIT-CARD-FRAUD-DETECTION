import React from "react";

export default function StatCard({
  title,
  value,
  subtitle,
  icon: Icon,
  accent = "blue",
}) {
  const accentStyles = {
    blue: "bg-blue-50 text-blue-700 border-blue-100",
    navy: "bg-slate-100 text-[#0B192C] border-slate-200",
    green: "bg-emerald-50 text-emerald-700 border-emerald-100",
    red: "bg-rose-50 text-rose-700 border-rose-100",
    amber: "bg-amber-50 text-amber-700 border-amber-100",
  };

  return (
    <div className="card-surface p-5 flex items-start justify-between gap-4 hover:shadow-md transition-shadow">
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          {title}
        </p>
        <p className="mt-2 text-2xl font-bold tracking-tight text-[#0B192C] truncate">
          {value}
        </p>
        {subtitle && (
          <p className="mt-1 text-xs text-slate-500 leading-relaxed">{subtitle}</p>
        )}
      </div>
      {Icon && (
        <div
          className={`shrink-0 h-11 w-11 rounded-xl border flex items-center justify-center ${
            accentStyles[accent] || accentStyles.blue
          }`}
        >
          <Icon className="h-5 w-5" />
        </div>
      )}
    </div>
  );
}
