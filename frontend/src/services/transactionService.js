import api from "./api";

export const transactionService = {
  async list(params = {}) {
    const { data } = await api.get("/transactions", { params });
    return data;
  },
  async getById(id) {
    const { data } = await api.get(`/transactions/${id}`);
    return data;
  },
  async remove(id) {
    const { data } = await api.delete(`/transactions/${id}`);
    return data;
  },
};
