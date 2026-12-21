import React, { useEffect, useState } from 'react';
import { getControllerShortLabel, GamepadStatus } from '../hooks/useGamepad';
import { ApkDownloadButton, useApkStatus } from './ApkDownloadButton';
import {
  EmbeddedIpkStatus,
  getNativeBridge,
  NativeControllerMode,
  parseNativeJson,
  SignalingStatus,
} from '../utils/nativeBridge';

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
  'تنفيذ luna-send-pub لخدمة com.webos.appInstallService/dev/install وعرض حالة التثبيت الحقيقية.',
];

export const AndroidHubView: React.FC<AndroidHubViewProps> = ({ gamepad }) => {
  const nativeBridge = getNativeBridge();
  const nativeAndroid = Boolean(nativeBridge);
  const [controllerMode, setControllerMode] = useState<ControllerMode>(() => {
    const stored = nativeBridge?.getControllerMode();
    return stored === 'android_relay' ? 'android_relay' : 'direct_console';
  });
  const [embeddedIpk, setEmbeddedIpk] = useState<EmbeddedIpkStatus | null>(() =>
    nativeBridge
      ? parseNativeJson<EmbeddedIpkStatus>(nativeBridge.getEmbeddedIpkStatus(), {
          available: false,
          sizeBytes: 0,
          error: 'تعذر قراءة حالة الحزمة من التطبيق.',
        })
      : null
  );
  const [signalingStatus, setSignalingStatus] = useState<SignalingStatus>({
    running: false,
    port: 8080,
  });
  const [signalingRequestError, setSignalingRequestError] = useState<string | null>(null);
  const { status, checked } = useApkStatus();

  useEffect(() => {
    const bridge = getNativeBridge();
    if (!bridge) return;
    const refresh = () => {
      setSignalingStatus(
        parseNativeJson<SignalingStatus>(bridge.getSignalingStatus(), {
          running: false,
          port: 8080,
          error: 'تعذر قراءة حالة خادم الإشارة.',
        })
      );
      setEmbeddedIpk(
        parseNativeJson<EmbeddedIpkStatus>(bridge.getEmbeddedIpkStatus(), {
          available: false,
          sizeBytes: 0,
          error: 'تعذر قراءة حالة الحزمة من التطبيق.',
        })
      );
    };
    refresh();
    const timer = window.setInterval(refresh, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const selectControllerMode = (mode: NativeControllerMode) => {
    if (nativeAndroid && !nativeBridge?.setControllerMode(mode)) return;
    setControllerMode(mode);
  };

  const startSignalingServer = () => {
    const started = nativeBridge?.startSignalingServer() ?? false;
    setSignalingRequestError(
      started ? null : 'تعذر طلب تشغيل خادم الإشارة من خدمة Android.'
    );
  };

  const stopSignalingServer = () => {
    const stopped = nativeBridge?.stopSignalingServer() ?? false;
    setSignalingRequestError(
      stopped ? null : 'خدمة خادم الإشارة لم تكن تعمل أو تعذر إيقافها.'
    );
  };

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

        {!nativeAndroid && <ApkDownloadButton variant="hero" />}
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
              {nativeAndroid
                ? 'نسخة Android المثبتة'
                : !checked
                ? 'جاري التحقق...'
                : status.available
                ? `متاح للتحميل المباشر (${(status.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`
                : 'لم يُبنَ بعد في هذه البيئة (يتطلب تشغيل CI)'}
            </div>
            <div dir="ltr" className="font-mono text-[#CBD5D2] pt-0.5">
              <bdi dir="ltr" className="ltr-isolate">/downloads/yalla-arabi.apk</bdi>
            </div>
          </div>

          <div className="p-4 rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/15 space-y-1">
            <div className="text-[#CBD5D2]">حزمة yalla_arabi_tv.ipk المدمجة</div>
            <div className="font-bold text-[#FFFFFF]">
              {nativeAndroid
                ? embeddedIpk?.available
                  ? `موجودة فعلياً داخل APK (${Math.round(embeddedIpk.sizeBytes / 1024)} KB)`
                  : `غير موجودة داخل APK${embeddedIpk?.error ? `: ${embeddedIpk.error}` : ''}`
                : !checked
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
        {!nativeAndroid && !status.available && checked && (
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
              {nativeAndroid
                ? 'تغيير الاختيار يحفظ وضعاً مفضلاً فقط؛ لا يغيّر اقتران Bluetooth أو يمرّر مدخلات اللعبة.'
                : gamepad.connected
                ? getControllerShortLabel(gamepad)
                : 'لا توجد يد بلوتوث متصلة بالمتصفح حالياً'}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <button
            type="button"
            onClick={() => selectControllerMode('direct_console')}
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
                <bdi dir="ltr" className="ltr-isolate">0ms</bdi> إضافي
              </span>
            </div>
            <p className="text-xs text-[#CBD5D2] leading-relaxed">
              {nativeAndroid
                ? 'هذا الاختيار لا يبدّل اقتران Bluetooth من Android؛ اربط اليد بالكونسل مباشرةً يدوياً.'
                : 'موصى به لأقل تأخير تحكم ممكن. تبقى اليد مرتبطة بالبلوتوث مع PlayStation أو Xbox مباشرة بينما ينقل تطبيق Android الفيديو والترجمة العربية إلى تلفاز LG.'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => selectControllerMode('android_relay')}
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
              {nativeAndroid
                ? 'تفضيل محفوظ فقط؛ تمرير مدخلات Bluetooth عبر WebRTC DataChannel غير مفعّل في التطبيق الحالي.'
                : 'تتصل اليد بهاتف Android عبر البلوتوث أو بتلفاز LG عبر Gamepad API، ثم تُمرَّر المدخلات عبر WebRTC DataChannel.'}
            </p>
          </button>
        </div>
      </section>

      {nativeAndroid && (
        <section className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#FFFFFF]">خادم الإشارة المحلي والنبضة</h2>
              <p className="text-xs text-[#CBD5D2]">
                حالة مقروءة من WebSocketServer الحقيقي على
                {' '}<bdi dir="ltr" className="ltr-isolate font-mono">:8080</bdi>
                ؛ لا تعني بحد ذاتها وجود بث فيديو.
              </p>
            </div>
            <span className={signalingStatus.running ? 'text-sm font-bold text-[#10B981]' : 'text-sm text-[#CBD5D2]'}>
              {signalingStatus.running ? 'الخادم يعمل' : 'الخادم متوقف'}
            </span>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={startSignalingServer}
              disabled={signalingStatus.running}
              className="min-h-[42px] px-4 text-sm font-semibold rounded-[8px] bg-[#10B981] disabled:opacity-50 text-[#0B0F0E]"
            >
              تشغيل الخادم
            </button>
            <button
              type="button"
              onClick={stopSignalingServer}
              disabled={!signalingStatus.running}
              className="min-h-[42px] px-4 text-sm font-semibold rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/20 disabled:opacity-50 text-[#FFFFFF]"
            >
              إيقاف الخادم
            </button>
          </div>
          {(signalingRequestError || signalingStatus.error) && (
            <p className="text-xs text-red-300">
              {signalingRequestError || signalingStatus.error}
            </p>
          )}
        </section>
      )}
    </div>
  );
};
