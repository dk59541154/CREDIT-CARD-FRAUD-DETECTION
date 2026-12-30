import React, { useState } from "react";
import { NavLink, Outlet, useNavigate, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  ShieldCheck,
  FileSpreadsheet,
  History,
  Cpu,
  BarChart3,
  Layers,
  Settings,
  LogOut,
  Menu,
  X,
  CreditCard,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useModelStatus } from "../hooks/useModelStatus";

const NAV_ITEMS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/detect", label: "Fraud Detection", icon: ShieldCheck },
  { to: "/bulk-detection", label: "Bulk Detection", icon: FileSpreadsheet },
  { to: "/history", label: "Transaction History", icon: History },
  { to: "/model/overview", label: "Model Overview", icon: Cpu },
  { to: "/model/performance", label: "Model Performance", icon: BarChart3 },
  { to: "/model/feature-importance", label: "Feature Importance", icon: Layers },
  { to: "/settings", label: "Settings", icon: Settings },
];

const PAGE_TITLES = {
  "/": "Dashboard Overview",
  "/detect": "Single Transaction Fraud Detection",
  "/bulk-detection": "Bulk CSV Fraud Detection",
  "/history": "Transaction History",
  "/model/overview": "Model Overview",
  "/model/performance": "Model Performance",
  "/model/feature-importance": "Feature Importance",
  "/settings": "System Settings",
};

export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(true);
  const { user, logout } = useAuth();
  const { health, checking, refresh } = useModelStatus();
  const navigate = useNavigate();
  const location = useLocation();

  const currentTitle = PAGE_TITLES[location.pathname] || "Credit Card Fraud Detection";

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const renderStatusPill = () => {
    if (checking) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-600 border border-slate-200">
          <span className="h-2 w-2 rounded-full bg-slate-400 animate-pulse" />
          Checking ML API...
        </span>
      );
    }

    if (health?.connected) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          ML Service Online
        </span>
      );
    }

    if (health?.mode === "mock-dev") {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
          <span className="h-2 w-2 rounded-full bg-amber-500" />
          Dev Mock Mode
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200">
        <span className="h-2 w-2 rounded-full bg-rose-500" />
        ML Offline
      </span>
    );
  };

  const sidebarContent = (collapsed = false) => (
    <div className="flex flex-col h-full bg-[#0B192C] text-slate-200">
      <div className={`px-3 py-5 border-b border-white/10 flex items-center ${collapsed ? "justify-center" : "justify-between"}`}>
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-blue-500 to-blue-700 flex items-center justify-center shadow-lg shadow-blue-900/40">
            <CreditCard className="h-5 w-5 text-white" />
          </div>
          {!collapsed && <div>
            <h1 className="text-base font-bold text-white tracking-tight leading-none">
              ShieldPay AI
            </h1>
            <p className="text-[11px] text-blue-300 font-medium mt-1">
              Fraud Detection Suite
            </p>
          </div>}
        </div>
        {!collapsed && <button
          onClick={() => setSidebarOpen(false)}
          className="lg:hidden p-1.5 rounded-lg hover:bg-white/10 text-slate-300"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>}
      </div>

      <nav className={`flex-1 ${collapsed ? "px-2" : "px-3"} py-4 space-y-1 overflow-y-auto`}>
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={() => setSidebarOpen(false)}
            title={collapsed ? label : undefined}
            aria-label={collapsed ? label : undefined}
            className={({ isActive }) =>
              `flex items-center ${collapsed ? "justify-center px-0" : "gap-3 px-3.5"} py-2.5 rounded-xl text-sm font-medium transition-all ${
                isActive
                  ? "bg-[#1D4ED8] text-white shadow-sm shadow-blue-950/50"
                  : "text-slate-300 hover:bg-white/8 hover:text-white"
              }`
            }
          >
            <Icon className="h-4.5 w-4.5 shrink-0" />
            {!collapsed && <span>{label}</span>}
          </NavLink>
        ))}
      </nav>

      {!collapsed && <div className="p-3 border-t border-white/10">
        <div className="rounded-xl bg-white/5 px-3.5 py-3 mb-2">
          <p className="text-xs font-semibold text-white truncate">
            {user?.name || "Analyst"}
          </p>
          <p className="text-[11px] text-slate-400 truncate mt-0.5">
            {user?.email || ""}
          </p>
        </div>
        <button
          onClick={handleLogout}
          className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium text-rose-300 hover:bg-rose-500/15 hover:text-rose-200 transition-colors"
        >
          <LogOut className="h-4.5 w-4.5" />
          <span>Logout</span>
        </button>
      </div>}
    </div>
  );

  return (
    <div className="min-h-screen flex bg-[#F4F6FA]">
      {/* Desktop Sidebar */}
      <aside className={`hidden lg:block shrink-0 sticky top-0 h-screen transition-[width] duration-200 ease-in-out ${sidebarCollapsed ? "w-16" : "w-64"}`}>
        {sidebarContent(sidebarCollapsed)}
        <button
          onClick={() => setSidebarCollapsed((collapsed) => !collapsed)}
          className="absolute top-[5.4rem] -right-3 z-20 h-6 w-6 rounded-full border border-slate-200 bg-white text-slate-600 shadow-sm flex items-center justify-center hover:text-blue-700"
          aria-label={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={sidebarCollapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {sidebarCollapsed ? <ChevronRight className="h-3.5 w-3.5" /> : <ChevronLeft className="h-3.5 w-3.5" />}
        </button>
      </aside>

      {/* Mobile Drawer */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setSidebarOpen(false)}
          />
          <aside className="relative w-72 max-w-[85vw] h-full shadow-2xl">
            {sidebarContent(false)}
          </aside>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200 px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-2 -ml-2 rounded-lg text-slate-600 hover:bg-slate-100"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h2 className="text-base sm:text-lg font-bold text-[#0B192C] truncate">
              {currentTitle}
            </h2>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {renderStatusPill()}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          <Outlet context={{ modelHealth: health, checkingModel: checking, refreshModelHealth: refresh }} />
        </main>
      </div>
    </div>
  );
}
