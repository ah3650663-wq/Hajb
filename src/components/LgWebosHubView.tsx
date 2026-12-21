import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Circle,
  Copy,
  Download,
  ExternalLink,
  Link2Off,
  LoaderCircle,
  XCircle,
} from 'lucide-react';
import { PairedTvState } from '../types';
import { downloadLgWebosProjectZip } from '../utils/lgWebosPackageBuilder';
import {
  getNativeBridge,
  isNativeAndroid,
  NativeInstallProgress,
  NativeInstallResult,
} from '../utils/nativeBridge';

interface LgWebosHubViewProps {
  pairedTv: PairedTvState;
  onOpenQrScanner: () => void;
  onJoinRoomCode: (code: string) => void;
  onDisconnectPair: () => void;
}

const CLI_COMMANDS = `# 1) تثبيت أداة LG webOS TV CLI
npm install -g @webos-tools/cli

# 2) بناء حزمة yalla_arabi_tv.ipk ودمجها داخل موارد تطبيق Android تلقائياً
chmod +x lg-webos-app/build-ipk.sh
./lg-webos-app/build-ipk.sh

# (اختياري) التثبيت المباشر بالكمبيوتر بدلاً من تطبيق Android:
ares-setup-device
ares-novacom --device lg-tv --getkey
ares-install dist-webos/yalla_arabi_tv.ipk -d lg-tv
ares-launch com.yallaarabi.tv -d lg-tv`;

const NATIVE_INSTALL_STAGES = [
  { id: 'LAN_CHECK', label: 'التحقق من اتصال الشبكة المحلية' },
  { id: 'FETCH_KEY', label: 'سحب مفتاح SSH من Key Server' },
  { id: 'DECRYPT_KEY', label: 'فك تشفير المفتاح الخاص' },
  { id: 'SSH_CONNECT', label: 'فتح اتصال SSH/SFTP' },
  { id: 'UPLOAD_IPK', label: 'رفع حزمة التطبيق إلى التلفاز' },
  { id: 'LUNA_INSTALL', label: 'تثبيت التطبيق وتشغيله على webOS' },
];

