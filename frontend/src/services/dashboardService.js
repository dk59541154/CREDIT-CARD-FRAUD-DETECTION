import api from "./api";

export const dashboardService = {
  async getStats() {
    const { data } = await api.get("/dashboard/stats");
    return data;
  },
  async getRecentTransactions(limit = 8) {
    const { data } = await api.get("/dashboard/recent-transactions", {
      params: { limit },
    });
    return data;
  },
};
