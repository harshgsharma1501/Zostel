import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env?.VITE_API_BASE_URL || '/api',
  withCredentials: true,
});

let memoryCsrfToken = null;
let memoryAuthToken = null;

export function setCsrfToken(token) {
  memoryCsrfToken = token || null;
}

export function setAuthToken(token) {
  memoryAuthToken = token || null;
}

function getCookie(name) {
  const match = document.cookie.match(new RegExp('(?:^|; )' + name + '=([^;]*)'));
  return match ? decodeURIComponent(match[1]) : null;
}

api.interceptors.request.use(config => {
  if (memoryAuthToken && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${memoryAuthToken}`;
  }
  const method = (config.method || 'get').toLowerCase();
  if (['post', 'put', 'patch', 'delete'].includes(method)) {
    const csrf = memoryCsrfToken || getCookie('zostel_csrf');
    if (csrf) {
      config.headers['X-CSRF-Token'] = csrf;
    }
  }
  return config;
});

api.interceptors.response.use(
  res => res,
  err => {
    const isAuthCheck = err.config?.url?.includes('/auth/me');
    if (err.response?.status === 401 && !isAuthCheck) {
      setAuthToken(null);
      setCsrfToken(null);
      window.location.href = '/login';
    }
    return Promise.reject(err);
  }
);

export default api;
