import axios from 'axios';

export const API_BASE_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:8080/api';
export const WS_URL = API_BASE_URL.replace(/^http/, 'ws').replace(/\/api\/?$/, '/ws');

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
