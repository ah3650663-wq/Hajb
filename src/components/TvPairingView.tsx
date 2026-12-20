import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Cast,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  Radar,
  RefreshCw,
  Trash2,
  Tv,
  Wifi,
} from 'lucide-react';
import {
  ConnectionMode,
  DiscoveredTv,
  LgConnectionStatus,
  TvDevice,
  TvPlatform,
} from '../types';
import {
  discoverNearbyTvs,
  DiscoveryResult,
  generateLocalBridgeScript,
  PREVIEW_NEARBY_TVS,
  triggerBrowserCastPicker,
} from '../utils/lgWebosClient';
import { isRunningInIframe } from '../utils/castClient';

interface TvPairingViewProps {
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

const PLATFORM_LABELS: Record<TvPlatform, string> = {
  lg_webos: 'LG webOS (إعتام فوري بدون تغيير المنفذ)',
  android_overlay: 'Android TV / Google TV (صورة + ترجمة)',
  cast: 'Google Cast (بث غطاء الحجب مباشرة)',
};

const MODE_LABELS: Record<ConnectionMode, string> = {
  simulator: 'معاينة تجريبية',
  cast_sdk: 'Google Cast مباشر',
  server_lan: 'خادم الشبكة المحلية',
  local_bridge: 'جسر الواي فاي المحلي',
  direct_ws: 'Wi-Fi مباشر (WebSocket)',
};

export const TvPairingView: React.FC<TvPairingViewProps> = ({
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
  const activeDevice = devices.find((d) => d.id === activeDeviceId) ?? devices[0];

  const [bridgeUrl, setBridgeUrl] = useState(
    activeDevice.bridgeUrl || 'http://localhost:3456'
  );
  const [scanning, setScanning] = useState(false);
  const [discovery, setDiscovery] = useState<DiscoveryResult>({
    tvs: [],
    bridgeReachable: false,
    serverIsPrivateLan: false,
    lanInterfaces: [],
  });
  const [castNotice, setCastNotice] = useState<{
    message: string;
    blockedInIframe?: boolean;
    ok?: boolean;
  } | null>(null);
  const [castBusy, setCastBusy] = useState(false);

  const [showPreviewDevices, setShowPreviewDevices] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualIp, setManualIp] = useState('192.168.1.50');
  const [manualPort, setManualPort] = useState(3000);
  const [manualPlatform, setManualPlatform] = useState<TvPlatform>('lg_webos');
  const [manualMode, setManualMode] = useState<ConnectionMode>('local_bridge');
  const [manualError, setManualError] = useState<string | null>(null);

  const inIframe = typeof window !== 'undefined' ? isRunningInIframe() : false;

  useEffect(() => {
    setBridgeUrl(activeDevice.bridgeUrl || 'http://localhost:3456');
  }, [activeDevice.id, activeDevice.bridgeUrl]);

  const runScan = useCallback(
    async (probeBridge = false) => {
      setScanning(true);
      const result = await discoverNearbyTvs(bridgeUrl, probeBridge);
      setDiscovery(result);
      setScanning(false);
    },
    [bridgeUrl]
  );

  useEffect(() => {
    const hasBridgeDevice = devices.some((d) => d.mode === 'local_bridge');
    void runScan(hasBridgeDevice);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCastPicker = async () => {
    setCastBusy(true);
    const res = await triggerBrowserCastPicker();
    setCastBusy(false);
    setCastNotice({
      message: res.message,
      blockedInIframe: res.blockedInIframe,
      ok: res.ok,
    });
    if (res.ok && res.tv) {
      onPairDiscoveredTv(res.tv, 'cast_sdk');
    }
  };

  const handleDownloadBridge = () => {
    const script = generateLocalBridgeScript();
    const blob = new Blob([script], { type: 'text/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hajb-lg-bridge.mjs';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCreateManual = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = manualName.trim();
    const cleanedIp = manualIp.trim();
    if (!cleanedName) {
      setManualError('يرجى كتابة اسم الشاشة أولاً (مثل: شاشة الصالة LG).');
      return;
    }
    if (
      manualMode !== 'simulator' &&
      manualMode !== 'cast_sdk' &&
      !/^(?:[a-zA-Z0-9-]{1,63}\.)*[a-zA-Z0-9-]{1,63}$/.test(cleanedIp)
    ) {
      setManualError('عنوان IP أو المضيف غير صالح (مثال: 192.168.1.50).');
      return;
    }
    setManualError(null);
    const isLg = manualPlatform === 'lg_webos';
    onAddManualDevice({
      name: cleanedName,
      room: 'الصالة',
      model: isLg ? 'LG webOS TV' : manualPlatform === 'cast' ? 'Google Cast' : 'Android TV',
      platform: manualPlatform,
      ip: cleanedIp || '192.168.1.50',
      port: manualPort,
      useTls: manualPort === 3001,
      clientKey: '',
      mode: manualMode,
      bridgeUrl: bridgeUrl.trim() || 'http://localhost:3456',
      supportsZeroCut: isLg,
      supportsOverlayImage: !isLg,
      supportsLiveSubtitles: manualPlatform === 'android_overlay',
    });
    setManualName('');
    setShowAdvanced(false);
  };

  const currentUrl = typeof window !== 'undefined' ? window.location.href : '/';

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              الربط واكتشاف الشاشات القريبة
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              يبحث عبر مسح الشبكة المحلية (SSDP/DIAL)، أو جسر الواي فاي المحلي، أو البث المباشر Google Cast.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void handleCastPicker()}
              disabled={castBusy}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl border border-neutral-300 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 disabled:opacity-60 transition-colors whitespace-nowrap"
            >
              <Cast className="w-4 h-4" aria-hidden="true" />
              <span>{castBusy ? 'جاري فتح Cast...' : 'ربط عبر Cast'}</span>
            </button>

            <button
              type="button"
              onClick={() => void runScan(true)}
              disabled={scanning}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl transition-colors whitespace-nowrap"
            >
              <Radar className="w-4 h-4" aria-hidden="true" />
              <span>{scanning ? 'جاري المسح...' : 'بحث عن الشاشات'}</span>
            </button>
          </div>
        </div>

        {/* Real Discovery Channel Diagnostics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 space-y-1">
            <div className="font-semibold text-neutral-800 dark:text-neutral-200">
              1. Google Cast (بدون برامج)
            </div>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {inIframe
                ? 'محجوب داخل إطار المعاينة — افتح في تبويب مستقل'
                : 'جاهز عبر Chrome على نفس شبكة الواي فاي'}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 space-y-1">
            <div className="font-semibold text-neutral-800 dark:text-neutral-200">
              2. مسح الشبكة من الخادم (SSDP)
            </div>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {discovery.serverIsPrivateLan
                ? `متصل بالشبكة المحلية (${discovery.lanInterfaces[0]})`
                : 'الخادم يعمل من السحابة — لا يرى واي فاي المنزل مباشرة'}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 space-y-1">
            <div className="font-semibold text-neutral-800 dark:text-neutral-200">
              3. جسر الواي فاي المحلي
            </div>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
              {discovery.bridgeReachable
                ? `متصل على ${bridgeUrl}`
                : 'غير مشغّل حالياً — نزّله لأجهزة LG وواي فاي المنزل'}
            </p>
          </div>
        </div>

        {(inIframe || castNotice) && (
          <div
            className={`p-3.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-xs ${
              castNotice?.ok
                ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
                : 'bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-900 text-amber-900 dark:text-amber-200'
            }`}
          >
            <div className="flex items-start gap-2 min-w-0 flex-1">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {castNotice?.message ||
                  'أنت تشغّل التطبيق داخل نافذة المعاينة؛ متصفح Chrome يمنع نافذة Cast داخل الإطارات. افتح الرابط في تبويب مستقل لتفعيل Cast.'}
              </span>
            </div>
            {(inIframe || castNotice?.blockedInIframe) && (
              <a
                href={currentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 font-medium whitespace-nowrap shrink-0"
              >
                <span>فتح في تبويب مستقل</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
          <span>
            الشاشات المكتشفة فعلياً:{' '}
            <strong className="text-neutral-800 dark:text-neutral-200 tabular-nums">
              {discovery.tvs.length}
            </strong>
          </span>
          <button
            type="button"
            onClick={handleDownloadBridge}
            className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium hover:underline"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>تنزيل أداة الواي فاي المحدثة (hajb-lg-bridge.mjs)</span>
          </button>
        </div>

        {/* Real Discovered TVs */}
        {discovery.tvs.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {discovery.tvs.map((tv) => {
              const targetMode: ConnectionMode =
                tv.source === 'server_lan' ? 'server_lan' : 'local_bridge';
              const alreadyPaired = devices.some(
                (d) => d.ip === tv.ip && d.platform === tv.platform && d.mode === targetMode
              );
              return (
                <div
                  key={tv.id}
                  className="p-4 rounded-xl border border-emerald-500/40 bg-emerald-50/30 dark:bg-[#070708] flex flex-col justify-between gap-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs text-emerald-700 dark:text-emerald-400">
                      <span>{tv.room}</span>
                      <span>الإشارة: {tv.signalStrength}</span>
                    </div>
                    <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                      {tv.name}
                    </h3>
                    <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                      {PLATFORM_LABELS[tv.platform]}
                    </p>
                    <div className="text-[11px] font-mono text-neutral-500 pt-1">
                      {tv.model} · {tv.ip}:{tv.port}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onPairDiscoveredTv(tv, targetMode, bridgeUrl)}
                    className={`w-full min-h-[42px] px-3 py-2 text-xs font-medium rounded-xl transition-colors whitespace-nowrap ${
                      alreadyPaired
                        ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                        : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                    }`}
                  >
                    {alreadyPaired ? 'تحديد كشاشة نشطة' : 'ربط هذه الشاشة'}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-5 rounded-xl border border-dashed border-neutral-300 dark:border-neutral-800 bg-neutral-50/60 dark:bg-[#070708] text-center space-y-2.5">
            <p className="text-xs font-medium text-neutral-800 dark:text-neutral-200">
              لم يتم العثور على شاشات على نفس الشبكة بعد
            </p>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 max-w-xl mx-auto leading-relaxed">
              لأسباب أمان المتصفحات السحابية، لا يمكن لموقع منشور على الإنترنت مسح عنوان <span className="font-mono">192.168.x.x</span> مباشرة بدون فتح <span className="font-semibold">ربط عبر Cast</span> في تبويب Chrome مستقل، أو تشغيل أداة <span className="font-mono">hajb-lg-bridge.mjs</span> على أي جهاز في بيتك.
            </p>
          </div>
        )}

        {/* Secondary Collapsible Preview Devices */}
        <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800">
          <button
            type="button"
            onClick={() => setShowPreviewDevices((v) => !v)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-200"
          >
            <span>أجهزة معاينة تجريبية (لاختبار الأزرار بدون تلفزيون)</span>
            {showPreviewDevices ? (
              <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
            )}
          </button>

          {showPreviewDevices && (
            <div className="mt-3 grid grid-cols-1 md:grid-cols-3 gap-3">
              {PREVIEW_NEARBY_TVS.map((tv) => (
                <div
                  key={tv.id}
                  className="p-3.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#070708] flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                      {tv.name}
                    </div>
                    <div className="text-[11px] text-neutral-500 dark:text-neutral-400">
                      {PLATFORM_LABELS[tv.platform]}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onPairDiscoveredTv(tv, 'simulator')}
                    className="w-full min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-xl border border-neutral-300 dark:border-neutral-700 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900"
                  >
                    تجربة في وضع المحاكاة
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <section className="lg:col-span-5 bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100 pb-3 border-b border-neutral-200 dark:border-neutral-800">
            الشاشات المربوطة حالياً
          </h3>

          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {devices.map((device) => {
              const isSelected = device.id === activeDevice.id;
              return (
                <div
                  key={device.id}
                  className="py-3 flex items-center justify-between gap-2"
                >
                  <button
                    type="button"
                    onClick={() => onSelectDevice(device.id)}
                    className="flex-1 text-right min-w-0 min-h-[44px] flex items-center gap-3"
                  >
                    <div
                      className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        isSelected
                          ? 'bg-emerald-600 text-white'
                          : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-500 dark:text-neutral-400'
                      }`}
                    >
                      <Tv className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-neutral-900 dark:text-neutral-100 truncate">
                        {device.name}
                      </div>
                      <div className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
                        {MODE_LABELS[device.mode]} · {device.room}
                      </div>
                    </div>
                  </button>

                  {devices.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onDeleteDevice(device.id)}
                      aria-label={`إزالة ${device.name}`}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-neutral-400 hover:text-red-500 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-7 bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
            <div>
              <h3 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                حالة الشاشة النشطة: {activeDevice.name}
              </h3>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                {MODE_LABELS[activeDevice.mode]} · {activeDevice.ip}:{activeDevice.port}
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onRunQuickTest}
                className="min-h-[42px] px-3.5 py-2 text-xs font-medium rounded-xl border border-neutral-300 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap"
              >
                اختبار الحجب (ثانيتان)
              </button>
              <button
                type="button"
                onClick={() => onReconnect(activeDevice)}
                className="min-h-[42px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-colors whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>تحديث الاتصال</span>
              </button>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-neutral-50 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 flex items-center gap-3 text-xs">
            {connectionStatus === 'connected' || connectionStatus === 'simulator' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
            ) : (
              <Wifi className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
            )}
            <span className="text-neutral-700 dark:text-neutral-300">{connectionDetail}</span>
          </div>

          <div className="pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <button
              type="button"
              onClick={() => setShowAdvanced((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-200"
            >
              <span>إضافة يدوية وإعدادات الجسر المتقدمة (IP / TLS / Bridge URL)</span>
              {showAdvanced ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>

            {showAdvanced && (
              <form
                onSubmit={handleCreateManual}
                className="mt-4 space-y-3"
              >
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      اسم الشاشة
                    </label>
                    <input
                      type="text"
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="شاشة الصالة LG"
                      className="w-full px-3 py-2 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      عنوان IP للشاشة
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={manualIp}
                      onChange={(e) => setManualIp(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      المنفذ (3000 أو 3001 TLS)
                    </label>
                    <select
                      value={manualPort}
                      onChange={(e) => setManualPort(Number(e.target.value))}
                      className="w-full px-2.5 py-2 text-xs font-mono bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100"
                    >
                      <option value={3000}>3000 (LG ws)</option>
                      <option value={3001}>3001 (LG wss مشفر)</option>
                      <option value={8765}>8765 (Android TV)</option>
                      <option value={8009}>8009 (Cast)</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      النظام
                    </label>
                    <select
                      value={manualPlatform}
                      onChange={(e) => {
                        const nextPlatform = e.target.value as TvPlatform;
                        setManualPlatform(nextPlatform);
                        if (nextPlatform === 'lg_webos') {
                          setManualPort(3000);
                        } else if (nextPlatform === 'android_overlay') {
                          setManualPort(8765);
                        } else {
                          setManualPort(8009);
                        }
                      }}
                      className="w-full px-2.5 py-2 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100"
                    >
                      <option value="lg_webos">LG webOS</option>
                      <option value="android_overlay">Android TV</option>
                      <option value="cast">Google Cast</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                      رابط جسر الواي فاي
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        dir="ltr"
                        value={bridgeUrl}
                        onChange={(e) => setBridgeUrl(e.target.value)}
                        className="flex-1 min-w-0 px-3 py-2 text-xs font-mono bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100"
                      />
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateDevice({
                            ...activeDevice,
                            bridgeUrl: bridgeUrl.trim() || 'http://localhost:3456',
                          })
                        }
                        className="px-2.5 py-2 text-[11px] font-medium rounded-lg border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 whitespace-nowrap"
                      >
                        حفظ للجهاز
                      </button>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <select
                      value={manualMode}
                      onChange={(e) => setManualMode(e.target.value as ConnectionMode)}
                      className="flex-1 px-2.5 py-2 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100"
                    >
                      <option value="local_bridge">جسر محلي</option>
                      <option value="server_lan">خادم الشبكة</option>
                      <option value="direct_ws">Wi-Fi مباشر</option>
                      <option value="simulator">محاكاة</option>
                    </select>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg whitespace-nowrap"
                    >
                      إضافة
                    </button>
                  </div>
                </div>

                {manualError && (
                  <p className="text-xs text-red-600 dark:text-red-400">{manualError}</p>
                )}
              </form>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
