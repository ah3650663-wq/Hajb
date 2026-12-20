import React, { useState } from 'react';
import {
  BookOpen,
  Check,
  Download,
  Languages,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  DialectId,
  GameGlossaryId,
  HajbSettings,
  ProfanityFilterMode,
} from '../types';
import {
  clearTranslationCache,
  GAME_GLOSSARIES,
  getTranslationCacheCount,
  LANGUAGE_PACKS,
} from '../data/languagePacks';

interface LanguagePacksViewProps {
  settings: HajbSettings;
  onUpdateSettings: (next: HajbSettings) => void;
}

const FILTER_MODES: { id: ProfanityFilterMode; label: string; desc: string }[] = [
  { id: 'replacement', label: 'البديل', desc: 'يبدّل الكلمة النابية بعبارة محترمة مناسبة للهجة.' },
  { id: 'censored', label: 'مشفّر ****', desc: 'يخفي اللفظ غير اللائق بنجوم واضحة.' },
  { id: 'raw', label: 'العادي', desc: 'يعرض الترجمة كما هي دون تصفية.' },
];

export const LanguagePacksView: React.FC<LanguagePacksViewProps> = ({
  settings,
  onUpdateSettings,
}) => {
  const [cacheCount, setCacheCount] = useState<number>(() => getTranslationCacheCount());
  const [newTerm, setNewTerm] = useState('');
  const [newTranslation, setNewTranslation] = useState('');

  const handleToggleInstall = (id: DialectId, isCore?: boolean) => {
    if (isCore) return;
    const exists = settings.installedPacks.includes(id);
    if (exists) {
      const nextInstalled = settings.installedPacks.filter((p) => p !== id);
      onUpdateSettings({
        ...settings,
        installedPacks: nextInstalled.length > 0 ? nextInstalled : ['msa'],
        activeDialect: settings.activeDialect === id ? 'msa' : settings.activeDialect,
      });
    } else {
      onUpdateSettings({
        ...settings,
        installedPacks: [...settings.installedPacks, id],
        activeDialect: id,
      });
    }
  };

  const handleAddGlossaryEntry = (e: React.FormEvent) => {
    e.preventDefault();
    const term = newTerm.trim();
    const translation = newTranslation.trim();
    if (!term || !translation) return;
    onUpdateSettings({
      ...settings,
      customGlossary: [
        ...settings.customGlossary.filter((g) => g.term.toLowerCase() !== term.toLowerCase()),
        { term, translation },
      ],
    });
    setNewTerm('');
    setNewTranslation('');
  };

  const handleClearCache = () => {
    clearTranslationCache();
    setCacheCount(0);
  };

  const activeGlossary =
    GAME_GLOSSARIES.find((g) => g.id === settings.activeGameGlossary) ?? GAME_GLOSSARIES[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
            حزم اللهجات وموارد الترجمة
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
            ثبّت حزمة الأساس الفصحى مع أي لهجة تفضلها مجاناً على جهازك للاستخدام الفوري بدون اشتراكات.
          </p>
        </div>

        <button
          type="button"
          onClick={handleClearCache}
          className="min-h-[40px] px-3.5 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:text-red-500 tabular-nums cursor-pointer"
        >
          مسح الذاكرة المؤقتة ({cacheCount} جملة)
        </button>
      </div>

      {/* Dialect Packs Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {LANGUAGE_PACKS.map((pack) => {
          const installed = settings.installedPacks.includes(pack.id);
          const active = settings.activeDialect === pack.id;
          return (
            <div
              key={pack.id}
              className={`bg-white dark:bg-[#0c0c0e] border rounded-2xl p-5 flex flex-col justify-between gap-4 ${
                active
                  ? 'border-emerald-500'
                  : 'border-neutral-200 dark:border-neutral-800'
              }`}
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-bold text-neutral-900 dark:text-white">
                      {pack.name}
                    </h2>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 tabular-nums">
                      {pack.region} · {pack.sizeLabel} · مجاني
                    </p>
                  </div>
                  {active && (
                    <span className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 shrink-0">
                      مفعّلة
                    </span>
                  )}
                </div>

                <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                  {pack.description}
                </p>

                <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 space-y-1">
                  <p dir="ltr" className="text-[11px] text-neutral-400 text-right">
                    {pack.sampleOriginal}
                  </p>
                  <p className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                    {pack.sampleTranslated}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2">
                {installed ? (
                  <>
                    <button
                      type="button"
                      onClick={() => onUpdateSettings({ ...settings, activeDialect: pack.id })}
                      className={`flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-xl cursor-pointer ${
                        active
                          ? 'bg-emerald-600 text-white'
                          : 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{active ? 'اللهجة النشطة' : 'تفعيل'}</span>
                    </button>
                    {!pack.isCore && (
                      <button
                        type="button"
                        onClick={() => handleToggleInstall(pack.id, pack.isCore)}
                        aria-label={`إزالة حزمة ${pack.name}`}
                        className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-500 hover:text-red-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )}
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleToggleInstall(pack.id, pack.isCore)}
                    className="w-full min-h-[40px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>تثبيت الحزمة وتفعيلها</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>

      {/* 3-Level Profanity Filter Selector */}
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <Languages className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
            مستوى فلترة الألفاظ للترجمة الحية
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {FILTER_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onUpdateSettings({ ...settings, profanityMode: m.id })}
              className={`p-4 rounded-xl border text-right space-y-1 transition-colors cursor-pointer ${
                settings.profanityMode === m.id
                  ? 'bg-emerald-500/10 border-emerald-500 text-neutral-900 dark:text-white'
                  : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
              }`}
            >
              <div className="text-sm font-semibold">{m.label}</div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                {m.desc}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* Per-Game Glossary Manager */}
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2">
          <BookOpen className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
            قاموس مصطلحات الألعاب
          </h2>
        </div>

        <div className="flex flex-wrap gap-2">
          {GAME_GLOSSARIES.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() =>
                onUpdateSettings({ ...settings, activeGameGlossary: g.id as GameGlossaryId })
              }
              className={`min-h-[38px] px-3.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                settings.activeGameGlossary === g.id
                  ? 'bg-neutral-900 dark:bg-white border-neutral-900 dark:border-white text-white dark:text-neutral-950'
                  : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
              }`}
            >
              {g.title}
            </button>
          ))}
        </div>

        {activeGlossary.entries.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
            {activeGlossary.entries.map((entry) => (
              <div
                key={entry.term}
                className="p-2.5 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 text-xs space-y-0.5"
              >
                <div dir="ltr" className="text-neutral-500 dark:text-neutral-400 text-right truncate">
                  {entry.term}
                </div>
                <div className="font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                  {entry.translation}
                </div>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={handleAddGlossaryEntry} className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
          <input
            type="text"
            dir="ltr"
            value={newTerm}
            onChange={(e) => setNewTerm(e.target.value)}
            placeholder="English term (e.g. boss)"
            className="min-h-[42px] px-3 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
          />
          <input
            type="text"
            value={newTranslation}
            onChange={(e) => setNewTranslation(e.target.value)}
            placeholder="المعنى المفضل بالعربي (مثال: الزعيم)"
            className="min-h-[42px] px-3 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
          />
          <button
            type="submit"
            className="min-h-[42px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>إضافة للقاموس</span>
          </button>
        </form>

        {settings.customGlossary.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
            {settings.customGlossary.map((entry) => (
              <div
                key={entry.term}
                className="px-3 py-2 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-2 text-xs"
              >
                <span className="truncate">
                  <strong className="text-neutral-900 dark:text-white">{entry.translation}</strong>{' '}
                  <span dir="ltr" className="text-neutral-400">({entry.term})</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateSettings({
                      ...settings,
                      customGlossary: settings.customGlossary.filter((g) => g.term !== entry.term),
                    })
                  }
                  aria-label={`حذف ${entry.term}`}
                  className="text-neutral-400 hover:text-red-500"
                >
                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};
