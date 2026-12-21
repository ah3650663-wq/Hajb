import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleApiCors } from '../../lib/apiCors';

const freeCache = new Map<string, string>();

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  if ('body' in req && req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function sendJson(res: ServerResponse, status: number, payload: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (handleApiCors(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const text = typeof body.text === 'string' ? body.text.trim() : '';

  if (!text) {
    sendJson(res, 400, { ok: false, error: 'يرجى إدخال نص للترجمة.' });
    return;
  }
  if (text.length > 500) {
    sendJson(res, 400, { ok: false, error: 'النص أطول من الحد المسموح (500 حرف).' });
    return;
  }

  const cacheKey = text.toLowerCase();
  const cached = freeCache.get(cacheKey);
  if (cached) {
    sendJson(res, 200, {
      ok: true,
      translatedArabic: cached,
      source: 'free_cache',
      engine: 'MyMemory Neural MT (Free Cache)',
    });
    return;
  }

  try {
    const apiUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
      text
    )}&langpair=en|ar`;
    const upstream = await fetch(apiUrl, {
      signal: AbortSignal.timeout(4500),
      headers: { Accept: 'application/json' },
    });

    if (!upstream.ok) {
      sendJson(res, 502, {
        ok: false,
        error: 'خدمة الترجمة العصبية المجانية غير متاحة لحظياً.',
      });
      return;
    }

    const data = (await upstream.json()) as {
      responseData?: { translatedText?: string };
    };
    const translatedArabic =
      typeof data?.responseData?.translatedText === 'string'
        ? data.responseData.translatedText.trim()
        : '';

    if (!translatedArabic || /MYMEMORY WARNING/i.test(translatedArabic)) {
      sendJson(res, 429, {
        ok: false,
        error: 'تم بلوغ الحد اليومي المؤقت للترجمة المجانية — تم التحويل للقاموس المحلي.',
      });
      return;
    }

    if (freeCache.size >= 300) {
      const oldestKey = freeCache.keys().next().value;
      if (oldestKey) freeCache.delete(oldestKey);
    }
    freeCache.set(cacheKey, translatedArabic);

    sendJson(res, 200, {
      ok: true,
      translatedArabic,
      source: 'free_neural',
      engine: 'MyMemory Neural MT (Free)',
    });
  } catch {
    sendJson(res, 502, {
      ok: false,
      error: 'تعذر الوصول لمحرك الترجمة العصبية المجاني حالياً.',
    });
  }
}
