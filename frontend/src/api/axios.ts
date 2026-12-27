import axios from 'axios';

const defaultApi = import.meta.env.DEV ? 'http://localhost:8080/api' : '/api';
const apiUrl = new URL(import.meta.env.VITE_API_URL?.trim() || defaultApi, window.location.origin);
if (!['http:', 'https:'].includes(apiUrl.protocol)) throw new Error('URL REST invalide');
export const API_BASE_URL = apiUrl.href.replace(/\/+$/, '');

const socketUrl = new URL(import.meta.env.VITE_WS_URL?.trim() ||
  API_BASE_URL.replace(/\/api$/, '') + '/ws', window.location.origin);
if (socketUrl.protocol === 'https:') socketUrl.protocol = 'wss:';
if (socketUrl.protocol === 'http:') socketUrl.protocol = 'ws:';
if (!['ws:', 'wss:'].includes(socketUrl.protocol)) throw new Error('URL WebSocket invalide');
export const WS_URL = socketUrl.href;

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 8000,
});

export function setAuthToken(token: string | null) {
  if (token) {
    api.defaults.headers.common.Authorization = `Bearer ${token}`;
  } else {
    delete api.defaults.headers.common.Authorization;
  }
}

try {
  const rawAuth = localStorage.getItem('coldguard.auth');
  const storedToken = rawAuth ? (JSON.parse(rawAuth) as { token?: string }).token : null;
  setAuthToken(storedToken && storedToken.split('.').length === 2 ? storedToken : null);
} catch {
  localStorage.removeItem('coldguard.auth');
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401) {
      localStorage.removeItem('coldguard.auth');
      delete api.defaults.headers.common.Authorization;
    }
    return Promise.reject(error);
  },
);

export default api;
