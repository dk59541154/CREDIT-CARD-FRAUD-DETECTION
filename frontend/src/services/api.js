import axios from "axios";

const baseURL = import.meta.env.VITE_API_BASE_URL || "/api";

const api = axios.create({
  baseURL,
  timeout: 30000,
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem("cfd_token");
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const status = error.response?.status;
    if (status === 401 && !window.location.pathname.startsWith("/login") && !window.location.pathname.startsWith("/register")) {
      localStorage.removeItem("cfd_token");
      localStorage.removeItem("cfd_user");
    }
    return Promise.reject(error);
  }
);

export function getApiErrorMessage(error, fallback = "Something went wrong. Please try again.") {
  if (error?.response?.data?.message) {
    return error.response.data.message;
  }
  if (error?.response?.status === 503) {
    return "Backend server is unreachable at http://localhost:5000. Start the backend and verify MongoDB is running.";
  }
  if (error?.response?.status === 500) {
    return "Backend server error (500). Verify the Node.js backend is running on port 5000 and connected to MongoDB.";
  }
  if (error?.code === "ERR_NETWORK" || !error?.response) {
    return "Network error: unable to reach the backend API at http://localhost:5000.";
  }
  return error?.message || fallback;
}

export default api;
