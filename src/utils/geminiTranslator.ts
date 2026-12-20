import { DialectId, ProfanityCategory, ProfanityFilterMode } from '../types';

export interface GeminiTranslationResponse {
  translatedArabic: string;
  replacedCount: number;
  detectedCategories: ProfanityCategory[];
  model: string;
}

export interface FreeTranslationResponse {
  translatedArabic: string;
  source: 'free_neural' | 'free_cache';
  engine: string;
}

export async function translateWithFreeNeural(
  text: string
): Promise<FreeTranslationResponse> {
  const response = await fetch('/api/translate/free', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<
    FreeTranslationResponse & { error?: string }
  >;

  if (!response.ok || !payload.translatedArabic) {
    throw new Error(payload.error || 'تعذر الوصول للترجمة العصبية المجانية.');
  }

  return {
    translatedArabic: payload.translatedArabic,
    source: payload.source === 'free_cache' ? 'free_cache' : 'free_neural',
    engine: payload.engine || 'MyMemory Neural MT (Free)',
  };
}

export async function translateWithGemini(params: {
  text: string;
  mode: ProfanityFilterMode;
  dialect?: DialectId;
  customReplacements: string[];
  customBlockedWords: string[];
}): Promise<GeminiTranslationResponse> {
  const response = await fetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<
    GeminiTranslationResponse & { error?: string }
  >;

  if (!response.ok || !payload.translatedArabic) {
    throw new Error(
      payload.error || 'تعذر الحصول على ترجمة من Gemini في الوقت الحالي.'
    );
  }

  return {
    translatedArabic: payload.translatedArabic,
    replacedCount: payload.replacedCount ?? 0,
    detectedCategories: Array.isArray(payload.detectedCategories)
      ? payload.detectedCategories
      : [],
    model: payload.model || 'gemini-4-hydrogen',
  };
}
