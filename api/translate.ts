import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleApiCors } from '../lib/apiCors';

type DialectId = 'msa' | 'sudanese' | 'egyptian' | 'qatari' | 'saudi';
type ProfanityMode = 'replacement' | 'censored' | 'raw';

const VALID_DIALECTS = new Set<DialectId>(['msa', 'sudanese', 'egyptian', 'qatari', 'saudi']);
const VALID_MODES = new Set<ProfanityMode>(['replacement', 'censored', 'raw']);
const VALID_CATEGORIES = new Set([
  'sexual_explicit',
  'insults_profanity',
  'drugs_contraband',
  'anger_threats',
]);

const DIALECT_RULES: Record<DialectId, string> = {
  sudanese:
    'Output ONLY 100% pure Sudanese street dialect (هسي، طوالي، ساي، زول، عربية، لوري، فكك، الشغلة، داك). Strictly NO Modern Standard Arabic, NO Egyptian, NO Gulf, NO Levantine words. ZERO food/drink words. ZERO swearing by other than Allah.',
  msa: 'Output clear, concise Modern Standard Arabic suitable for live game subtitles.',
  egyptian: 'Output natural Egyptian street dialect suitable for live game subtitles.',
  qatari: 'Output natural Qatari Gulf dialect suitable for live game subtitles.',
  saudi: 'Output natural Saudi dialect suitable for live game subtitles.',
};

function buildPrompt(mode: ProfanityMode, dialect: DialectId): string {
  const filterRule =
    mode === 'raw'
      ? 'Keep the translation faithful with no censorship.'
      : mode === 'censored'
      ? 'Mask strong profanity with *** while preserving natural flow.'
      : 'Replace profanity with funny, clean, family-friendly game banter.';
  return [
    'You are a real-time Arabic video game subtitle translator for PlayStation and Xbox.',
    DIALECT_RULES[dialect],
    filterRule,
    'Return ONLY strict JSON with keys: {"translatedArabic": string, "replacedCount": number, "detectedCategories": string[]}.',
    'Allowed detectedCategories values: sexual_explicit, insults_profanity, drugs_contraband, anger_threats.',
  ].join('\n');
}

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
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

function parseAiJson(raw: string) {
  const cleaned = raw
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/\s*```$/, '');
  const parsed = JSON.parse(cleaned) as {
    translatedArabic?: string;
    replacedCount?: number;
    detectedCategories?: string[];
  };
  const translatedArabic =
    typeof parsed.translatedArabic === 'string' && parsed.translatedArabic.trim()
      ? parsed.translatedArabic.trim()
      : '';
  if (!translatedArabic) throw new Error('EMPTY_TRANSLATION');
  const detectedCategories = Array.isArray(parsed.detectedCategories)
    ? parsed.detectedCategories.filter((c) => VALID_CATEGORIES.has(c))
    : [];
  const replacedCount =
    typeof parsed.replacedCount === 'number' && parsed.replacedCount >= 0
      ? Math.round(parsed.replacedCount)
      : detectedCategories.length;
  return { translatedArabic, replacedCount, detectedCategories };
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (handleApiCors(req, res)) return;
  if (req.method !== 'POST') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  const dialect: DialectId =
    typeof body.dialect === 'string' && VALID_DIALECTS.has(body.dialect as DialectId)
      ? (body.dialect as DialectId)
      : 'sudanese';
  const mode: ProfanityMode =
    typeof body.mode === 'string' && VALID_MODES.has(body.mode as ProfanityMode)
      ? (body.mode as ProfanityMode)
      : 'replacement';

  if (!text) {
    sendJson(res, 400, { error: 'يرجى إدخال نص الحوار للترجمة.' });
    return;
  }
  if (text.length > 500) {
    sendJson(res, 400, { error: 'النص طويل جداً؛ الحد الأقصى 500 حرف للسطر الواحد.' });
    return;
  }

  const groqKey = process.env.GROQ_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  if (!groqKey && !geminiKey) {
    sendJson(res, 503, {
      error: 'أضف GROQ_API_KEY و GEMINI_API_KEY في متغيرات بيئة Vercel.',
    });
    return;
  }

  const systemPrompt = buildPrompt(mode, dialect);
  let groqFailedStatus = 0;

  // 1) Primary: Groq
  if (groqKey) {
    try {
      const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        signal: AbortSignal.timeout(7000),
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${groqKey}`,
        },
        body: JSON.stringify({
          model: 'llama-3.3-70b-versatile',
          temperature: 0.2,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: text },
          ],
        }),
      });

      if (!upstream.ok) {
        groqFailedStatus = upstream.status;
      } else {
        const data = (await upstream.json()) as {
          model?: string;
          choices?: { message?: { content?: string } }[];
        };
        const content = data?.choices?.[0]?.message?.content || '';
        const parsed = parseAiJson(content);
        sendJson(res, 200, {
          translatedArabic: parsed.translatedArabic,
          replacedCount: mode === 'raw' ? 0 : parsed.replacedCount,
          detectedCategories: mode === 'raw' ? [] : parsed.detectedCategories,
          dialect,
          provider: 'groq',
          fallbackUsed: false,
          model: data.model || 'llama-3.3-70b-versatile',
        });
        return;
      }
    } catch {
      groqFailedStatus = 502;
    }
  }

  // 2) Fallback: Gemini
  if (!geminiKey) {
    sendJson(res, groqFailedStatus === 429 ? 429 : 502, {
      error:
        groqFailedStatus === 429
          ? 'تم تجاوز حد طلبات Groq مؤقتاً؛ أضف GEMINI_API_KEY كبديل احتياطي.'
          : 'تعذر الاتصال بخدمة Groq حالياً.',
    });
    return;
  }

  try {
    const geminiUrl =
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
    const upstream = await fetch(geminiUrl, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': geminiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemPrompt }] },
        contents: [{ role: 'user', parts: [{ text }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!upstream.ok) {
      sendJson(res, upstream.status === 429 ? 429 : 502, {
        error:
          upstream.status === 429
            ? 'تم تجاوز حد الطلبات في المزوّد الأساسي والاحتياطي.'
            : 'تعذر الاتصال بمحرك Gemini الاحتياطي حالياً.',
      });
      return;
    }

    const data = (await upstream.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
    const parsed = parseAiJson(rawText);
    sendJson(res, 200, {
      translatedArabic: parsed.translatedArabic,
      replacedCount: mode === 'raw' ? 0 : parsed.replacedCount,
      detectedCategories: mode === 'raw' ? [] : parsed.detectedCategories,
      dialect,
      provider: 'gemini',
      fallbackUsed: Boolean(groqKey),
      model: 'gemini-2.5-flash',
    });
  } catch {
    sendJson(res, 502, { error: 'تعذر إتمام الترجمة عبر الخادم حالياً.' });
  }
}