export const LgWebosHubView: React.FC<LgWebosHubViewProps> = ({
  pairedTv,
  onOpenQrScanner,
  onJoinRoomCode,
  onDisconnectPair,
}) => {
  const [manualCode, setManualCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [zipNote, setZipNote] = useState<string | null>(null);
  const [downloading, setDownloading] = useState(false);
  const nativeAndroid = isNativeAndroid();
  const [tvIp, setTvIp] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [installing, setInstalling] = useState(false);
  const [installProgress, setInstallProgress] = useState<NativeInstallProgress[]>([]);
  const [installMessage, setInstallMessage] = useState<string | null>(null);
  const [installError, setInstallError] = useState<string | null>(null);
  const [installSuccess, setInstallSuccess] = useState(false);

  useEffect(() => {
    if (!nativeAndroid) return;
    const handleProgress = (event: Event) => {
      const progress = (event as CustomEvent<NativeInstallProgress>).detail;
      if (!progress?.stage) return;
      setInstallProgress((previous) => [
        ...previous.filter((item) => item.stage !== progress.stage),
        progress,
      ]);
      setInstallMessage(progress.message);
      if (progress.state === 'ERROR') setInstalling(false);
    };
    const handleResult = (event: Event) => {
      const result = (event as CustomEvent<NativeInstallResult>).detail;
      setInstalling(false);
      setInstallSuccess(Boolean(result?.success));
      setInstallError(result?.success ? null : result?.error || 'فشل التثبيت دون رسالة من المثبّت.');
      if (result?.success) setInstallMessage(result.detail || 'اكتمل تثبيت الحزمة على التلفاز.');
    };
    window.addEventListener('yalla-native-lg-progress', handleProgress);
    window.addEventListener('yalla-native-lg-result', handleResult);
    return () => {
      window.removeEventListener('yalla-native-lg-progress', handleProgress);
      window.removeEventListener('yalla-native-lg-result', handleResult);
    };
  }, [nativeAndroid]);

  const handleNativeInstall = (event: React.FormEvent) => {
    event.preventDefault();
    const bridge = getNativeBridge();
    if (!bridge || installing) return;
    setInstallProgress([]);
    setInstallMessage('بدأ الاتصال؛ ستظهر حالة المراحل من المثبّت الحقيقي.');
    setInstallError(null);
    setInstallSuccess(false);
    setInstalling(true);
    if (!bridge.installOnLgTv(tvIp.trim(), passphrase)) {
      setInstalling(false);
      setInstallError('تعذر بدء المثبّت (قد يكون هناك تثبيت آخر جارٍ).');
    }
  };

  const handleDownloadZip = async () => {
    setDownloading(true);
    setZipNote(null);
    try {
      const info = await downloadLgWebosProjectZip();
      setZipNote(`تم تنزيل ${info.fileName} (${Math.round(info.sizeBytes / 1024)} KB)`);
    } catch {
      setZipNote('تعذر تجهيز حزمة LG webOS حالياً.');
    } finally {
      setDownloading(false);
    }
  };

  const handleCopyCli = async () => {
    try {
      await navigator.clipboard?.writeText(CLI_COMMANDS);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleManualJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setCodeError('أدخل رمز الاقتران المكوّن من 6 أرقام.');
      return;
    }
    setCodeError(null);
    onJoinRoomCode(cleaned);
    setManualCode('');
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#FFFFFF]">
            تطبيق تلفاز LG webOS (.ipk)
          </h1>
          <p className="text-xs sm:text-sm text-[#CBD5D2]">
            تطبيق مستقل خفيف جداً (HTML + CSS + Vanilla JS بدون React) في مجلد <span className="font-mono">lg-webos-app/</span> لعرض بث WebRTC مع الترجمة العربية داخل نفس التطبيق.
          </p>
        </div>

        {!nativeAndroid && (
          <button
            type="button"
            onClick={() => void handleDownloadZip()}
            disabled={downloading}
            className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-[8px] bg-[#10B981] hover:bg-[#059669] disabled:opacity-60 text-[#0B0F0E] hover:text-[#FFFFFF] transition-colors cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>{downloading ? 'جاري التجهيز...' : 'تنزيل حزمة lg-webos-app (ZIP)'}</span>
          </button>
        )}
      </div>

      {!nativeAndroid && zipNote && (
        <div className="p-3.5 rounded-[12px] bg-[#121917] border border-[#10B981]/40 text-xs text-[#FFFFFF]">
          {zipNote}
        </div>
      )}

      {nativeAndroid && (
        <section className="rounded-[12px] bg-[#121917] border border-[#243530] p-5 sm:p-6 space-y-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#FFFFFF]">تثبيت على الشاشة</h2>
            <p className="text-xs text-[#CBD5D2]">
              يتصل التطبيق مباشرةً بـLG Developer Mode باستخدام SSH/SFTP وluna-send-pub.
            </p>
          </div>
          <form onSubmit={handleNativeInstall} className="space-y-3">
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#FFFFFF]">IP التلفاز</span>
              <input
                type="text"
                inputMode="decimal"
                autoComplete="off"
                dir="ltr"
                value={tvIp}
                onChange={(event) => setTvIp(event.target.value)}
                placeholder="192.168.1.50"
                className="w-full min-h-[46px] px-3 rounded-[8px] bg-[#0B0F0E] border border-[#243530] focus:border-[#10B981] focus:outline-none text-[#FFFFFF] font-mono"
              />
            </label>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-[#FFFFFF]">
                Passphrase من Developer Mode
              </span>
              <input
                type="password"
                autoComplete="off"
                dir="ltr"
                value={passphrase}
                onChange={(event) => setPassphrase(event.target.value)}
                className="w-full min-h-[46px] px-3 rounded-[8px] bg-[#0B0F0E] border border-[#243530] focus:border-[#10B981] focus:outline-none text-[#FFFFFF] font-mono"
              />
            </label>
            <button
              type="submit"
              disabled={installing || !tvIp.trim() || !passphrase}
              className="min-h-[46px] w-full px-5 text-sm font-semibold rounded-[8px] bg-[#10B981] disabled:opacity-50 text-[#0B0F0E]"
            >
              {installing ? 'جارٍ التثبيت الفعلي…' : 'تثبيت على الشاشة'}
            </button>
          </form>

          {(installMessage || installError || installProgress.length > 0) && (
            <div className="space-y-3 border-t border-[#243530] pt-4">
              {installProgress.length > 0 && (
                <progress
                  className="w-full accent-[#10B981]"
                  max={100}
                  value={installProgress[installProgress.length - 1]?.percent ?? 0}
                  aria-label="تقدم التثبيت الفعلي"
                />
              )}
              <ol className="space-y-2 text-xs">
                {NATIVE_INSTALL_STAGES.map((stage, index) => {
                  const step = installProgress.find((item) => item.stage === stage.id);
                  const Icon =
                    step?.state === 'DONE'
                      ? CheckCircle2
                      : step?.state === 'ERROR'
                        ? XCircle
                        : step?.state === 'RUNNING'
                          ? LoaderCircle
                          : Circle;
                  return (
                    <li key={stage.id} className="flex items-start gap-2 text-[#CBD5D2]">
                      <Icon
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          step?.state === 'DONE'
                            ? 'text-[#10B981]'
                            : step?.state === 'ERROR'
                              ? 'text-red-400'
                              : step?.state === 'RUNNING'
                                ? 'text-white'
                                : ''
                        }`}
                        aria-hidden="true"
                      />
                      <span>
                        {step?.stepNumber ?? index + 1}. {stage.label}
                        {step?.state === 'RUNNING' && stage.id === 'UPLOAD_IPK' && (
                          <span className="ltr-isolate" dir="ltr">
                            {' '}— {step.percent}%
                          </span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>
              {installMessage && (
                <p className={`text-xs ${installSuccess ? 'text-[#10B981]' : 'text-[#CBD5D2]'}`}>
                  {installMessage}
                </p>
              )}
              {installError && <p className="text-xs text-red-300">{installError}</p>}
            </div>
          )}
        </section>
      )}

      {/* Honest TV Receiver Pairing Card */}
      <section className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/icon_verified_shield_transparent_512_bf781b9d.png"
              alt="حالة ربط التلفاز"
              className="w-9 h-9 object-contain shrink-0"
            />
            <div>
              <h2 className="text-base font-bold text-[#FFFFFF]">
                {pairedTv.tvConnected && pairedTv.roomCode
                  ? `متصل فعلياً — شاشة #${pairedTv.roomCode}`
                  : 'بانتظار اقتران فعلي مع شاشة LG'}
              </h2>
              <p className="text-xs text-[#CBD5D2]">
                {pairedTv.tvConnected
                  ? 'يوجد اتصال نشط يستقبل الترجمة العربية مباشرة.'
                  : 'لا تفتح روابط ais-dev الخاصة على التلفاز؛ استخدم تطبيق .ipk أو رابط Vercel العام.'}
              </p>
            </div>
          </div>

          <a
            href="/?mode=tv"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/20 hover:border-[#10B981] text-[#FFFFFF]"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>معاينة شاشة المستقبل الخفيفة</span>
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <button
            type="button"
            onClick={onOpenQrScanner}
            className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold rounded-[8px] bg-[#10B981] hover:bg-[#059669] text-[#0B0F0E] hover:text-[#FFFFFF] transition-colors cursor-pointer"
          >
            <Camera className="w-4 h-4" aria-hidden="true" />
            <span>مسح رمز QR من شاشة LG</span>
          </button>

          {pairedTv.tvConnected ? (
            <button
              type="button"
              onClick={onDisconnectPair}
              className="min-h-[48px] inline-flex items-center justify-center gap-2 px-4 text-sm font-semibold rounded-[8px] bg-[#0B0F0E] border border-red-500/40 text-red-300 cursor-pointer"
            >
              <Link2Off className="w-4 h-4" aria-hidden="true" />
              <span>فصل الاتصال الحالي</span>
            </button>
          ) : (
            <form onSubmit={handleManualJoin} className="flex gap-2">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                dir="ltr"
                value={manualCode}
                onChange={(e) => {
                  setManualCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                  setCodeError(null);
                }}
                placeholder="رمز 6 أرقام"
                className="flex-1 min-w-0 min-h-[48px] px-3 text-center text-base font-bold tracking-[0.2em] tabular-nums rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/20 focus:border-[#10B981] focus:outline-none text-[#FFFFFF]"
              />
              <button
                type="submit"
                className="min-h-[48px] px-5 text-sm font-semibold rounded-[8px] bg-[#059669] hover:bg-[#10B981] text-[#FFFFFF] hover:text-[#0B0F0E] transition-colors cursor-pointer shrink-0"
              >
                ربط
              </button>
            </form>
          )}
        </div>

        {(codeError || pairedTv.error) && (
          <p className="text-xs text-red-300">{codeError || pairedTv.error}</p>
        )}
      </section>

      {/* Real webOS TV CLI Packaging & Developer Mode Guide */}
      {!nativeAndroid && (
      <section className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-bold text-[#FFFFFF]">
            أوامر التغليف والتثبيت الفعلية (webOS TV CLI)
          </h2>
          <button
            type="button"
            onClick={() => void handleCopyCli()}
            className="min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/20 hover:border-[#10B981] text-[#FFFFFF] cursor-pointer"
          >
            <Copy className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{copied ? 'تم النسخ' : 'نسخ الأوامر'}</span>
          </button>
        </div>

        <pre
          dir="ltr"
          className="p-4 rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/15 text-xs font-mono text-[#CBD5D2] overflow-x-auto leading-relaxed"
        >
          {CLI_COMMANDS}
        </pre>

        <ol className="text-xs text-[#CBD5D2] list-decimal list-inside space-y-1.5 leading-relaxed">
          <li>ثبّت تطبيق <strong className="text-[#FFFFFF]">Developer Mode</strong> على شاشة LG وسجّل الدخول بحساب LG Developer مجاني.</li>
          <li>فعّل <strong className="text-[#FFFFFF]">Dev Mode Status</strong> ثم فعّل <strong className="text-[#FFFFFF]">Key Server</strong> لنسخ عنوان IP وPassphrase.</li>
          <li>لا تنسَ الضغط على <strong className="text-[#FFFFFF]">Extend Session</strong> داخل Developer Mode قبل انتهاء المهلة حتى لا يُحذف التطبيق تلقائياً.</li>
        </ol>
      </section>
      )}
    </div>
  );
};
