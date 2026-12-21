import React, { useMemo, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Link2Off,
  Package,
  QrCode,
  Shield,
  Terminal,
  Tv,
  Wifi,
} from 'lucide-react';
import {
  ConnectionMode,
  DiscoveredTv,
  LgConnectionStatus,
  PairedTvState,
  TvDevice,
  TvOsInstallTarget,
} from '../types';
import {
  buildLgAppInfoJson,
  buildLgDeployScript,
  buildLgIndexHtml,
  buildSamsungTizenConfigXml,
  downloadTextFile,
} from '../utils/tvInstallScripts';
import { TvPairingView } from './TvPairingView';
import { PWAInstallButton } from './PWAInstallButton';
import { downloadAndroidApkProjectZip } from '../utils/androidApkBuilder';
import { apiFetch } from '../utils/apiClient';

interface TvAppHubViewProps {
  pairedTv: PairedTvState;
  onOpenQrScanner: () => void;
  onJoinRoomCode: (code: string) => void;
  onDisconnectPair: () => void;
  // Props forwarded to collapsible legacy TvPairingView (LG bridge / SSDP / Cast)
  devices: TvDevice[];
  activeDeviceId: string;
  connectionStatus: LgConnectionStatus;
  connectionDetail: string;
  onSelectDevice: (id: string) => void;
  onPairDiscoveredTv: (
    discovered: DiscoveredTv,
    mode: ConnectionMode,
    bridgeUrl?: string
  ) => void;
  onAddManualDevice: (device: Omit<TvDevice, 'id'>) => void;
  onDeleteDevice: (id: string) => void;
  onReconnect: (device: TvDevice) => void;
  onUpdateDevice: (device: TvDevice) => void;
  onRunQuickTest: () => void;
}

const TV_OS_OPTIONS: { id: TvOsInstallTarget; label: string; subtitle: string }[] = [
  { id: 'android_tv', label: 'Android TV / Google TV', subtitle: 'تثبيت مباشر عبر Downloader' },
  { id: 'lg_webos', label: 'LG webOS', subtitle: 'وضع المطور (IP + Passphrase)' },
  { id: 'samsung_tizen', label: 'Samsung Tizen', subtitle: 'حزمة config.xml للمطورين' },
  { id: 'browser', label: 'متصفح أي تلفاز', subtitle: 'تشغيل فوري بدون تثبيت' },
];

