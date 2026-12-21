import type { IncomingMessage, ServerResponse } from 'node:http';

const ANDROID_WEBVIEW_ORIGIN = 'https://appassets.androidplatform.net';

export function handleApiCors(req: IncomingMessage, res: ServerResponse): boolean {
  const origin = req.headers.origin;
  if (origin === ANDROID_WEBVIEW_ORIGIN) {
    res.setHeader('Access-Control-Allow-Origin', ANDROID_WEBVIEW_ORIGIN);
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Max-Age', '600');
    res.setHeader('Vary', 'Origin');
  }

  if (req.method !== 'OPTIONS') return false;
  res.statusCode = origin === ANDROID_WEBVIEW_ORIGIN ? 204 : 403;
  res.end();
  return true;
}
