import axios, { AxiosInstance, AxiosError } from 'axios';
import { getClientTimeContext } from './utils';
import { getComputerIdCached } from './computer-id-cache';
import { logger } from '@/lib/logger';
import {
  isRefreshTokenRevoked,
  sanitizeAxiosErrorData,
} from './user-facing-error';

/** Build: defina VITE_API_URL (ex.: https://api-montshop-icde3.ondigitalocean.app). Sem env, usa API de produção. */
const API_BASE_URL = (() => {
  const fromEnv = (import.meta.env.VITE_API_URL as string | undefined)?.trim().replace(/\/+$/, '');
  if (fromEnv) return fromEnv;
  return 'https://api-montshop-icde3.ondigitalocean.app';
})();

// Armazenamento do access token: em Electron usa safeStorage no main; senão memória (e migração de localStorage)
let accessToken: string | null = null;

async function getSecureToken(): Promise<string | null> {
  if (typeof window !== 'undefined' && window.electronAPI?.auth?.getToken) {
    return await window.electronAPI.auth.getToken();
  }
  return null;
}

async function setSecureToken(token: string | null): Promise<void> {
  if (typeof window !== 'undefined' && window.electronAPI?.auth?.setToken) {
    await window.electronAPI.auth.setToken(token);
  }
}

export function setAccessToken(token: string | null) {
  accessToken = token;
  if (typeof window !== 'undefined') {
    if (window.electronAPI?.auth?.setToken) {
      setSecureToken(token);
    } else if (token) {
      localStorage.setItem('access_token', token);
    } else {
      localStorage.removeItem('access_token');
    }
  }
}

export async function getAccessTokenAsync(): Promise<string | null> {
  if (accessToken) return accessToken;
  if (typeof window !== 'undefined' && window.electronAPI?.auth?.getToken) {
    const stored = await getSecureToken();
    if (stored) {
      accessToken = stored;
      return stored;
    }
    const fromLegacy = localStorage.getItem('access_token');
    if (fromLegacy) {
      await setSecureToken(fromLegacy);
      localStorage.removeItem('access_token');
      accessToken = fromLegacy;
      return fromLegacy;
    }
  }
  if (typeof window !== 'undefined') {
    const fromStorage = localStorage.getItem('access_token');
    if (fromStorage) {
      accessToken = fromStorage;
      return fromStorage;
    }
  }
  return null;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function clearAccessToken() {
  accessToken = null;
  if (typeof window !== 'undefined') {
    if (window.electronAPI?.auth?.setToken) {
      setSecureToken(null);
    }
    localStorage.removeItem('access_token');
  }
}

// Axios instance
const instance: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor
instance.interceptors.request.use(
  async (config) => {
    // O Chromium do Electron guarda GET na memória da sessão. Sem isso, histórico
    // e fechamento de caixa repetem a lista vazia até o app ser fechado.
    if ((config.method || 'get').toLowerCase() === 'get') {
      config.headers = config.headers ?? {};
      const headers = config.headers as Record<string, string>;
      headers['Cache-Control'] = 'no-cache';
      headers['Pragma'] = 'no-cache';
    }

    const token = getAccessToken();
    if (token) {
      config.headers = config.headers ?? {};
      (config.headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
    }

    // Adicionar ID do computador
    try {
      const computerId = await getComputerIdCached();
      config.headers = config.headers ?? {};
      (config.headers as Record<string, string>)['x-computer-id'] = computerId;
    } catch (error) {
      logger.error('Erro ao obter computerId:', error);
    }

    if (typeof window !== 'undefined') {
      const { iso, timeZone, locale, utcOffsetMinutes } = getClientTimeContext();
      config.headers = config.headers ?? {};
      (config.headers as Record<string, string>)['x-client-datetime'] = iso;
      if (timeZone) {
        (config.headers as Record<string, string>)['x-client-timezone'] = timeZone;
      }
      if (typeof utcOffsetMinutes === 'number') {
        (config.headers as Record<string, string>)['x-client-utc-offset'] = String(utcOffsetMinutes);
      }
      if (locale) {
        (config.headers as Record<string, string>)['x-client-locale'] = locale;
      }
    }

    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor para refresh token
let isRefreshing = false;
let refreshQueue: Array<(token: string | null) => void> = [];

async function requestRefresh(): Promise<{ access_token: string; user: any }> {
  const refreshClient = axios.create({
    baseURL: API_BASE_URL,
    withCredentials: true,
  });
  const response = await refreshClient.post('/auth/refresh');
  return response.data;
}

function processRefreshQueue(newToken: string | null) {
  refreshQueue.forEach((cb) => {
    try {
      cb(newToken);
    } catch {}
  });
  refreshQueue = [];
}

function notifyAutoLogout(reason: 'login-em-outro-dispositivo' | 'sessao-invalida') {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('auth:auto-logout', { detail: { reason } }));
  }
}

function forceLogoutAfterAuthFailure(data: unknown) {
  clearAccessToken();
  const revoked = isRefreshTokenRevoked(data);
  notifyAutoLogout(revoked ? 'login-em-outro-dispositivo' : 'sessao-invalida');
}

instance.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as any;

    const status = error.response?.status;
    const originalUrl = originalRequest?.url || '';

    if (status === 401 && originalRequest && !/\/auth\/(login|refresh)/.test(originalUrl)) {
      if (originalRequest._retry) {
        forceLogoutAfterAuthFailure(error.response?.data);
        sanitizeAxiosErrorData(error.response?.data);
        return Promise.reject(error);
      }
      originalRequest._retry = true;

      if (isRefreshing) {
        return new Promise((resolve, reject) => {
          refreshQueue.push((newToken) => {
            if (!newToken) {
              sanitizeAxiosErrorData(error.response?.data);
              reject(error);
              return;
            }
            originalRequest.headers = originalRequest.headers ?? {};
            (originalRequest.headers as Record<string, string>)['Authorization'] = `Bearer ${newToken}`;
            resolve(instance(originalRequest));
          });
        });
      }

      isRefreshing = true;
      try {
        const data = await requestRefresh();
        const newToken = data.access_token;
        setAccessToken(newToken);

        processRefreshQueue(newToken);
        originalRequest.headers = originalRequest.headers ?? {};
        (originalRequest.headers as Record<string, string>)['Authorization'] = `Bearer ${newToken}`;
        return instance(originalRequest);
      } catch (refreshErr: any) {
        // O access token já falhou; se o refresh também falhar, a sessão não pode continuar.
        forceLogoutAfterAuthFailure(refreshErr?.response?.data);
        processRefreshQueue(null);
        sanitizeAxiosErrorData(refreshErr?.response?.data);
        return Promise.reject(refreshErr);
      } finally {
        isRefreshing = false;
      }
    }

    sanitizeAxiosErrorData(error.response?.data);
    return Promise.reject(error);
  }
);

