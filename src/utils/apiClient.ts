import { getNativeBridge } from './nativeBridge';

export function getApiBaseUrl(): string {
  const nativeBase = getNativeBridge()?.getApiBaseUrl().trim();
  const configuredBase = nativeBase || import.meta.env.VITE_API_BASE_URL?.trim() || '';
  return configuredBase.replace(/\/+$/, '');
}

export function apiUrl(path: string): string {
  const baseUrl = getApiBaseUrl();
  if (getNativeBridge() && !baseUrl) {
    throw new Error('رابط خادم الترجمة غير مضبوط في بناء Android (API_BASE_URL).');
  }
  if (!baseUrl) return path;
  const parsedBase = new URL(baseUrl);
  if (
    (getNativeBridge() && parsedBase.protocol !== 'https:') ||
    parsedBase.pathname !== '/' ||
    parsedBase.search ||
    parsedBase.hash
  ) {
    throw new Error('يجب أن يكون API_BASE_URL أصل HTTPS فقط، دون مسار أو معاملات.');
  }
  return new URL(path.replace(/^\/+/, ''), `${baseUrl}/`).toString();
}

export function apiFetch(path: string, init?: RequestInit): Promise<Response> {
  try {
    return fetch(apiUrl(path), init);
  } catch (error) {
    return Promise.reject(error);
  }
}
