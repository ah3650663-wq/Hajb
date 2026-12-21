import React, { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { DialectId, ProfanityFilterMode, TvSubtitleStyle } from '../types';
import { LANGUAGE_PACKS } from '../data/languagePacks';
import { translationHashCache, TranslationCacheStats } from '../utils/translationCache';
import { getControllerShortLabel, GamepadStatus } from '../hooks/useGamepad';
import { getApiBaseUrl } from '../utils/apiClient';
import { isNativeAndroid } from '../utils/nativeBridge';

interface SetupStatusViewProps {
  dialect: DialectId;
  profanityMode: ProfanityFilterMode;
  tvStyle: TvSubtitleStyle;
  groqConfigured: boolean;
  geminiConfigured: boolean;
  gamepad: GamepadStatus;
  onChangeDialect: (d: DialectId) => void;
  onChangeProfanityMode: (m: ProfanityFilterMode) => void;
  onUpdateTvStyle: (next: TvSubtitleStyle) => void;
}

export const SetupStatusView: React.FC<SetupStatusViewProps> = ({
  dialect,
  profanityMode,
  tvStyle,
  groqConfigured,
  geminiConfigured,
  gamepad,
  onChangeDialect,
  onChangeProfanityMode,
  onUpdateTvStyle,
}) => {
  const [stats, setStats] = useState<TranslationCacheStats>(() =>
    translationHashCache.getStats()
  );
  const nativeAndroid = isNativeAndroid();
  const apiBaseUrl = getApiBaseUrl();

  const handleClearCache = () => {
    translationHashCache.clear();
    setStats(translationHashCache.getStats());
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#FFFFFF]">
          إعدادات الترجمة وحالة الخادم
        </h1>
        <p className="text-xs sm:text-sm text-[#CBD5D2]">
          المفاتيح لا تُدخل هنا أبداً؛ تُقرأ بأمان من متغيرات البيئة داخل Vercel (<span className="font-mono">GROQ_API_KEY</span> و<span className="font-mono">GEMINI_API_KEY</span>).
        </p>
        {nativeAndroid && (
          <p className={`text-xs ${apiBaseUrl ? 'text-[#10B981]' : 'text-amber-300'}`}>
            خادم API للترجمة: {apiBaseUrl
              ? <bdi dir="ltr" className="ltr-isolate font-mono">{apiBaseUrl}</bdi>
              : 'غير مضبوط في API_BASE_URL لهذا البناء.'}
          </p>
        )}
      </div>

      {/* Honest Server Provider Readiness */}
      <section className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 sm:p-6 space-y-4">
        <h2 className="text-base font-bold text-[#FFFFFF]">حالة مزودي الترجمة على الخادم</h2>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/15 space-y-1">
            <div className="text-[#CBD5D2]">المزود الأساسي (GROQ_API_KEY)</div>
            <div className={`text-sm font-bold ${groqConfigured ? 'text-[#10B981]' : 'text-[#CBD5D2]'}`}>
              {groqConfigured ? 'مضبوط على الخادم' : 'غير مضبوط بعد'}
            </div>
          </div>
          <div className="p-4 rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/15 space-y-1">
            <div className="text-[#CBD5D2]">الاحتياطي (GEMINI_API_KEY)</div>
            <div className={`text-sm font-bold ${geminiConfigured ? 'text-[#10B981]' : 'text-[#CBD5D2]'}`}>
              {geminiConfigured ? 'مضبوط على الخادم' : 'غير مضبوط بعد'}
            </div>
          </div>
          <div className="p-4 rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/15 space-y-1">
            <div className="text-[#CBD5D2]">يد التحكم (Bluetooth / Gamepad API)</div>
            <div className={`text-sm font-bold ${gamepad.connected ? 'text-[#10B981]' : 'text-[#CBD5D2]'}`}>
              {gamepad.connected ? getControllerShortLabel(gamepad) : 'غير متصلة حالياً'}
            </div>
          </div>
        </div>
      </section>

      {/* Dialect & Filter */}
      <section className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 sm:p-6 space-y-5">
        <div className="space-y-2.5">
          <h2 className="text-base font-bold text-[#FFFFFF]">اللهجة المستهدفة</h2>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
            {LANGUAGE_PACKS.map((pack) => (
              <button
                key={pack.id}
                type="button"
                onClick={() => onChangeDialect(pack.id)}
                className={`min-h-[42px] px-3 text-xs font-semibold rounded-[8px] border transition-colors cursor-pointer ${
                  dialect === pack.id
                    ? 'bg-[#10B981] border-[#10B981] text-[#0B0F0E]'
                    : 'bg-[#0B0F0E] border-[#CBD5D2]/15 text-[#FFFFFF] hover:border-[#10B981]'
                }`}
              >
                {pack.shortLabel}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2.5">
          <h2 className="text-base font-bold text-[#FFFFFF]">تصفية الألفاظ</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {[
              { id: 'replacement' as const, label: 'البديل اللطيف' },
              { id: 'censored' as const, label: 'مشفّر (***)' },
              { id: 'raw' as const, label: 'بدون تصفية' },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onChangeProfanityMode(item.id)}
                className={`min-h-[42px] px-3 text-xs font-semibold rounded-[8px] border transition-colors cursor-pointer ${
                  profanityMode === item.id
                    ? 'bg-[#10B981] border-[#10B981] text-[#0B0F0E]'
                    : 'bg-[#0B0F0E] border-[#CBD5D2]/15 text-[#FFFFFF] hover:border-[#10B981]'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-[#CBD5D2]/10">
          <div className="space-y-2">
            <span className="text-xs font-semibold text-[#CBD5D2]">حجم خط الترجمة</span>
            <div className="flex gap-2">
              {[
                { id: 'large' as const, label: 'كبير' },
                { id: 'xlarge' as const, label: 'أكبر' },
                { id: 'giant' as const, label: 'ضخم' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onUpdateTvStyle({ ...tvStyle, fontScale: item.id })}
                  className={`flex-1 min-h-[40px] text-xs font-semibold rounded-[8px] border cursor-pointer ${
                    tvStyle.fontScale === item.id
                      ? 'bg-[#10B981] border-[#10B981] text-[#0B0F0E]'
                      : 'bg-[#0B0F0E] border-[#CBD5D2]/15 text-[#FFFFFF]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-semibold text-[#CBD5D2]">موضع الترجمة على الشاشة</span>
            <div className="flex gap-2">
              {[
                { id: 'bottom' as const, label: 'أسفل' },
                { id: 'center' as const, label: 'وسط' },
                { id: 'top' as const, label: 'أعلى' },
              ].map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => onUpdateTvStyle({ ...tvStyle, position: item.id })}
                  className={`flex-1 min-h-[40px] text-xs font-semibold rounded-[8px] border cursor-pointer ${
                    tvStyle.position === item.id
                      ? 'bg-[#10B981] border-[#10B981] text-[#0B0F0E]'
                      : 'bg-[#0B0F0E] border-[#CBD5D2]/15 text-[#FFFFFF]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Local Hash/Diff & Cache Management */}
      <section className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-[#FFFFFF]">
            ذاكرة الترجمة المحلية (Hash / Diff Cache)
          </h2>
          <p className="text-xs text-[#CBD5D2] tabular-nums">
            العناصر المخزنة: {stats.entries} · مُوفّر بالذاكرة: {stats.cacheHits} · سطور متطابقة متخطاة: {stats.diffSkips}
          </p>
        </div>

        <button
          type="button"
          onClick={handleClearCache}
          className="min-h-[40px] inline-flex items-center gap-1.5 px-4 text-xs font-semibold rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/20 hover:border-red-400 text-[#FFFFFF] cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>مسح الذاكرة المؤقتة</span>
        </button>
      </section>
    </div>
  );
};
