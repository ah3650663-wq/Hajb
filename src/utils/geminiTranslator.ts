import { DialectId, ProfanityCategory, ProfanityFilterMode } from '../types';
import { apiFetch } from './apiClient';

export interface ServerTranslationResponse {
  translatedArabic: string;
  replacedCount: number;
  detectedCategories: ProfanityCategory[];
  provider: 'groq' | 'gemini';
  fallbackUsed: boolean;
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
  const response = await apiFetch('/api/translate/free', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text }),
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<
    FreeTranslationResponse & { error?: string }
  >;

  if (!response.ok || !payload.translatedArabic) {
    throw new Error(payload.error || 'تعذر الوصول للترجمة الاحتياطية.');
  }

  return {
    translatedArabic: payload.translatedArabic,
    source: payload.source === 'free_cache' ? 'free_cache' : 'free_neural',
    engine: payload.engine || 'MyMemory Neural MT',
  };
}

export async function translateWithServer(params: {
  text: string;
  mode: ProfanityFilterMode;
  dialect: DialectId;
  customReplacements: string[];
  customBlockedWords: string[];
}): Promise<ServerTranslationResponse> {
  const response = await apiFetch('/api/translate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });

  const payload = (await response.json().catch(() => ({}))) as Partial<
    ServerTranslationResponse & { error?: string }
  >;

  if (!response.ok || !payload.translatedArabic) {
    throw new Error(
      payload.error || 'تعذر إتمام الترجمة عبر الخادم في الوقت الحالي.'
    );
  }

  return {
    translatedArabic: payload.translatedArabic,
    replacedCount: payload.replacedCount ?? 0,
    detectedCategories: Array.isArray(payload.detectedCategories)
      ? payload.detectedCategories
      : [],
    provider: payload.provider === 'gemini' ? 'gemini' : 'groq',
    fallbackUsed: Boolean(payload.fallbackUsed),
    model: payload.model || 'llama-3.3-70b-versatile',
  };
}

// Backwards-compatible alias
export const translateWithGemini = translateWithServer;
