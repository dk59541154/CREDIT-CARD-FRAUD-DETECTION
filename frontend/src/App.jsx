import React from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import ProtectedRoute from "./components/ProtectedRoute";
import AppLayout from "./layouts/AppLayout";

import LoginPage from "./pages/LoginPage";
import RegisterPage from "./pages/RegisterPage";
import DashboardPage from "./pages/DashboardPage";
import FraudDetectionPage from "./pages/FraudDetectionPage";
import BulkDetectionPage from "./pages/BulkDetectionPage";
import TransactionHistoryPage from "./pages/TransactionHistoryPage";
import ModelOverviewPage from "./pages/ModelOverviewPage";
import ModelPerformancePage from "./pages/ModelPerformancePage";
import FeatureImportancePage from "./pages/FeatureImportancePage";
import SettingsPage from "./pages/SettingsPage";

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/register" element={<RegisterPage />} />

      <Route
        path="/"
        element={
          <ProtectedRoute>
            <AppLayout />
          </ProtectedRoute>
        }
      >
        <Route index element={<DashboardPage />} />
        <Route path="detect" element={<FraudDetectionPage />} />
        <Route path="bulk-detection" element={<BulkDetectionPage />} />
        <Route path="history" element={<TransactionHistoryPage />} />
        <Route path="model/overview" element={<ModelOverviewPage />} />
        <Route path="model/performance" element={<ModelPerformancePage />} />
        <Route path="model/feature-importance" element={<FeatureImportancePage />} />
        <Route path="settings" element={<SettingsPage />} />
      </Route>

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
