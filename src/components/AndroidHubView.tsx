import React, { useState } from 'react';
import { getControllerShortLabel, GamepadStatus } from '../hooks/useGamepad';
import { ApkDownloadButton, useApkStatus } from './ApkDownloadButton';

interface AndroidHubViewProps {
  gamepad: GamepadStatus;
}

type ControllerMode = 'direct_console' | 'android_relay';

const LG_INSTALL_STEPS = [
  'التحقق من الاتصال بتلفاز LG على نفس الشبكة المحلية (TCP :9991 / :9922).',
  'سحب مفتاح SSH الخاص من Key Server داخل التلفاز عبر المنفذ 9991.',
  'فك تشفير المفتاح باستخدام Passphrase المدخل من Developer Mode.',
  'فتح جلسة SSH/SFTP حقيقية عبر المنفذ 9922 بالمستخدم prisoner.',
  'رفع حزمة yalla_arabi_tv.ipk المدمجة داخل موارد APK إلى التلفاز.',
  'تنفيذ luna-send لخدمة com.webos.appInstallService/dev/install وعرض حالة التثبيت الحقيقية.',
];

export const AndroidHubView: React.FC<AndroidHubViewProps> = ({ gamepad }) => {
  const [controllerMode, setControllerMode] = useState<ControllerMode>('direct_console');
  const { status, checked } = useApkStatus();

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#FFFFFF]">
            تطبيق Android — يلا عربي (APK)
          </h1>
          <p className="text-xs sm:text-sm text-[#CBD5D2]">
            تطبيق أصلي (Kotlin/Gradle في <span className="font-mono">android-app/</span>) بدون أي PWA، يتضمن مثبت تلفاز LG التلقائي عبر SSH/SFTP بدون كمبيوتر.
          </p>
        </div>

        <ApkDownloadButton variant="hero" />
      </div>

      {/* Honest APK & Embedded IPK Binary Status */}
      <section className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 sm:p-6 space-y-3">
        <h2 className="text-base font-bold text-[#FFFFFF]">
          حالة ملف APK وحزمة التلفاز المدمجة (.ipk)
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-4 rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/15 space-y-1">
            <div className="text-[#CBD5D2]">مسار تحميل yalla-arabi.apk</div>
            <div className="font-bold text-[#FFFFFF]">
              {!checked
                ? 'جاري التحقق...'
                : status.available
                ? `متاح للتحميل المباشر (${(status.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`
                : 'لم يُبنَ بعد في هذه البيئة (يتطلب تشغيل CI)'}
            </div>
            <div dir="ltr" className="font-mono text-[#CBD5D2] pt-0.5">
              /downloads/yalla-arabi.apk
            </div>
          </div>

          <div className="p-4 rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/15 space-y-1">
            <div className="text-[#CBD5D2]">حزمة yalla_arabi_tv.ipk المدمجة</div>
            <div className="font-bold text-[#FFFFFF]">
              {!checked
                ? 'جاري التحقق...'
                : status.embeddedIpkAvailable
                ? `مدمجة داخل الموارد (${Math.round(status.embeddedIpkSizeBytes / 1024)} KB)`
                : 'تُدمج تلقائياً أثناء بناء GitHub Actions'}
            </div>
            <div dir="ltr" className="font-mono text-[#CBD5D2] pt-0.5">
              android-app/app/src/main/assets/yalla_arabi_tv.ipk
            </div>
          </div>
        </div>
        {!status.available && checked && (
          <p className="text-xs text-[#CBD5D2] leading-relaxed">
            أدوات <span className="font-mono text-[#FFFFFF]">ares-package</span> و<span className="font-mono text-[#FFFFFF]">Android SDK / Gradle</span> غير مثبتة داخل بيئة المعاينة السحابية هذه. لتوليد الملفين الفعليين، ارفع التعديلات إلى GitHub وشغّل <span className="font-mono text-[#FFFFFF]">.github/workflows/build-apk.yml</span> أو نفّذ <span className="font-mono text-[#FFFFFF]">./lg-webos-app/build-ipk.sh</span> ثم <span className="font-mono text-[#FFFFFF]">gradle assembleDebug</span> داخل <span className="font-mono text-[#FFFFFF]">android-app/</span>.
          </p>
        )}
      </section>

      {/* Real 6-Step LG TV Auto-Installer Summary */}
      <section className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/icon_download_patch_transparent_512_82cdc04b.png"
            alt="تثبيت تلفاز LG تلقائياً"
            className="w-9 h-9 object-contain shrink-0"
          />
          <div>
            <h2 className="text-base font-bold text-[#FFFFFF]">
              شاشة «تثبيت على تلفاز LG» داخل الـ APK (بدون كمبيوتر)
            </h2>
            <p className="text-xs text-[#CBD5D2]">
              أدخل IP التلفاز وPassphrase فقط واضغط «تثبيت على الشاشة» — ينفذ التطبيق المراحل الفعلية التالية:
            </p>
          </div>
        </div>

        <ol className="space-y-2 text-xs text-[#CBD5D2]">
          {LG_INSTALL_STEPS.map((step, index) => (
            <li
              key={step}
              className="flex items-start gap-2.5 p-3 rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/10"
            >
              <span className="font-bold text-[#10B981] tabular-nums shrink-0">
                {index + 1}.
              </span>
              <span className="leading-relaxed">{step}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* Two Clear Bluetooth Controller Modes */}
      <section className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-3">
          <img
            src="/assets/aistudio/icon_bluetooth_controller_transparent_512_d57821ea.png"
            alt="يد التحكم بالبلوتوث"
            className="w-10 h-10 object-contain shrink-0"
          />
          <div>
            <h2 className="text-base font-bold text-[#FFFFFF]">
              وضع ربط وحدة التحكم (Bluetooth)
            </h2>
            <p className="text-xs text-[#CBD5D2]">
              {gamepad.connected
                ? getControllerShortLabel(gamepad)
                : 'لا توجد يد بلوتوث متصلة بالمتصفح حالياً'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => setControllerMode('direct_console')}
            className={`p-5 rounded-[12px] border text-right space-y-2 transition-colors cursor-pointer ${
              controllerMode === 'direct_console'
                ? 'bg-[#0B0F0E] border-[#10B981]'
                : 'bg-[#0B0F0E] border-[#CBD5D2]/15 hover:border-[#CBD5D2]/35'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-[#FFFFFF]">
                (أ) ربط اليد مباشرةً بالكونسل
              </span>
              <span className="text-xs font-semibold text-[#10B981] tabular-nums">
                0ms إضافي
              </span>
            </div>
            <p className="text-xs text-[#CBD5D2] leading-relaxed">
              موصى به لأقل تأخير تحكم ممكن. تبقى اليد مرتبطة بالبلوتوث مع PlayStation أو Xbox مباشرة بينما ينقل تطبيق Android الفيديو والترجمة العربية إلى تلفاز LG.
            </p>
          </button>

          <button
            type="button"
            onClick={() => setControllerMode('android_relay')}
            className={`p-5 rounded-[12px] border text-right space-y-2 transition-colors cursor-pointer ${
              controllerMode === 'android_relay'
                ? 'bg-[#0B0F0E] border-[#10B981]'
                : 'bg-[#0B0F0E] border-[#CBD5D2]/15 hover:border-[#CBD5D2]/35'
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-[#FFFFFF]">
                (ب) ربط اليد بتطبيق Android
              </span>
              <span className="text-xs text-[#CBD5D2]">تمرير عند الحاجة</span>
            </div>
            <p className="text-xs text-[#CBD5D2] leading-relaxed">
              تتصل اليد بهاتف Android عبر البلوتوث أو بتلفاز LG عبر Gamepad API، ثم تُمرَّر المدخلات عبر WebRTC DataChannel.
            </p>
          </button>
        </div>
      </section>
    </div>
  );
};
