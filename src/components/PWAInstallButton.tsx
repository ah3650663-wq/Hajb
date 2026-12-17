import React, { useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';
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
          التطبيق مثبّت ويعمل الآن كـ تطبيق مستقل على جهازك.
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
        <span>تثبيت التطبيق على الجوال</span>
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#070708] text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap"
      >
        <Smartphone className="w-4 h-4 text-emerald-500" aria-hidden="true" />
        <span>{isIOS ? 'تثبيت على آيفون' : 'طريقة التثبيت على الجوال'}</span>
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
                <li>افتح الصفحة عبر متصفح Safari.</li>
                <li>اضغط زر المشاركة في شريط Safari بالأسفل.</li>
                <li>اختر «إضافة إلى الشاشة الرئيسية» ثم «إضافة».</li>
              </ol>
            ) : (
              <ol className="text-xs text-neutral-600 dark:text-neutral-300 space-y-2 leading-relaxed list-decimal list-inside">
                <li>افتح رابط التطبيق من متصفح Chrome على جوالك الأندرويد.</li>
                <li>اضغط قائمة النقاط الثلاث (⋮) أعلى Chrome.</li>
                <li>اختر «تثبيت التطبيق» أو «الإضافة إلى الشاشة الرئيسية» ليتثبت فوراً مثل تطبيق Android أصلي.</li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[42px] rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 text-xs font-semibold"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
};