export const TvAppHubView: React.FC<TvAppHubViewProps> = ({
  pairedTv,
  onOpenQrScanner,
  onJoinRoomCode,
  onDisconnectPair,
  devices,
  activeDeviceId,
  connectionStatus,
  connectionDetail,
  onSelectDevice,
  onPairDiscoveredTv,
  onAddManualDevice,
  onDeleteDevice,
  onReconnect,
  onUpdateDevice,
  onRunQuickTest,
}) => {
  const [selectedOs, setSelectedOs] = useState<TvOsInstallTarget>('android_tv');
  const [manualCode, setManualCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);

  // LG Developer Mode check state
  const [lgIp, setLgIp] = useState('192.168.1.45');
  const [lgPassphrase, setLgPassphrase] = useState('');
  const [lgChecking, setLgChecking] = useState(false);
  const [lgResult, setLgResult] = useState<{
    ok: boolean;
    message: string;
    isCloudServer?: boolean;
  } | null>(null);

  const [showLegacyBridge, setShowLegacyBridge] = useState(false);

  const receiverUrl = useMemo(() => {
    if (typeof window === 'undefined') return 'https://yallaarabi.app/?mode=tv';
    return `${window.location.origin}/?mode=tv`;
  }, []);

  const handleManualJoin = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setCodeError('أدخل الرمز المكوّن من 6 أرقام الظاهر على شاشة التلفاز.');
      return;
    }
    setCodeError(null);
    onJoinRoomCode(cleaned);
    setManualCode('');
  };

  const handleLgDevCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    setLgChecking(true);
    setLgResult(null);
    try {
      const res = await apiFetch('/api/tv/lg-dev-check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ip: lgIp.trim(), passphrase: lgPassphrase.trim() }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
        isCloudServer?: boolean;
      };
      if (!res.ok) {
        setLgResult({
          ok: false,
          message: data.error || data.message || 'تعذر التحقق من بيانات شاشة LG.',
        });
      } else {
        setLgResult({
          ok: Boolean(data.ok),
          message: data.message || 'تم فحص بيانات وضع المطور.',
          isCloudServer: data.isCloudServer,
        });
      }
    } catch {
      setLgResult({
        ok: false,
        message: 'تعذر الوصول إلى نقطة الفحص. يمكنك تنزيل ملف التثبيت المحلي مباشرة.',
      });
    } finally {
      setLgChecking(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
          تطبيق التلفاز وربط QR
        </h1>
        <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
          اختر نظام شاشتك لتثبيت أو فتح مستقبل «يلا عربي للتلفاز»، ثم امسح رمز QR من جوالك لربط الشاشة فوراً.
        </p>
      </div>

      {/* Top Real-Time QR Pairing Card */}
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <QrCode className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
                {pairedTv.tvConnected && pairedTv.roomCode
                  ? `الشاشة مرتبطة الآن — غرفة #${pairedTv.roomCode}`
                  : 'ربط جوالك بشاشة التلفاز'}
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                {pairedTv.tvConnected
                  ? 'كل ترجمة حية وضغطة «حجب فوري» تنتقل مباشرة لشاشة التلفاز.'
                  : 'افتح وضع التلفاز على الشاشة، ثم امسح الرمز الظاهر بالكاميرا أو أدخل الأرقام الستة.'}
              </p>
            </div>
          </div>

          <a
            href={receiverUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>افتح شاشة التلفاز للتجربة</span>
          </a>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
          <button
            type="button"
            onClick={onOpenQrScanner}
            className="min-h-[52px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
          >
            <Camera className="w-5 h-5" aria-hidden="true" />
            <span>امسح رمز QR من التلفاز</span>
          </button>

          {pairedTv.tvConnected ? (
            <button
              type="button"
              onClick={onDisconnectPair}
              className="min-h-[52px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-medium rounded-xl border border-red-500/30 bg-red-500/10 text-red-600 dark:text-red-400 hover:bg-red-500/20 cursor-pointer"
            >
              <Link2Off className="w-4 h-4" aria-hidden="true" />
              <span>فصل الارتباط الحالي</span>
            </button>
          ) : (
            <form onSubmit={handleManualJoin} className="flex gap-2 min-w-0">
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
                className="flex-1 min-w-0 min-h-[52px] px-3 text-center text-base font-semibold tracking-[0.2em] tabular-nums bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
              />
              <button
                type="submit"
                className="min-h-[52px] px-5 text-xs font-semibold rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 shrink-0 cursor-pointer"
              >
                ربط
              </button>
            </form>
          )}
        </div>

        {(codeError || pairedTv.error) && (
          <p className="text-xs text-red-600 dark:text-red-400">
            {codeError || pairedTv.error}
          </p>
        )}
      </section>

      {/* TV OS Installer / Activation Selector */}
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex items-center gap-2">
          <Tv className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
            ثبّت تطبيق التلفاز حسب نظام شاشتك
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {TV_OS_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setSelectedOs(opt.id)}
              className={`p-3.5 rounded-xl border text-right space-y-1 transition-colors cursor-pointer ${
                selectedOs === opt.id
                  ? 'bg-emerald-500/10 border-emerald-500 text-neutral-900 dark:text-white'
                  : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
              }`}
            >
              <div className="text-xs font-bold">{opt.label}</div>
              <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                {opt.subtitle}
              </div>
            </button>
          ))}
        </div>

        {/* Android TV / Google TV */}
        {selectedOs === 'android_tv' && (
          <div className="p-4 sm:p-5 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 space-y-3 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
              تفعيل على Android TV / Google TV (مجاني بالكامل)
            </h3>
            <ol className="list-decimal list-inside space-y-1.5">
              <li>على التلفاز ثبّت تطبيق <strong>Downloader</strong> المجاني من المتجر.</li>
              <li>افتح الرابط المباشر لمستقبل «يلا عربي» بالأسفل أو ثبّت التطبيق كـ PWA عبر متصفح التلفاز.</li>
              <li>بعد الفتح سيظهر لك رمز QR خاص بالتلفاز — امسحه من الزر بالأعلى.</li>
            </ol>
            <div className="p-3 rounded-lg bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 font-mono text-[11px] text-left break-all" dir="ltr">
              {receiverUrl}&overlay=1
            </div>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              يفتح هذا الرابط خلفية شفافة لعرض الترجمة العربية مباشرة فوق الشاشة (متوافق مع Android TV Overlay وأجهزة البث/Capture Card).
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() => void downloadAndroidApkProjectZip()}
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
              >
                <Package className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تنزيل حزمة بناء APK (مع الأذونات)</span>
              </button>
              <button
                type="button"
                onClick={() => navigator.clipboard?.writeText(`${receiverUrl}&overlay=1`)}
                className="min-h-[38px] px-3.5 text-xs font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
              >
                نسخ رابط الطبقة الشفافة
              </button>
              <a
                href={`${receiverUrl}&overlay=1`}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-lg bg-emerald-600 text-white"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تشغيل Overlay الشاشة</span>
              </a>
            </div>
          </div>
        )}

        {/* LG webOS Developer Mode */}
        {selectedOs === 'lg_webos' && (
          <div className="p-4 sm:p-5 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 space-y-4">
            <div className="space-y-1 text-xs leading-relaxed text-neutral-600 dark:text-neutral-300">
              <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
                تثبيت على شاشة LG webOS عبر وضع المطور
              </h3>
              <p>
                فعّل تطبيق <strong>Developer Mode</strong> على شاشة LG وشغّل <strong>Key Server</strong>، ثم أدخل عنوان IP وPassphrase الظاهرين على الشاشة.
              </p>
            </div>

            <form onSubmit={handleLgDevCheck} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <input
                type="text"
                dir="ltr"
                value={lgIp}
                onChange={(e) => setLgIp(e.target.value)}
                placeholder="TV IP (192.168.1.45)"
                className="min-h-[42px] px-3 text-xs bg-white dark:bg-[#0c0c0e] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
              />
              <input
                type="text"
                dir="ltr"
                value={lgPassphrase}
                onChange={(e) => setLgPassphrase(e.target.value)}
                placeholder="Passphrase"
                className="min-h-[42px] px-3 text-xs bg-white dark:bg-[#0c0c0e] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={lgChecking}
                className="min-h-[42px] px-4 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white cursor-pointer"
              >
                {lgChecking ? 'جاري الفحص...' : 'فحص اتصال وضع المطور'}
              </button>
            </form>

            {lgResult && (
              <div
                className={`p-3 rounded-xl border text-xs leading-relaxed ${
                  lgResult.ok && !lgResult.isCloudServer
                    ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
                }`}
              >
                {lgResult.message}
              </div>
            )}

            <div className="flex flex-wrap gap-2 pt-1">
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    'yalla-arabi-lg-deploy.mjs',
                    buildLgDeployScript(lgIp.trim(), lgPassphrase.trim(), receiverUrl),
                    'text/javascript;charset=utf-8'
                  )
                }
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 cursor-pointer"
              >
                <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تنزيل أداة التثبيت (.mjs)</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    'appinfo.json',
                    buildLgAppInfoJson(receiverUrl),
                    'application/json;charset=utf-8'
                  )
                }
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium rounded-xl border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>appinfo.json</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  downloadTextFile(
                    'index.html',
                    buildLgIndexHtml(receiverUrl),
                    'text/html;charset=utf-8'
                  )
                }
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium rounded-xl border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" aria-hidden="true" />
                <span>index.html</span>
              </button>
            </div>
          </div>
        )}

        {/* Samsung Tizen */}
        {selectedOs === 'samsung_tizen' && (
          <div className="p-4 sm:p-5 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 space-y-3 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
            <h3 className="text-sm font-semibold text-neutral-900 dark:text-white">
              حزمة Samsung Tizen (وضع المطور)
            </h3>
            <p>
              نزّل ملف <code className="font-mono">config.xml</code> وأضفه لمشروع Web App داخل Tizen Studio لتثبيت مستقبل «يلا عربي» على شاشة سامسونج وعرض رمز QR الخاص بها.
            </p>
            <button
              type="button"
              onClick={() =>
                downloadTextFile(
                  'config.xml',
                  buildSamsungTizenConfigXml(receiverUrl),
                  'application/xml;charset=utf-8'
                )
              }
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 text-xs font-semibold rounded-xl bg-emerald-600 text-white cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تنزيل config.xml</span>
            </button>
          </div>
        )}

        {/* Smart TV Browser */}
        {selectedOs === 'browser' && (
          <div className="p-4 sm:p-5 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 space-y-3 text-xs leading-relaxed text-neutral-700 dark:text-neutral-300">
            <div className="flex items-center gap-2 text-emerald-600 dark:text-emerald-400 font-semibold">
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              <span>أسرع طريقة بدون تثبيت</span>
            </div>
            <p>
              افتح الرابط التالي من متصفح أي تلفاز ذكي (Samsung، LG، Hisense، TCL، Sony) وسيظهر لك رمز QR مباشرة لربط جوالك.
            </p>
            <div className="p-3 rounded-lg bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 font-mono text-[11px] text-left break-all" dir="ltr">
              {receiverUrl}
            </div>
            <a
              href={receiverUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[40px] inline-flex items-center gap-1.5 px-4 text-xs font-semibold rounded-xl bg-emerald-600 text-white"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تشغيل مستقبل التلفاز الآن</span>
            </a>
          </div>
        )}
      </section>

      {/* Phone App Install Transparency Card (Free PWA / APK vs Paid App Store) */}
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
              تثبيت «يلا عربي» على الجوال (مجاني 100%)
            </h2>
          </div>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed max-w-2xl">
            يثبّت «يلا عربي» فوراً ومجاناً كتطبيق مستقل (PWA) عبر Chrome على أندرويد أو Safari على آيفون بدون أي متجر أو رسوم. أما النشر الرسمي على Apple App Store فيتطلب 99$ سنوياً وGoogle Play 25$ مرة واحدة.
          </p>
        </div>
        <div className="shrink-0">
          <PWAInstallButton />
        </div>
      </section>

      {/* Collapsible Legacy Local Wi-Fi Bridge / SSDP / Cast Control */}
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
        <button
          type="button"
          onClick={() => setShowLegacyBridge((v) => !v)}
          className="w-full px-5 py-4 flex items-center justify-between gap-3 text-right cursor-pointer hover:bg-neutral-50 dark:hover:bg-neutral-900/50 transition-colors"
        >
          <div className="flex items-center gap-2.5">
            <Wifi className="w-4 h-4 text-neutral-500" aria-hidden="true" />
            <div>
              <div className="text-sm font-semibold text-neutral-900 dark:text-white">
                ربط متقدم لدرع «حجب» (جسر LG المحلي / SSDP / Google Cast)
              </div>
              <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
                للتحكم المباشر بشاشات LG أو البث عبر Cast بجانب ربط QR.
              </p>
            </div>
          </div>
          {showLegacyBridge ? (
            <ChevronUp className="w-4 h-4 text-neutral-400 shrink-0" aria-hidden="true" />
          ) : (
            <ChevronDown className="w-4 h-4 text-neutral-400 shrink-0" aria-hidden="true" />
          )}
        </button>

        {showLegacyBridge && (
          <div className="p-4 sm:p-5 border-t border-neutral-200 dark:border-neutral-800">
            <TvPairingView
              devices={devices}
              activeDeviceId={activeDeviceId}
              connectionStatus={connectionStatus}
              connectionDetail={connectionDetail}
              onSelectDevice={onSelectDevice}
              onPairDiscoveredTv={onPairDiscoveredTv}
              onAddManualDevice={onAddManualDevice}
              onDeleteDevice={onDeleteDevice}
              onReconnect={onReconnect}
              onUpdateDevice={onUpdateDevice}
              onRunQuickTest={onRunQuickTest}
            />
          </div>
        )}
      </section>
    </div>
  );
};
