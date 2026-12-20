import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Moon,
  Package,
  Plus,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';
import {
  EmergencyAudioBehavior,
  HajbSettings,
  ProfanityCategory,
  ProfanityFilterMode,
  ShieldCoverMode,
} from '../types';
import { SHIELD_PRESETS } from '../data/presets';
import { validateShieldImageFile } from '../utils/imageValidator';
import {
  CATEGORY_LABELS_AR,
  DEFAULT_FUNNY_REPLACEMENTS,
  SUDANESE_CATEGORY_REPLACEMENTS,
} from '../utils/profanityFilter';

interface SettingsViewProps {
  settings: HajbSettings;
  geminiConfigured: boolean | null;
  isDark: boolean;
  onToggleTheme: () => void;
  onUpdateSettings: (next: HajbSettings) => void;
  onResetDefaults: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  geminiConfigured,
  isDark,
  onToggleTheme,
  onUpdateSettings,
  onResetDefaults,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [newWord, setNewWord] = useState('');
  const [newBlockedWord, setNewBlockedWord] = useState('');
  const [wordFeedback, setWordFeedback] = useState<string | null>(null);
  const [copiedAppUrl, setCopiedAppUrl] = useState(false);

  const handleCopyAppUrl = async () => {
    const url = window.location.origin;
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(url);
      } else {
        const el = document.createElement('textarea');
        el.value = url;
        el.style.position = 'fixed';
        el.style.opacity = '0';
        document.body.appendChild(el);
        el.focus();
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
      }
      setCopiedAppUrl(true);
      window.setTimeout(() => setCopiedAppUrl(false), 2500);
    } catch {
      // Ignore clipboard failures
    }
  };

  const toggleFlag = (
    key: keyof Pick<
      HajbSettings,
      | 'hapticFeedback'
      | 'keyboardShortcut'
      | 'showTvOverlayHint'
      | 'subtitlesEnabled'
      | 'aiLiveTranslationEnabled'
    >
  ) => {
    onUpdateSettings({ ...settings, [key]: !settings[key] });
  };

  const handleImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadError(null);
    setUploadSuccess(null);

    const result = await validateShieldImageFile(file);
    if (!result.ok) {
      setUploadError(result.error);
      return;
    }

    onUpdateSettings({
      ...settings,
      coverMode: 'custom',
      customCoverImage: result.image,
    });
    setUploadSuccess(
      `تم قبول الصورة (${result.image.width}×${result.image.height}) وتعيينها كغطاء حجب متوافق.`
    );
  };

  const handleAddFunnyWord = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newWord.trim();
    if (!cleaned) {
      setWordFeedback('اكتب عبارة سودانية بديلة أولاً.');
      return;
    }
    if (settings.customFunnyWords.includes(cleaned)) {
      setWordFeedback('هذه العبارة موجودة مسبقاً في القائمة.');
      return;
    }
    setWordFeedback(null);
    onUpdateSettings({
      ...settings,
      customFunnyWords: [cleaned, ...settings.customFunnyWords],
    });
    setNewWord('');
  };

  const handleRemoveFunnyWord = (word: string) => {
    setWordFeedback(null);
    onUpdateSettings({
      ...settings,
      customFunnyWords: settings.customFunnyWords.filter((w) => w !== word),
    });
  };

  const handleAddBlockedWord = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newBlockedWord.trim().toLowerCase();
    if (!cleaned) {
      setWordFeedback('اكتب الكلمة المراد حظرها أولاً.');
      return;
    }
    if (settings.customBlockedWords.includes(cleaned)) {
      setWordFeedback('الكلمة محظورة بالفعل في القائمة.');
      return;
    }
    setWordFeedback(null);
    onUpdateSettings({
      ...settings,
      customBlockedWords: [cleaned, ...settings.customBlockedWords],
    });
    setNewBlockedWord('');
  };

  const handleRemoveBlockedWord = (word: string) => {
    onUpdateSettings({
      ...settings,
      customBlockedWords: settings.customBlockedWords.filter((w) => w !== word),
    });
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Installable Mobile App & Android APK Packaging Section */}
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 max-w-xl">
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
              <Package className="w-4 h-4 text-emerald-500" aria-hidden="true" />
              <span>تثبيت التطبيق على الجوال (جاهز بدون GitHub)</span>
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              التطبيق مجهّز بالكامل للتثبيت الفوري على أندرويد (WebAPK مستقل بأيقونة حجب وبدون شريط متصفح) وعلى آيفون، ويعمل للأزرار والفلتر المحلي بدون إنترنت.
            </p>
          </div>
          <PWAInstallButton variant="card" />
        </div>

        <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
            ولو حبيت ملف <span className="font-mono">.apk</span> منفصل للمشاركة: انسخ الرابط وحوّله في خطوة واحدة عبر PWABuilder بدون أي برمجة.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCopyAppUrl()}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#070708] text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap"
            >
              {copiedAppUrl ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                  <span>تم نسخ الرابط</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>نسخ رابط التطبيق</span>
                </>
              )}
            </button>
            <a
              href="https://www.pwabuilder.com/"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 hover:opacity-90 whitespace-nowrap"
            >
              <span>استخراج ملف APK</span>
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>
      </section>

      {/* Optional Shield Cover Image (16:9 strict validation) */}
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="pb-4 border-b border-neutral-200 dark:border-neutral-800">
          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-emerald-500" aria-hidden="true" />
            <span>صورة الحجب الاختيارية (مقاس الشاشة 16:9)</span>
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
            اختر سواداً تاماً، أو خلفية جاهزة، أو ارفع صورة من جهازك. تُقبل أي صورة أفقية بمقاس 16:9 بدقة لا تقل عن 1200×675.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              {
                id: 'black',
                title: 'سواد تام (الافتراضي)',
                desc: 'إعتام كامل بدون أي صورة، مناسب للّعب في الصالة.',
              },
              {
                id: 'preset',
                title: 'صور جاهزة متوافقة',
                desc: 'خلفيات هادئة بمقاس 16:9 جاهزة للعرض فوراً.',
              },
              {
                id: 'custom',
                title: 'صورة مخصصة من جهازك',
                desc: 'تُفحص أبعادها وتُقبل فقط إذا طابقت شاشة التلفزيون.',
              },
            ] as { id: ShieldCoverMode; title: string; desc: string }[]
          ).map((mode) => {
            const active = settings.coverMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => {
                  setUploadError(null);
                  setUploadSuccess(null);
                  if (mode.id === 'custom' && !settings.customCoverImage) {
                    fileInputRef.current?.click();
                  } else {
                    onUpdateSettings({ ...settings, coverMode: mode.id });
                  }
                }}
                className={`text-right p-4 rounded-xl border transition-colors ${
                  active
                    ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                    : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900'
                }`}
              >
                <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  {mode.title}
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  {mode.desc}
                </p>
              </button>
            );
          })}
        </div>

        <div className="space-y-2.5">
          <span className="block text-xs font-semibold text-neutral-700 dark:text-neutral-300">
            الصور الجاهزة المتوافقة (16:9)
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {SHIELD_PRESETS.map((preset) => {
              const selected =
                settings.coverMode === 'preset' && settings.selectedPresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      coverMode: 'preset',
                      selectedPresetId: preset.id,
                    })
                  }
                  className={`text-right rounded-xl border overflow-hidden transition-colors ${
                    selected
                      ? 'border-emerald-500 ring-1 ring-emerald-500'
                      : 'border-neutral-200 dark:border-neutral-800 hover:border-neutral-400 dark:hover:border-neutral-600'
                  }`}
                >
                  <div className="aspect-video bg-black overflow-hidden">
                    <img
                      src={preset.src}
                      alt={preset.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="p-3 bg-white dark:bg-[#070708]">
                    <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                      {preset.title}
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400 mt-0.5">
                      {preset.subtitle}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                رفع صورة من عندك (اختياري)
              </div>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                المواصفات المقبولة: أفقي 16:9 · دقة لا تقل عن 1200×675 · JPG/PNG/WebP/AVIF · حتى 15 MB
              </p>
            </div>

            <input
              ref={fileInputRef}
              type="file"
              accept="image/*,.jpg,.jpeg,.png,.webp,.avif,.bmp"
              onChange={handleImageUpload}
              className="hidden"
            />

            <div className="flex items-center gap-2">
              {settings.customCoverImage && (
                <button
                  type="button"
                  onClick={() => {
                    setUploadError(null);
                    setUploadSuccess(null);
                    onUpdateSettings({
                      ...settings,
                      customCoverImage: null,
                      coverMode: settings.coverMode === 'custom' ? 'black' : settings.coverMode,
                    });
                  }}
                  className="min-h-[40px] px-3 py-1.5 text-xs text-red-500 border border-neutral-200 dark:border-neutral-800 rounded-xl hover:bg-neutral-50 dark:hover:bg-neutral-900"
                >
                  حذف صورتي
                </button>
              )}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="min-h-[40px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 rounded-xl hover:opacity-90 whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                <span>اختيار صورة وفحص مقاسها</span>
              </button>
            </div>
          </div>

          {uploadError && (
            <div className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 flex items-start gap-2.5 text-xs text-red-800 dark:text-red-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-500" aria-hidden="true" />
              <span>{uploadError}</span>
            </div>
          )}

          {uploadSuccess && (
            <div className="p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 flex items-start gap-2.5 text-xs text-emerald-800 dark:text-emerald-200">
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" aria-hidden="true" />
              <span>{uploadSuccess}</span>
            </div>
          )}

          {settings.customCoverImage && (
            <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 flex items-center gap-3">
              <img
                src={settings.customCoverImage.dataUrl}
                alt={settings.customCoverImage.fileName}
                className="w-24 aspect-video object-cover rounded-lg border border-neutral-300 dark:border-neutral-800"
              />
              <div className="text-xs">
                <div className="font-semibold text-neutral-900 dark:text-neutral-100">
                  {settings.customCoverImage.fileName}
                </div>
                <div className="font-mono text-neutral-500 dark:text-neutral-400 mt-0.5 tabular-nums">
                  {settings.customCoverImage.width}×{settings.customCoverImage.height} · متوافق 16:9
                </div>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Comprehensive Sudanese Profanity Dictionary & Replacements */}
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="pb-4 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              الترجمة السودانية الخالصة 100% (3 مستويات)
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              حوارات ألعاب سودانية خالصة بدون فصحى، وبدون أكل أو حلف بغير الله أو مساس بالدين، مع 3 مستويات للتحكم في الألفاظ.
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              if (geminiConfigured === false) {
                setWordFeedback(
                  'مفتاح GEMINI_API_KEY غير مضاف في Secrets على الخادم، لذلك يعمل التطبيق بالفلتر السوداني المحلي بدون أخطاء.'
                );
                return;
              }
              setWordFeedback(null);
              toggleFlag('aiLiveTranslationEnabled');
            }}
            className={`min-h-[40px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
              geminiConfigured === true && settings.aiLiveTranslationEnabled
                ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {geminiConfigured === false
                ? 'الفلتر السوداني المحلي (بدون مفتاح Gemini)'
                : settings.aiLiveTranslationEnabled
                ? 'ترجمة Gemini الحية مفعّلة'
                : 'تفعيل ترجمة Gemini الحية'}
            </span>
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {(
            [
              {
                id: 'replacement',
                title: 'البديل (الكلمات البديلة)',
                desc: 'يبدّل الألفاظ النابية بتعابير سودانية خالصة مضحكة ونظيفة.',
              },
              {
                id: 'censored',
                title: 'المشفّر (****)',
                desc: 'ترجمة سودانية خالصة مع تشفير الكلمات غير اللائقة بعلامة ****.',
              },
              {
                id: 'raw',
                title: 'العادي (بدون تنقيح)',
                desc: 'عرض الترجمة والحوار كما هما بدون استبدال أو تشفير.',
              },
            ] as { id: ProfanityFilterMode; title: string; desc: string }[]
          ).map((mode) => {
            const active = settings.profanityMode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                onClick={() => onUpdateSettings({ ...settings, profanityMode: mode.id })}
                className={`text-right p-4 rounded-xl border transition-colors ${
                  active
                    ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30'
                    : 'border-neutral-200 dark:border-neutral-800 hover:bg-neutral-50 dark:hover:bg-neutral-900'
                }`}
              >
                <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  {mode.title}
                </div>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                  {mode.desc}
                </p>
              </button>
            );
          })}
        </div>

        {/* 4 Category Preview Breakdown */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {(Object.keys(SUDANESE_CATEGORY_REPLACEMENTS) as ProfanityCategory[]).map((cat) => (
            <div
              key={cat}
              className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 space-y-1.5"
            >
              <div className="text-xs font-semibold text-emerald-600 dark:text-emerald-400">
                {CATEGORY_LABELS_AR[cat]}
              </div>
              <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                {SUDANESE_CATEGORY_REPLACEMENTS[cat].join(' · ')}
              </p>
            </div>
          ))}
        </div>

        {settings.profanityMode === 'replacement' && (
          <div className="space-y-3 pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <form onSubmit={handleAddFunnyWord} className="flex gap-2">
              <input
                type="text"
                value={newWord}
                onChange={(e) => setNewWord(e.target.value)}
                placeholder="أضف عبارة بديلة سودانية من عندك (بدون أكل أو حلف بغير الله)..."
                className="flex-1 px-3 py-2 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-neutral-100"
              />
              <button
                type="submit"
                className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>إضافة بديل</span>
              </button>
            </form>

            <div className="flex items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
              <span>
                {settings.customFunnyWords.length > 0
                  ? `عدد البدائل الحالية: ${settings.customFunnyWords.length}`
                  : 'تم مسح البدائل المخصصة — تُستخدم البدائل الافتراضية تلقائياً'}
              </span>
              <button
                type="button"
                onClick={() => {
                  setWordFeedback(null);
                  onUpdateSettings({
                    ...settings,
                    customFunnyWords: DEFAULT_FUNNY_REPLACEMENTS,
                  });
                }}
                className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
              >
                استعادة البدائل الافتراضية
              </button>
            </div>

            {wordFeedback && (
              <p className="text-xs text-amber-600 dark:text-amber-400">{wordFeedback}</p>
            )}

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {(settings.customFunnyWords.length > 0
                ? settings.customFunnyWords
                : DEFAULT_FUNNY_REPLACEMENTS
              ).map((word) => (
                <div
                  key={word}
                  className="px-3 py-2 rounded-lg bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 text-xs text-neutral-800 dark:text-neutral-200"
                >
                  <span className="truncate">{word}</span>
                  {settings.customFunnyWords.includes(word) && (
                    <button
                      type="button"
                      onClick={() => handleRemoveFunnyWord(word)}
                      aria-label={`حذف ${word}`}
                      className="text-neutral-400 hover:text-red-500 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Custom Blocked Words Input */}
        <div className="space-y-3 pt-3 border-t border-neutral-200 dark:border-neutral-800">
          <div>
            <div className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              كلمات إضافية تحب «حجب» يمسكها ويبدّلها
            </div>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              لو سمعت مصطلح جديد في اللعبة وتبي حجب يصيده دائماً أضفه هنا.
            </p>
          </div>
          <form onSubmit={handleAddBlockedWord} className="flex gap-2">
            <input
              type="text"
              dir="ltr"
              value={newBlockedWord}
              onChange={(e) => setNewBlockedWord(e.target.value)}
              placeholder="مثال: slangword"
              className="flex-1 px-3 py-2 text-xs font-mono bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-neutral-100"
            />
            <button
              type="submit"
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 rounded-xl whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>حظر الكلمة</span>
            </button>
          </form>

          {settings.customBlockedWords.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {settings.customBlockedWords.map((word) => (
                <div
                  key={word}
                  dir="ltr"
                  className="px-2.5 py-1.5 rounded-lg bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 inline-flex items-center gap-2 text-xs font-mono text-neutral-800 dark:text-neutral-200"
                >
                  <span>{word}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveBlockedWord(word)}
                    aria-label={`إزالة ${word}`}
                    className="text-neutral-400 hover:text-red-500"
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Audio Behavior & General Controls */}
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl divide-y divide-neutral-200 dark:divide-neutral-800">
        <div className="p-5 sm:p-6 space-y-3">
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              سلوك الصوت عند الضغط على «حجب»
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              اختر الخفض التدريجي عشان ما ينتبه الجالسون لانقطاع مفاجئ في الصوت.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {(
              [
                { id: 'keep', label: 'بقاء الصوت مستمر' },
                { id: 'soft_fade', label: 'خفض تدريجي (15% خافت)' },
                { id: 'mute', label: 'كتم كامل للصوت' },
              ] as { id: EmergencyAudioBehavior; label: string }[]
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() =>
                  onUpdateSettings({ ...settings, emergencyAudioBehavior: opt.id })
                }
                className={`min-h-[42px] px-3 py-2 text-xs font-medium rounded-xl border transition-colors ${
                  settings.emergencyAudioBehavior === opt.id
                    ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/30 text-neutral-900 dark:text-white'
                    : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-neutral-900'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="p-5 sm:p-6 flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              مظهر التطبيق
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              الوضع الداكن بالأسود الفحمي الداكن مريح للعين وقت اللعب في الصالة.
            </p>
          </div>
          <button
            type="button"
            onClick={onToggleTheme}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap"
          >
            {isDark ? (
              <>
                <Sun className="w-4 h-4" aria-hidden="true" />
                <span>المظهر الفاتح</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4" aria-hidden="true" />
                <span>الأسود الفحمي</span>
              </>
            )}
          </button>
        </div>

        <div className="p-5 sm:p-6 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              اهتزاز لمسي عند الضغط على زر الطوارئ
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              نبضة اهتزاز سريعة في الجوال للتأكد من تنفيذ الحجب بدون ما تناظر الشاشة.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="اهتزاز لمسي عند الضغط على زر الطوارئ"
            aria-checked={settings.hapticFeedback}
            onClick={() => toggleFlag('hapticFeedback')}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
              settings.hapticFeedback ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                settings.hapticFeedback ? '-translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="p-5 sm:p-6 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
              اختصار لوحة المفاتيح (Space)
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              تبديل الحجب والإظهار بمفتاح المسافة عند الاستخدام من اللابتوب.
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-label="اختصار لوحة المفاتيح Space"
            aria-checked={settings.keyboardShortcut}
            onClick={() => toggleFlag('keyboardShortcut')}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
              settings.keyboardShortcut ? 'bg-emerald-600' : 'bg-neutral-300 dark:bg-neutral-700'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition-transform ${
                settings.keyboardShortcut ? '-translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        <div className="p-5 sm:p-6 flex justify-end">
          <button
            type="button"
            onClick={onResetDefaults}
            className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>استعادة الإعدادات الافتراضية</span>
          </button>
        </div>
      </section>
    </div>
  );
};
