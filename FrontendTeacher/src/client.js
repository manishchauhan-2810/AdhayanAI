import axios from "axios";

export const API = (import.meta.env.VITE_API_URL || "http://localhost:5000/api").replace(/\/+$/, "");
export const socketOrigin = new URL(API, window.location.origin).origin;

export function currentUser() {
  try {
    return localStorage.getItem("token") ? JSON.parse(localStorage.getItem("user")) : null;
  } catch { return null; }
}

export function apiClient(baseURL = API) {
  const client = axios.create({ baseURL });
  client.interceptors.request.use(config => {
    const token = localStorage.getItem("token");
    if (token && new URL(client.getUri(config), window.location.origin).origin === socketOrigin) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  });
  client.interceptors.response.use(res => res, error => {
    if (error.response?.status === 401 && error.config.headers.Authorization === `Bearer ${localStorage.getItem("token")}`) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.replace("/login");
    }
    return Promise.reject(error);
  });
  return client;
}

export default apiClient();