export const api = instance;

// API methods - authLogin movido para depois das interfaces

export async function authLogout(): Promise<void> {
  try {
    await instance.post('/auth/logout');
  } finally {
    clearAccessToken();
  }
}

export async function authRefresh(): Promise<{ access_token: string; user: any }> {
  const data = await requestRefresh();
  return data;
}

export interface DeviceInfo {
  deviceId?: string;
  deviceName?: string;
}

export interface ActiveSession {
  id: string;
  deviceId?: string;
  ipAddress?: string;
  userAgent?: string;
  deviceName: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export async function authLogin(
  login: string, 
  password: string, 
  deviceInfo?: DeviceInfo
): Promise<{ access_token: string; user: any }> {
  const res = await instance.post('/auth/login', { 
    login, 
    password,
    deviceId: deviceInfo?.deviceId,
    deviceName: deviceInfo?.deviceName,
  });
  return res.data;
}

/**
 * GET /auth/sessions
 * Listar sessões ativas do usuário
 */
export async function getActiveSessions(): Promise<ActiveSession[]> {
  const res = await instance.get('/auth/sessions');
  return res.data;
}

/**
 * POST /auth/sessions/:sessionId/revoke
 * Invalidar uma sessão específica
 */
export async function revokeSession(sessionId: string): Promise<{ message: string }> {
  const res = await instance.post(`/auth/sessions/${sessionId}/revoke`);
  return res.data;
}

/**
 * POST /auth/sessions/revoke-others
 * Invalidar todas as outras sessões (exceto a atual)
 */
export async function revokeOtherSessions(): Promise<{ message: string; revokedCount: number }> {
  const res = await instance.post('/auth/sessions/revoke-others');
  return res.data;
}
