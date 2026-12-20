import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Laptop,
  Package,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  ANDROID_PERMISSIONS_SUMMARY,
  downloadAndroidApkProjectZip,
} from '../utils/androidApkBuilder';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'card' | 'header';
}

type GuidePlatform = 'apk' | 'android' | 'ios' | 'desktop';

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } =
    usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [guidePlatform, setGuidePlatform] = useState<GuidePlatform>('apk');
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [buildingZip, setBuildingZip] = useState(false);

  const appUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://yallaarabi.app';

  useEffect(() => {
    if (isIOS) setGuidePlatform('ios');
    else if (isAndroid) setGuidePlatform('apk');
    else setGuidePlatform('apk');
  }, [isAndroid, isIOS]);

  useEffect(() => {
    if (!showGuide) return;
    let active = true;
    QRCode.toDataURL(appUrl, {
      width: 240,
      margin: 2,
      color: { dark: '#050506', light: '#ffffff' },
    })
      .then((url) => {
        if (active) setQrUrl(url);
      })
      .catch(() => {
        if (active) setQrUrl(null);
      });
    return () => {
      active = false;
    };
  }, [appUrl, showGuide]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleDownloadApkProject = async () => {
    setBuildingZip(true);
    try {
      await downloadAndroidApkProjectZip(appUrl);
    } finally {
      setBuildingZip(false);
    }
  };

  const handlePrimaryClick = () => {
    if (variant !== 'header' && isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  if (isInstalled) {
    if (variant === 'card') {
      return (
        <div className="p-4 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 text-xs text-emerald-800 dark:text-emerald-200">
          تطبيق «يلا عربي» مثبّت ويعمل الآن كتطبيق مستقل على جهازك.
        </div>
      );
    }
    return null;
  }

  const triggerButton =
    variant === 'header' ? (
      <button
        type="button"
        onClick={handlePrimaryClick}
        aria-label="تثبيت تطبيق يلا عربي"
        title="تثبيت التطبيق"
        className="min-h-[40px] min-w-[40px] px-2.5 lg:px-3.5 py-2 inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-xl border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span className="hidden lg:inline">تثبيت</span>
      </button>
    ) : (
      <button
        type="button"
        onClick={handlePrimaryClick}
        className="min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white transition-colors whitespace-nowrap cursor-pointer"
      >
        {isInstallable ? (
          <Download className="w-4 h-4" aria-hidden="true" />
        ) : (
          <Smartphone className="w-4 h-4" aria-hidden="true" />
        )}
        <span>
          {isInstallable
            ? 'تثبيت «يلا عربي» الآن'
            : isIOS
            ? 'تثبيت على آيفون'
            : 'تثبيت التطبيق'}
        </span>
      </button>
    );

  return (
    <>
      {triggerButton}

      {showGuide &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-label="تثبيت تطبيق يلا عربي"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowGuide(false);
            }}
          >
          <div className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 p-5 sm:p-6 space-y-4 shadow-2xl text-right">
            {/* Header with Official Logo */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="w-9 h-9 rounded-xl bg-[#0b0f0e] border border-neutral-800 overflow-hidden inline-flex items-center justify-center shrink-0">
                  <img
                    src="/assets/aistudio/app_icon_preview_b6c2c106.jpg"
                    alt="شعار يلا عربي"
                    className="w-full h-full object-cover scale-[1.68]"
                  />
                </span>
                <div>
                  <h3 className="text-base font-bold text-neutral-900 dark:text-white">
                    تثبيت تطبيق «يلا عربي»
                  </h3>
                  <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    مجاني 100% — يثبّت كتطبيق مستقل على جوالك أو جهازك
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق"
                className="p-2 rounded-lg text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            {/* Honest Iframe Explanation */}
            {isInIframe && (
              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-800 dark:text-amber-300 leading-relaxed">
                أنت الآن داخل <strong>نافذة المعاينة</strong>؛ المتصفح يمنع التثبيت التلقائي داخلها. افتح الرابط المباشر في نافذة جديدة أو امسح رمز QR من جوالك للتثبيت فوراً.
              </div>
            )}

            {/* Real QR Code for Phone Camera */}
            <div className="flex flex-col sm:flex-row items-center gap-4 p-3.5 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800">
              <div className="w-28 h-28 rounded-xl bg-white p-2 flex items-center justify-center shrink-0">
                {qrUrl ? (
                  <img
                    src={qrUrl}
                    alt="رمز QR لفتح وتثبيت تطبيق يلا عربي على الجوال"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span className="text-[10px] text-neutral-500">جاري التجهيز...</span>
                )}
              </div>
              <div className="space-y-2 text-center sm:text-right min-w-0 flex-1">
                <p className="text-xs font-semibold text-neutral-900 dark:text-white">
                  امسح الرمز بكاميرا جوالك
                </p>
                <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  سيفتح التطبيق مباشرة في Chrome أو Safari لتثبيته على الشاشة الرئيسية بشعاره الرسمي.
                </p>
                <p
                  dir="ltr"
                  className="text-[10px] text-neutral-500 dark:text-neutral-400 truncate bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-lg px-2 py-1"
                >
                  {appUrl}
                </p>
              </div>
            </div>

            {/* Platform Switcher */}
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
                {(
                  [
                    ['apk', 'APK أذونات', Package],
                    ['android', 'PWA أندرويد', Smartphone],
                    ['ios', 'iPhone', Smartphone],
                    ['desktop', 'كمبيوتر', Laptop],
                  ] as [GuidePlatform, string, typeof Smartphone][]
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setGuidePlatform(id)}
                    className={`min-h-[38px] inline-flex items-center justify-center gap-1 rounded-xl border font-medium cursor-pointer whitespace-nowrap px-2 ${
                      guidePlatform === id
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>{label}</span>
                  </button>
                ))}
              </div>

              {guidePlatform === 'apk' && (
                <div className="space-y-2.5 text-xs">
                  <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 leading-relaxed">
                    <strong>بصراحة تقنية:</strong> المتصفح لا يملك صلاحية تصدير ملف <code>.apk</code> موقّع مباشرة هنا بدون Android SDK. لذلك جهزنا لك <strong>حزمة بناء APK حقيقية كاملة</strong> (للهاتف وAndroid TV) مع <strong>GitHub Actions مجاني</strong> يبني لك ملف <code>app-debug.apk</code> خلال دقيقتين بكافة الأذونات المطلوبة.
                  </div>
                  <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/25 space-y-1.5">
                    <div className="flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-300 text-[11px]">
                      <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>الأذونات الأصلية المدمجة في الـ APK:</span>
                    </div>
                    <ul className="space-y-1 text-[11px] text-neutral-700 dark:text-neutral-200 list-disc list-inside">
                      {ANDROID_PERMISSIONS_SUMMARY.slice(0, 5).map((p) => (
                        <li key={p.name}>{p.label}</li>
                      ))}
                    </ul>
                  </div>
                  <button
                    type="button"
                    disabled={buildingZip}
                    onClick={() => void handleDownloadApkProject()}
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Package className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {buildingZip
                        ? 'جاري تجهيز الحزمة...'
                        : 'تنزيل حزمة بناء APK (ZIP + GitHub Actions)'}
                    </span>
                  </button>
                </div>
              )}

              {guidePlatform === 'android' && (
                <ol className="text-xs text-neutral-600 dark:text-neutral-300 space-y-1.5 leading-relaxed list-decimal list-inside">
                  <li>افتح الرابط المباشر في متصفح <strong>Chrome</strong> على جوالك الأندرويد.</li>
                  <li>اضغط قائمة النقاط الثلاث (⋮) أعلى الشاشة.</li>
                  <li>اختر <strong>«تثبيت التطبيق»</strong> أو «إضافة إلى الشاشة الرئيسية».</li>
                </ol>
              )}

              {guidePlatform === 'ios' && (
                <ol className="text-xs text-neutral-600 dark:text-neutral-300 space-y-1.5 leading-relaxed list-decimal list-inside">
                  <li>افتح الرابط المباشر في متصفح <strong>Safari</strong> (لا يعمل من Chrome على آيفون).</li>
                  <li>اضغط أيقونة المشاركة (Share) بالأسفل.</li>
                  <li>اختر <strong>«إضافة إلى الشاشة الرئيسية»</strong> ثم «إضافة».</li>
                </ol>
              )}

              {guidePlatform === 'desktop' && (
                <ol className="text-xs text-neutral-600 dark:text-neutral-300 space-y-1.5 leading-relaxed list-decimal list-inside">
                  <li>افتح الرابط المباشر في متصفح <strong>Chrome</strong> أو <strong>Edge</strong>.</li>
                  <li>اضغط أيقونة التثبيت (+) في شريط العنوان أعلى المتصفح.</li>
                  <li>وافق على <strong>«تثبيت»</strong> ليعمل كبرنامج مستقل على سطح المكتب.</li>
                </ol>
              )}
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col gap-2 pt-1">
              <a
                href={appUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
              >
                <span>فتح الرابط المباشر للتثبيت</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyLink()}
                  className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-xs font-medium cursor-pointer"
                >
                  {copied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                      <span>تم نسخ الرابط</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>نسخ الرابط</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  className="min-h-[40px] rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 text-xs font-medium cursor-pointer"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
          </div>,
          document.body
        )}
    </>
  );
};
