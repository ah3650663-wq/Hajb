import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ProfanityMode = 'replacement' | 'censored' | 'raw';
type ProfanityCategory =
  | 'sexual_explicit'
  | 'insults_profanity'
  | 'drugs_contraband'
  | 'anger_threats';

interface TranslateRequestBody {
  text?: string;
  mode?: ProfanityMode;
  customReplacements?: string[];
  customBlockedWords?: string[];
}

const VALID_MODES = new Set<ProfanityMode>(['replacement', 'censored', 'raw']);
const VALID_CATEGORIES = new Set<ProfanityCategory>([
  'sexual_explicit',
  'insults_profanity',
  'drugs_contraband',
  'anger_threats',
]);

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildSystemInstruction(
  mode: ProfanityMode,
  customReplacements: string[],
  customBlockedWords: string[]
): string {
  const modeGuidance =
    mode === 'replacement'
      ? `MODE: "replacement" (البديل - الكلمات البديلة).
Translate the full meaning into natural, 100% pure Sudanese street dialect.
Replace ANY sexual/explicit terms, swearing, insults, drugs/alcohol/contraband references, or aggressive threats with funny, clean everyday Sudanese expressions (e.g., broken cars, disconnected AC, weak Wi-Fi, teenager drama, bad tires).${
          customReplacements.length > 0
            ? ` Prefer incorporating these user-supplied Sudanese replacements where natural: ${customReplacements.slice(0, 12).join(' | ')}.`
            : ''
        }`
      : mode === 'censored'
      ? `MODE: "censored" (المشفّر).
Translate the full meaning into natural, 100% pure Sudanese street dialect, but mask EVERY sexual term, curse word, insult, drug/contraband reference, or threat strictly with "****".`
      : `MODE: "raw" (العادي بدون تنقيح).
Translate the full sentence directly into 100% pure Sudanese street dialect faithfully without replacing or censoring words. Set replacedCount to 0 and detectedCategories to [].`;

  const blockedHint =
    mode !== 'raw' && customBlockedWords.length > 0
      ? `\nAlso treat these custom words as blocked profanity/insults: ${customBlockedWords.slice(0, 20).join(', ')}.`
      : '';

  return `You are a live dialogue translator for video games (like GTA 6) into 100% PURE Sudanese dialect (اللهجة السودانية الخالصة).

CRITICAL RULES:
1. Output ONLY 100% pure Sudanese dialect in translatedArabic. Strictly NO Modern Standard Arabic (فصحى), NO Egyptian, NO Gulf, NO Levantine words. Use natural Sudanese phrasing (like هسي، طوالي، ساي، زول، عربية، لوري، فكك، أجدع، الشغلة، داك).
2. ZERO food or drink references in replacements or phrasing (never mention any food, fruit, bread, or drinks).
3. ZERO swearing by other than Allah (لا حلف بغير الله) and ZERO religious references or offense.
4. Keep the translation concise (1-2 punchy subtitle lines max) suitable for an on-screen TV subtitle bar.
${modeGuidance}${blockedHint}`;
}

async function callGeminiWithRetry(
  ai: GoogleGenAI,
  text: string,
  systemInstruction: string
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: `Translate this game dialogue line into 100% pure Sudanese dialect:\n"${text}"`,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              translatedArabic: {
                type: 'string',
                description: 'Concise 100% pure Sudanese subtitle translation.',
              },
              replacedCount: {
                type: 'integer',
                description: 'Count of replaced or censored expressions (0 for raw mode).',
              },
              detectedCategories: {
                type: 'array',
                items: {
                  type: 'string',
                  enum: [
                    'sexual_explicit',
                    'insults_profanity',
                    'drugs_contraband',
                    'anger_threats',
                  ],
                },
                description: 'Detected profanity or sensitive categories.',
              },
            },
            required: ['translatedArabic', 'replacedCount', 'detectedCategories'],
          },
        },
      });
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const transient = /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE/i.test(msg);
      if (!transient || attempt === 2) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      model: 'gemini-4-hydrogen',
    });
  });

  app.post('/api/translate', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as TranslateRequestBody;
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const mode: ProfanityMode =
      body.mode && VALID_MODES.has(body.mode) ? body.mode : 'replacement';

    if (!text) {
      res.status(400).json({ error: 'يرجى إدخال نص الحوار للترجمة.' });
      return;
    }

    if (text.length > 1000) {
      res.status(400).json({ error: 'النص طويل جداً؛ الحد الأقصى 1000 حرف للسطر الواحد.' });
      return;
    }

    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error:
          'ميزة الترجمة عبر Gemini تحتاج تفعيل مفتاح Gemini في Settings > Secrets على المنصة، أو استخدم الفلتر السوداني المحلي.',
      });
      return;
    }

    try {
      const customReplacements = Array.isArray(body.customReplacements)
        ? body.customReplacements.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
        : [];
      const customBlockedWords = Array.isArray(body.customBlockedWords)
        ? body.customBlockedWords.filter((w): w is string => typeof w === 'string' && w.trim().length > 0)
        : [];

      const systemInstruction = buildSystemInstruction(
        mode,
        customReplacements,
        customBlockedWords
      );
      const interaction = await callGeminiWithRetry(ai, text, systemInstruction);
      const rawJson = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawJson) as {
        translatedArabic?: string;
        replacedCount?: number;
        detectedCategories?: string[];
      };

      const translatedArabic =
        typeof parsed.translatedArabic === 'string' && parsed.translatedArabic.trim()
          ? parsed.translatedArabic.trim()
          : '';

      if (!translatedArabic) {
        res.status(502).json({ error: 'لم يُرجع Gemini ترجمة صالحة لهذه الجملة.' });
        return;
      }

      const detectedCategories =
        mode === 'raw' || !Array.isArray(parsed.detectedCategories)
          ? []
          : parsed.detectedCategories.filter((c): c is ProfanityCategory =>
              VALID_CATEGORIES.has(c as ProfanityCategory)
            );

      const replacedCount =
        mode === 'raw'
          ? 0
          : typeof parsed.replacedCount === 'number' && parsed.replacedCount >= 0
          ? Math.round(parsed.replacedCount)
          : detectedCategories.length;

      res.json({
        translatedArabic,
        replacedCount,
        detectedCategories,
        model: 'gemini-4-hydrogen',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
        res.status(403).json({
          error:
            'تعذر التحقق من صلاحية مفتاح Gemini. تأكد من المفتاح في Settings > Secrets.',
        });
        return;
      }
      if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
        res.status(429).json({
          error: 'تم تجاوز حد الطلبات اللحظي المجاني، جرّب مجدداً بعد ثوانٍ.',
        });
        return;
      }
      res.status(502).json({
        error: 'تعذر الاتصال بخدمة الترجمة عبر Gemini حالياً.',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Hajb server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Hajb server:', err);
  process.exit(1);
});
