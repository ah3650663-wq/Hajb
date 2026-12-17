import React, { useCallback, useEffect, useState } from 'react';
import {
  Cast,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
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
} from '../types';
import {
  discoverNearbyTvs,
  generateLocalBridgeScript,
  triggerBrowserCastPicker,
} from '../utils/lgWebosClient';

interface TvPairingViewProps {
  devices: TvDevice[];
  activeDeviceId: string;
  connectionStatus: LgConnectionStatus;
  connectionDetail: string;
  onSelectDevice: (id: string) => void;
  onPairDiscoveredTv: (discovered: DiscoveredTv, mode: ConnectionMode) => void;
  onAddManualDevice: (device: Omit<TvDevice, 'id'>) => void;
  onDeleteDevice: (id: string) => void;
  onReconnect: (device: TvDevice) => void;
  onRunQuickTest: () => void;
}

const PLATFORM_LABELS: Record<DiscoveredTv['platform'], string> = {
  lg_webos: 'LG webOS (إطفاء اللوحة بدون تغيير المنفذ)',
  android_overlay: 'Android TV Overlay (صورة + ترجمة بدون قطع)',
  cast: 'Google Cast (بث الشاشات القريبة)',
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
  onRunQuickTest,
}) => {
  const activeDevice = devices.find((d) => d.id === activeDeviceId) ?? devices[0];

  const [scanning, setScanning] = useState(false);
  const [discovered, setDiscovered] = useState<DiscoveredTv[]>([]);
  const [usedLanScan, setUsedLanScan] = useState(false);
  const [castNotice, setCastNotice] = useState<string | null>(null);

  const [showAdvanced, setShowAdvanced] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualIp, setManualIp] = useState('192.168.1.50');
  const [manualMode, setManualMode] = useState<ConnectionMode>('local_bridge');

  const runScan = useCallback(async () => {
    setScanning(true);
    const { tvs, usedLanScan: isLan } = await discoverNearbyTvs(activeDevice.bridgeUrl);
    setDiscovered(tvs);
    setUsedLanScan(isLan);
    setScanning(false);
  }, [activeDevice.bridgeUrl]);

  useEffect(() => {
    runScan();
  }, [runScan]);

  const handleCastPicker = async () => {
    const res = await triggerBrowserCastPicker();
    setCastNotice(res.message);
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
    if (!manualName.trim()) return;
    onAddManualDevice({
      name: manualName.trim(),
      room: 'الصالة',
      model: 'LG webOS TV',
      platform: 'lg_webos',
      ip: manualIp.trim() || '192.168.1.50',
      port: 3000,
      useTls: false,
      clientKey: '',
      mode: manualMode,
      bridgeUrl: 'http://localhost:3456',
      supportsZeroCut: true,
      supportsOverlayImage: false,
      supportsLiveSubtitles: false,
    });
    setManualName('');
    setShowAdvanced(false);
  };

  return (
    <div className="space-y-6">
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-neutral-200 dark:border-neutral-800">
          <div>
            <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
              الربط التلقائي للشاشات القريبة
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
              يبحث التطبيق عن كل الشاشات الذكية القريبة من جوالك على الواي فاي أو عبر خاصية Cast بدون كتابة أي IP.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleCastPicker}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-xl border border-neutral-300 dark:border-neutral-800 text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap"
            >
              <Cast className="w-4 h-4" aria-hidden="true" />
              <span>ربط عبر Cast</span>
            </button>

            <button
              type="button"
              onClick={runScan}
              disabled={scanning}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-medium bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-xl transition-colors whitespace-nowrap"
            >
              <Radar className="w-4 h-4" aria-hidden="true" />
              <span>{scanning ? 'جاري البحث...' : 'بحث عن الشاشات القريبة'}</span>
            </button>
          </div>
        </div>

        {castNotice && (
          <div className="p-3 rounded-xl bg-neutral-100 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 text-xs text-neutral-700 dark:text-neutral-300">
            {castNotice}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
          <span>
            نطاق المسح:{' '}
            <strong className="text-neutral-800 dark:text-neutral-200">
              {usedLanScan
                ? 'الشبكة المحلية الحقيقية (SSDP / Wi-Fi)'
                : 'الشاشات القريبة للمعاينة (شغّل جسر الواي فاي للبحث الفعلي في المنزل)'}
            </strong>
          </span>
          <button
            type="button"
            onClick={handleDownloadBridge}
            className="inline-flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium hover:underline"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>تنزيل أداة الاكتشاف التلقائي (hajb-lg-bridge.mjs)</span>
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {discovered.map((tv) => {
            const alreadyPaired = devices.some(
              (d) => d.ip === tv.ip && d.platform === tv.platform
            );
            return (
              <div
                key={tv.id}
                className="p-4 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50/70 dark:bg-[#070708] flex flex-col justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                    <span>{tv.room}</span>
                    <span>الإشارة: {tv.signalStrength}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                    {tv.name}
                  </h3>
                  <p className="text-xs text-neutral-600 dark:text-neutral-400 leading-relaxed">
                    {PLATFORM_LABELS[tv.platform]}
                  </p>
                  <div className="text-[11px] font-mono text-neutral-500 dark:text-neutral-500 pt-1">
                    {tv.model} · {tv.ip}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onPairDiscoveredTv(
                      tv,
                      usedLanScan ? 'local_bridge' : 'simulator'
                    )
                  }
                  className={`w-full min-h-[42px] px-3 py-2 text-xs font-medium rounded-xl transition-colors whitespace-nowrap ${
                    alreadyPaired
                      ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900'
                      : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
                >
                  {alreadyPaired ? 'تحديد كشاشة نشطة' : 'ربط تلقائي'}
                </button>
              </div>
            );
          })}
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
                        {device.room} · {device.supportsOverlayImage ? 'صورة + ترجمة' : 'سواد فوري'}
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
                {activeDevice.supportsOverlayImage
                  ? 'تدعم عرض صورة الحجب والترجمة المباشرة بدون تغيير منفذ السوني.'
                  : 'تدعم إعتام شاشة LG فوراً بدون قطع الصوت أو تغيير المنفذ.'}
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
              <span>إضافة يدوية متقدمة (في حال حجب الشبكة للاكتشاف التلقائي)</span>
              {showAdvanced ? (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              )}
            </button>

            {showAdvanced && (
              <form
                onSubmit={handleCreateManual}
                className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3 items-end"
              >
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    اسم الشاشة
                  </label>
                  <input
                    type="text"
                    value={manualName}
                    onChange={(e) => setManualName(e.target.value)}
                    placeholder="شاشة الغرفة"
                    className="w-full px-3 py-2 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-neutral-700 dark:text-neutral-300 mb-1">
                    عنوان IP
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={manualIp}
                    onChange={(e) => setManualIp(e.target.value)}
                    className="w-full px-3 py-2 text-xs font-mono bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100"
                  />
                </div>
                <div className="flex gap-2">
                  <select
                    value={manualMode}
                    onChange={(e) => setManualMode(e.target.value as ConnectionMode)}
                    className="flex-1 px-2.5 py-2 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-lg text-neutral-900 dark:text-neutral-100"
                  >
                    <option value="local_bridge">جسر محلي</option>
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
              </form>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
