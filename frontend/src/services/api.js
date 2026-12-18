import axios from "axios";

const rawBaseUrl = (import.meta.env.VITE_API_BASE_URL || "").trim();
const API_BASE_URL = rawBaseUrl.replace(/\/+$/, "");

const TOKEN_KEY = "sc_auth_token";
const USER_KEY = "sc_auth_user";

export const apiClient = axios.create({
  baseURL: API_BASE_URL || undefined,
  timeout: 20000,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

export function getApiBasePrefix() {
  return API_BASE_URL;
}

export function resolveImageUrl(imageUrl) {
  if (!imageUrl) return "";
  if (imageUrl.startsWith("/api/") && API_BASE_URL) {
    return `${API_BASE_URL}${imageUrl}`;
  }
  return imageUrl;
}

export function getStoredAuth() {
  const token = localStorage.getItem(TOKEN_KEY);
  const rawUser = localStorage.getItem(USER_KEY);
  if (!token || !rawUser) return null;
  try {
    return { token, user: JSON.parse(rawUser) };
  } catch {
    return null;
  }
}

export function storeAuth(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuth() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

// Health & Auth
export async function fetchHealthStatus() {
  const { data } = await apiClient.get("/api/health");
  return data;
}

export async function fetchBootstrapStatus() {
  const { data } = await apiClient.get("/api/auth/bootstrap-status");
  return data;
}

export async function bootstrapManager(payload) {
  const { data } = await apiClient.post("/api/auth/bootstrap-manager", payload);
  return data;
}

export async function loginApi(payload) {
  const { data } = await apiClient.post("/api/auth/login", payload);
  return data;
}

export async function registerApi(payload) {
  const { data } = await apiClient.post("/api/auth/register", payload);
  return data;
}

export async function fetchCurrentUser() {
  const { data } = await apiClient.get("/api/auth/me");
  return data;
}

export async function changeOwnPassword(payload) {
  const { data } = await apiClient.post("/api/auth/change-password", payload);
  return data;
}

export async function forgotPasswordApi(email) {
  const { data } = await apiClient.post("/api/auth/forgot-password", { email });
  return data;
}

export async function resetPasswordApi(payload) {
  const { data } = await apiClient.post("/api/auth/reset-password", payload);
  return data;
}

// User Management (Main Manager)
export async function fetchUsers() {
  const { data } = await apiClient.get("/api/users");
  return data;
}

export async function createUserAccount(payload) {
  const { data } = await apiClient.post("/api/users", payload);
  return data;
}

export async function updateUserAccount(userId, payload) {
  const { data } = await apiClient.patch(`/api/users/${userId}`, payload);
  return data;
}

export async function deleteUserAccount(userId) {
  const { data } = await apiClient.delete(`/api/users/${userId}`);
  return data;
}

export async function issueResetCode(userId) {
  const { data } = await apiClient.post(`/api/users/${userId}/issue-reset-code`);
  return data;
}

// Food Items & Stock
export async function fetchFoodItems(params = {}) {
  const { data } = await apiClient.get("/api/food-items", { params });
  return data;
}

export async function createFoodItem(payload) {
  const { data } = await apiClient.post("/api/food-items", payload);
  return data;
}

export async function updateFoodItem(itemId, payload) {
  const { data } = await apiClient.patch(`/api/food-items/${itemId}`, payload);
  return data;
}

export async function updateFoodStock(itemId, payload) {
  const { data } = await apiClient.patch(`/api/food-items/${itemId}/stock`, payload);
  return data;
}

export async function uploadFoodPhoto(itemId, file) {
  const formData = new FormData();
  formData.append("photo", file);
  const { data } = await apiClient.post(`/api/food-items/${itemId}/photo`, formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function deleteFoodItem(itemId) {
  const { data } = await apiClient.delete(`/api/food-items/${itemId}`);
  return data;
}

// Sales, Reconciliation & Waste Hotspots
export async function fetchSales(params = {}) {
  const { data } = await apiClient.get("/api/sales", { params });
  return data;
}

export async function createManualSale(payload) {
  const { data } = await apiClient.post("/api/sales", payload);
  return data;
}

export async function reconcileSale(saleId, payload) {
  const { data } = await apiClient.patch(`/api/sales/${saleId}/reconcile`, payload);
  return data;
}

export async function importDefaultSales() {
  const { data } = await apiClient.post("/api/sales/import-default");
  return data;
}

export async function importSalesCsvFile(file, enforceZeroVariance = true) {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("enforce_zero_variance", String(enforceZeroVariance));
  const { data } = await apiClient.post("/api/sales/import", formData, {
    headers: { "Content-Type": "multipart/form-data" },
  });
  return data;
}

export async function fetchWasteHotspots() {
  const { data } = await apiClient.get("/api/waste/hotspots");
  return data;
}

// Forecasting & Simulator
export async function trainForecastModels() {
  const { data } = await apiClient.post("/api/forecast/train");
  return data;
}

export async function runForecast(payload = {}) {
  const { data } = await apiClient.post("/api/forecast/run", payload);
  return data;
}

export async function fetchForecasts(date = "") {
  const { data } = await apiClient.get("/api/forecast", {
    params: date ? { date } : {},
  });
  return data;
}

export async function simulatePolicies(payload = {}) {
  const { data } = await apiClient.post("/api/simulator/policies", payload);
  return data;
}

// Context, Weather, Events, Alerts, Decisions, Reports
export async function fetchContextAnalytics() {
  const { data } = await apiClient.get("/api/context");
  return data;
}

export async function saveWeatherRecord(payload) {
  const { data } = await apiClient.post("/api/weather", payload);
  return data;
}

export async function deleteWeatherRecord(weatherId) {
  const { data } = await apiClient.delete(`/api/weather/${weatherId}`);
  return data;
}

export async function createCollegeEvent(payload) {
  const { data } = await apiClient.post("/api/events", payload);
  return data;
}

export async function toggleEventCancellation(eventId, isCancelled) {
  const { data } = await apiClient.patch(`/api/events/${eventId}/cancel`, {
    is_cancelled: isCancelled,
  });
  return data;
}

export async function deleteCollegeEvent(eventId) {
  const { data } = await apiClient.delete(`/api/events/${eventId}`);
  return data;
}

export async function fetchDecisions(date = "") {
  const { data } = await apiClient.get("/api/decisions", {
    params: date ? { date } : {},
  });
  return data;
}

export async function saveDecision(payload) {
  const { data } = await apiClient.post("/api/decisions", payload);
  return data;
}

export async function fetchAlerts(includeResolved = true) {
  const { data } = await apiClient.get("/api/alerts", {
    params: { include_resolved: String(includeResolved) },
  });
  return data;
}

export async function generateAlerts() {
  const { data } = await apiClient.post("/api/alerts/generate");
  return data;
}

export async function resolveAlert(alertId, isResolved = true) {
  const { data } = await apiClient.patch(`/api/alerts/${alertId}/resolve`, {
    is_resolved: isResolved,
  });
  return data;
}

export async function fetchReportSummary() {
  const { data } = await apiClient.get("/api/reports/summary");
  return data;
}
