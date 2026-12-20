import { DialectId, ProfanityCategory, ProfanityFilterMode } from '../types';

export interface CachedTranslationEntry {
  hash: string;
  normalized: string;
  translatedArabic: string;
  replacedCount: number;
  detectedCategories: ProfanityCategory[];
  provider: 'groq' | 'gemini' | 'local';
  model: string;
  ts: number;
}

export interface TranslationCacheStats {
  entries: number;
  cacheHits: number;
  diffSkips: number;
  groqCalls: number;
  geminiCalls: number;
}

const CACHE_KEY = 'yalla_arabi_tr_cache_v1';
const MAX_CACHE_ENTRIES = 500;

export function normalizeSubtitleForDiff(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function hashSubtitle(text: string, dialect: DialectId, mode: ProfanityFilterMode): string {
  const input = `${dialect}|${mode}|${normalizeSubtitleForDiff(text)}`;
  let hash = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

export function subtitleSimilarity(a: string, b: string): number {
  const normA = normalizeSubtitleForDiff(a);
  const normB = normalizeSubtitleForDiff(b);
  if (!normA && !normB) return 1;
  if (!normA || !normB) return 0;
  if (normA === normB) return 1;

  const setA = new Set(normA.split(' '));
  const setB = new Set(normB.split(' '));
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export class TranslationHashCache {
  private map = new Map<string, CachedTranslationEntry>();
  private lastNormalized = '';
  private stats: TranslationCacheStats = {
    entries: 0,
    cacheHits: 0,
    diffSkips: 0,
    groqCalls: 0,
    geminiCalls: 0,
  };

  constructor() {
    this.hydrate();
  }

  private hydrate(): void {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return;
      const list = JSON.parse(raw) as CachedTranslationEntry[];
      if (Array.isArray(list)) {
        for (const item of list.slice(-MAX_CACHE_ENTRIES)) {
          if (item && item.hash && item.translatedArabic) {
            this.map.set(item.hash, item);
          }
        }
        this.stats.entries = this.map.size;
      }
    } catch {
      // Ignore corrupt cache
    }
  }

  private persist(): void {
    try {
      const arr = Array.from(this.map.values()).slice(-MAX_CACHE_ENTRIES);
      localStorage.setItem(CACHE_KEY, JSON.stringify(arr));
    } catch {
      // Storage quota full — keep in-memory cache
    }
  }

  shouldSkipAsDuplicate(text: string): boolean {
    const normalized = normalizeSubtitleForDiff(text);
    if (!normalized) return true;
    if (this.lastNormalized && subtitleSimilarity(normalized, this.lastNormalized) >= 0.92) {
      this.stats.diffSkips += 1;
      return true;
    }
    this.lastNormalized = normalized;
    return false;
  }

  get(text: string, dialect: DialectId, mode: ProfanityFilterMode): CachedTranslationEntry | null {
    const hash = hashSubtitle(text, dialect, mode);
    const hit = this.map.get(hash);
    if (hit) {
      this.stats.cacheHits += 1;
      // Refresh LRU position
      this.map.delete(hash);
      this.map.set(hash, { ...hit, ts: Date.now() });
      return hit;
    }
    return null;
  }

  set(
    text: string,
    dialect: DialectId,
    mode: ProfanityFilterMode,
    entry: Omit<CachedTranslationEntry, 'hash' | 'normalized' | 'ts'>
  ): void {
    const hash = hashSubtitle(text, dialect, mode);
    if (this.map.size >= MAX_CACHE_ENTRIES) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey) this.map.delete(oldestKey);
    }
    this.map.set(hash, {
      ...entry,
      hash,
      normalized: normalizeSubtitleForDiff(text),
      ts: Date.now(),
    });
    this.stats.entries = this.map.size;
    if (entry.provider === 'groq') this.stats.groqCalls += 1;
    if (entry.provider === 'gemini') this.stats.geminiCalls += 1;
    this.persist();
  }

  clear(): void {
    this.map.clear();
    this.lastNormalized = '';
    this.stats = {
      entries: 0,
      cacheHits: 0,
      diffSkips: 0,
      groqCalls: 0,
      geminiCalls: 0,
    };
    try {
      localStorage.removeItem(CACHE_KEY);
    } catch {
      // Ignore storage error
    }
  }

  getStats(): TranslationCacheStats {
    return { ...this.stats, entries: this.map.size };
  }
}

export const translationHashCache = new TranslationHashCache();
