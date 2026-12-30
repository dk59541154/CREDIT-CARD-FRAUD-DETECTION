import api from "./api";

export const predictionService = {
  async predictSingle(features) {
    const { data } = await api.post("/predictions/single", features);
    return data;
  },
  async predictBulk(file) {
    const formData = new FormData();
    formData.append("file", file);
    const { data } = await api.post("/predictions/bulk", formData, {
      headers: { "Content-Type": "multipart/form-data" },
    });
    return data;
  },
};
