import React, { useState } from 'react';
import { Download, ExternalLink, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card';
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
          التطبيق مثبّت ويعمل الآن كتطبيق مستقل على جهازك.
        </div>
      );
    }
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap"
      >
        <Download className="w-4 h-4" aria-hidden="true" />
        <span>تثبيت التطبيق الآن</span>
      </button>
    );
  }

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '/';

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap"
      >
        <Smartphone className="w-4 h-4" aria-hidden="true" />
        <span>{isIOS ? 'تثبيت على آيفون' : 'تثبيت التطبيق على الجوال'}</span>
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                {isIOS ? 'تثبيت حجب على iPhone / iPad' : 'تثبيت حجب كتطبيق على Android'}
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق"
                className="p-1.5 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {isIOS ? (
              <ol className="text-xs text-neutral-600 dark:text-neutral-300 space-y-2 leading-relaxed list-decimal list-inside">
                <li>افتح الرابط في متصفح Safari مباشرة (خارج نافذة المعاينة).</li>
                <li>اضغط زر المشاركة بالأسفل ثم «إضافة إلى الشاشة الرئيسية».</li>
              </ol>
            ) : (
              <ol className="text-xs text-neutral-600 dark:text-neutral-300 space-y-2 leading-relaxed list-decimal list-inside">
                <li>افتح التطبيق في نافذة مستقلة عبر Chrome على جوالك الأندرويد.</li>
                <li>اضغط قائمة النقاط الثلاث (⋮) ثم «تثبيت التطبيق» — سيثبّت فوراً كتطبيق أندرويد مستقل بأيقونة «حجب».</li>
              </ol>
            )}

            <div className="flex flex-col gap-2">
              <a
                href={appUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <span>فتح التطبيق للتثبيت المباشر</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[40px] rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 text-xs font-medium"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
