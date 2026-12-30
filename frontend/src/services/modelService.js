import api from "./api";

export const modelService = {
  async getOverview() {
    const { data } = await api.get("/model/overview");
    return data;
  },
  async getMetrics() {
    const { data } = await api.get("/model/metrics");
    return data;
  },
  async getFeatureImportance() {
    const { data } = await api.get("/model/feature-importance");
    return data;
  },
  async getHealth() {
    const { data } = await api.get("/model/health");
    return data;
  },
};
