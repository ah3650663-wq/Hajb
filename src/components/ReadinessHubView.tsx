import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Gamepad2,
  Link2,
  Shield,
  Terminal,
  Tv,
} from 'lucide-react';
import {
  BuiltInRemotePlayConfig,
  ConsolePlatform,
  ControllerShieldCombo,
  HajbSettings,
  PairedTvState,
  RemotePlayChecklist,
} from '../types';
import { LANGUAGE_PACKS } from '../data/languagePacks';
import { COMBO_LABELS, GamepadStatus } from '../hooks/useGamepad';
import {
  buildPsRemoteBridgeScript,
  buildPsRemoteConfigJson,
  buildXboxRemoteBridgeScript,
  buildXboxRemoteConfigJson,
} from '../utils/remotePlayScripts';
import { downloadTextFile } from '../utils/tvInstallScripts';

interface ReadinessHubViewProps {
  settings: HajbSettings;
  onUpdateSettings: (next: HajbSettings) => void;
  pairedTv: PairedTvState;
  gamepad: GamepadStatus;
  onNavigateTab: (tab: 'live' | 'packs' | 'tv' | 'shield') => void;
}

const REMOTE_PLAY_STEPS: Record<
  ConsolePlatform,
  { key: keyof RemotePlayChecklist; title: string; hint: string }[]
> = {
  playstation: [
    {
      key: 'remoteEnabledOnConsole',
      title: 'تفعيل Remote Play داخل PS5 / PS4',
      hint: 'الإعدادات ← النظام ← Remote Play ← تفعيل، دون الحاجة لتطبيق سوني الخارجي.',
    },
    {
      key: 'appInstalled',
      title: 'أخذ رمز الربط (PIN) من 8 أرقام',
      hint: 'من الجهاز: Remote Play ← Link Device ← أدخل الرقم بالأسفل لربط محرك chiaki-ng الداخلي.',
    },
    {
      key: 'controllerPairedBluetooth',
      title: 'ربط DualSense / DualShock عبر البلوتوث',
      hint: 'اضغط Share + زر PS معاً حتى يومض الشريط ثم اقترن مباشرة بالهاتف أو الجهاز.',
    },
    {
      key: 'subtitlesEnabledInGame',
      title: 'تفعيل Subtitles داخل اللعبة',
      hint: 'من إعدادات العرض/الصوت داخل اللعبة ليقرأها التعريب الحي مباشرة فوق البث.',
    },
  ],
  xbox: [
    {
      key: 'remoteEnabledOnConsole',
      title: 'تفعيل Remote features داخل Xbox',
      hint: 'الإعدادات ← الأجهزة والاتصالات ← ميزات Remote ← تفعيل، دون الحاجة لتطبيق Xbox الخارجي.',
    },
    {
      key: 'appInstalled',
      title: 'تجهيز بث WebRTC الداخلي (Greenlight)',
      hint: 'نزّل الجسر المفتوح المصدر بالأسفل ليدخل بث Xbox مباشرة داخل شاشة «يلا عربي».',
    },
    {
      key: 'controllerPairedBluetooth',
      title: 'ربط Xbox Controller عبر البلوتوث',
      hint: 'اضغط زر الاقتران العلوي حتى يومض الشعار ثم اقترن بالهاتف أو الجهاز.',
    },
    {
      key: 'subtitlesEnabledInGame',
      title: 'تفعيل Subtitles داخل اللعبة',
      hint: 'ضروري لقراءة الحوارات محلياً وترجمتها للهجتك بدون أي اشتراك أو تأخير.',
    },
  ],
};

const COMBO_OPTIONS: ControllerShieldCombo[] = ['l3_r3', 'select_start', 'l1_r1', 'none'];

export const ReadinessHubView: React.FC<ReadinessHubViewProps> = ({
  settings,
  onUpdateSettings,
  pairedTv,
  gamepad,
  onNavigateTab,
}) => {
  const activePlatform = settings.activeConsole;
  const checklist = settings.remotePlaySetup[activePlatform];
  const rpConfig = settings.remotePlayConfig[activePlatform];

  const [probing, setProbing] = useState(false);
  const [probeResult, setProbeResult] = useState<{
    ok: boolean;
    reachable?: boolean;
    isCloudServer?: boolean;
    message: string;
  } | null>(null);

  const remoteStepsDone = Object.values(checklist).filter(Boolean).length;
  const remoteReady =
    Boolean(rpConfig.consoleIp.trim()) &&
    (activePlatform === 'xbox' || rpConfig.pairingPin.trim().length === 8 || checklist.appInstalled) &&
    checklist.remoteEnabledOnConsole;

  const activePack =
    LANGUAGE_PACKS.find((p) => p.id === settings.activeDialect) ?? LANGUAGE_PACKS[0];
  const packReady = settings.installedPacks.includes(settings.activeDialect);

  const updateRpConfig = (patch: Partial<BuiltInRemotePlayConfig>) => {
    onUpdateSettings({
      ...settings,
      remotePlayConfig: {
        ...settings.remotePlayConfig,
        [activePlatform]: {
          ...rpConfig,
          ...patch,
        },
      },
    });
  };

  const toggleChecklistItem = (key: keyof RemotePlayChecklist) => {
    onUpdateSettings({
      ...settings,
      remotePlaySetup: {
        ...settings.remotePlaySetup,
        [activePlatform]: {
          ...checklist,
          [key]: !checklist[key],
        },
      },
    });
  };

  const handleProbeConsole = async (e: React.FormEvent) => {
    e.preventDefault();
    setProbing(true);
    setProbeResult(null);
    try {
      const res = await fetch('/api/console/probe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          platform: activePlatform,
          ip: rpConfig.consoleIp.trim(),
          pin: rpConfig.pairingPin.trim(),
        }),
      });
      const data = (await res.json()) as {
        ok?: boolean;
        reachable?: boolean;
        isCloudServer?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok) {
        setProbeResult({
          ok: false,
          message: data.error || 'تعذر التحقق من بيانات جهاز الألعاب.',
        });
      } else {
        setProbeResult({
          ok: Boolean(data.ok),
          reachable: data.reachable,
          isCloudServer: data.isCloudServer,
          message: data.message || 'تم فحص بيانات الاتصال.',
        });
      }
    } catch {
      setProbeResult({
        ok: false,
        message: 'تعذر الاتصال بنقطة الفحص. يمكنك تنزيل الجسر المحلي مباشرة بالأسفل.',
      });
    } finally {
      setProbing(false);
    }
  };

  const preflightItems = [
    {
      id: 'tv',
      label: 'ربط التلفاز عبر QR',
      ready: pairedTv.tvConnected,
      detail: pairedTv.tvConnected
        ? `شاشة التلفاز متصلة بالغرفة #${pairedTv.roomCode}`
        : 'لم يتم مسح رمز QR من التلفاز بعد',
      actionLabel: pairedTv.tvConnected ? 'إدارة' : 'ربط الآن',
      onAction: () => onNavigateTab('tv'),
    },
    {
      id: 'remote_play',
      label:
        activePlatform === 'playstation'
          ? 'PlayStation Remote Play (داخلي — chiaki-ng)'
          : 'Xbox Remote Play (داخلي — WebRTC)',
      ready: remoteReady,
      detail: `IP: ${rpConfig.consoleIp || 'غير محدد'} · مكتمل ${remoteStepsDone} من 4 خطوات`,
      actionLabel: remoteReady ? 'جاهز' : 'إعداد بالأسفل',
      onAction: () => {
        document.getElementById('remote-play-card')?.scrollIntoView({ behavior: 'smooth' });
      },
    },
    {
      id: 'gamepad',
      label: 'يد التحكم (بلوتوث)',
      ready: gamepad.connected || checklist.controllerPairedBluetooth,
      detail: gamepad.connected
        ? `متصل فعلياً: ${gamepad.name.slice(0, 36)}`
        : checklist.controllerPairedBluetooth
        ? 'تم تأكيد الربط يدوياً — اضغط أي زر لاختبارها هنا'
        : 'اضغط أي زر في اليد بعد اقترانها بالبلوتوث',
      actionLabel: 'اختبار',
      onAction: () => {
        document.getElementById('gamepad-card')?.scrollIntoView({ behavior: 'smooth' });
      },
    },
    {
      id: 'pack',
      label: 'حزمة اللهجة والترجمة',
      ready: packReady,
      detail: `النشطة: ${activePack.name}`,
      actionLabel: 'تبديل',
      onAction: () => onNavigateTab('packs'),
    },
    {
      id: 'shield',
      label: 'درع «حجب» الفوري',
      ready: true,
      detail: `الغطاء: ${settings.coverMode === 'black' ? 'شاشة سوداء' : 'صورة 16:9'} · الاختصار: ${COMBO_LABELS[settings.controllerShieldCombo]}`,
      actionLabel: 'تخصيص',
      onAction: () => onNavigateTab('shield'),
    },
  ];

  const readyCount = preflightItems.filter((i) => i.ready).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
            الريموت الداخلي والجاهزية
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
            ربط مباشر مع PlayStation وXbox داخل «يلا عربي» بدون الحاجة لتطبيق Sony أو Xbox الخارجي.
          </p>
        </div>

        <button
          type="button"
          onClick={() => onNavigateTab('live')}
          className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
        >
          <span>افتح شاشة البث والتعريب</span>
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>

      {/* Built-in Remote Play Direct Connection Engine */}
      <section
        id="remote-play-card"
        className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Link2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <div>
              <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
                محرك Remote Play المدمج (مجاني ومفتوح المصدر)
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                بدون فتح تطبيق سوني أو إكس بوكس — ربط مباشر عبر chiaki-ng لبلايستيشن وGreenlight WebRTC لإكس بوكس.
              </p>
            </div>
          </div>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setProbeResult(null);
                onUpdateSettings({ ...settings, activeConsole: 'playstation' });
              }}
              className={`min-h-[40px] px-3.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                activePlatform === 'playstation'
                  ? 'bg-neutral-900 dark:bg-white border-neutral-900 dark:border-white text-white dark:text-neutral-950'
                  : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
              }`}
            >
              PlayStation (PS5 / PS4)
            </button>
            <button
              type="button"
              onClick={() => {
                setProbeResult(null);
                onUpdateSettings({ ...settings, activeConsole: 'xbox' });
              }}
              className={`min-h-[40px] px-3.5 text-xs font-semibold rounded-xl border transition-colors cursor-pointer ${
                activePlatform === 'xbox'
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
              }`}
            >
              Xbox (Series / One)
            </button>
          </div>
        </div>

        <form onSubmit={handleProbeConsole} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <label className="space-y-1 text-xs">
            <span className="text-neutral-600 dark:text-neutral-300 font-medium">
              عنوان IP للجهاز
            </span>
            <input
              type="text"
              dir="ltr"
              value={rpConfig.consoleIp}
              onChange={(e) => updateRpConfig({ consoleIp: e.target.value })}
              placeholder={activePlatform === 'playstation' ? '192.168.1.50' : '192.168.1.60'}
              className="w-full min-h-[42px] px-3 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
            />
          </label>

          {activePlatform === 'playstation' ? (
            <label className="space-y-1 text-xs">
              <span className="text-neutral-600 dark:text-neutral-300 font-medium">
                رمز Link Device (8 أرقام)
              </span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={8}
                dir="ltr"
                value={rpConfig.pairingPin}
                onChange={(e) =>
                  updateRpConfig({ pairingPin: e.target.value.replace(/\D/g, '').slice(0, 8) })
                }
                placeholder="12345678"
                className="w-full min-h-[42px] px-3 text-xs tabular-nums tracking-[0.15em] bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
              />
            </label>
          ) : (
            <label className="space-y-1 text-xs">
              <span className="text-neutral-600 dark:text-neutral-300 font-medium">
                معرّف Xbox Live ID (اختياري)
              </span>
              <input
                type="text"
                dir="ltr"
                value={rpConfig.xboxConsoleId}
                onChange={(e) => updateRpConfig({ xboxConsoleId: e.target.value })}
                placeholder="FD00123456789"
                className="w-full min-h-[42px] px-3 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
              />
            </label>
          )}

          <label className="space-y-1 text-xs">
            <span className="text-neutral-600 dark:text-neutral-300 font-medium">الدقة والإطارات</span>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                value={rpConfig.resolution}
                onChange={(e) =>
                  updateRpConfig({
                    resolution: e.target.value as '1080p' | '720p' | '540p',
                  })
                }
                className="min-h-[42px] px-2 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
              >
                <option value="1080p">1080p</option>
                <option value="720p">720p</option>
                <option value="540p">540p</option>
              </select>
              <select
                value={rpConfig.fps}
                onChange={(e) =>
                  updateRpConfig({ fps: Number(e.target.value) === 30 ? 30 : 60 })
                }
                className="min-h-[42px] px-2 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
              >
                <option value={60}>60 fps</option>
                <option value={30}>30 fps</option>
              </select>
            </div>
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={probing}
              className="w-full min-h-[42px] px-4 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white cursor-pointer"
            >
              {probing ? 'جاري الفحص...' : 'فحص الاتصال المباشر'}
            </button>
          </div>
        </form>

        {/* Optional PSN Account ID & Local Stream URL */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {activePlatform === 'playstation' && (
            <label className="space-y-1 text-xs">
              <span className="text-neutral-600 dark:text-neutral-300 font-medium">
                PSN Account ID (Base64 — مطلوب مرة واحدة لـ chiaki-ng)
              </span>
              <input
                type="text"
                dir="ltr"
                value={rpConfig.psnAccountId}
                onChange={(e) => updateRpConfig({ psnAccountId: e.target.value })}
                placeholder="مثال: AAAAAAAAAAA="
                className="w-full min-h-[40px] px-3 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
              />
            </label>
          )}
          <label className="space-y-1 text-xs">
            <span className="text-neutral-600 dark:text-neutral-300 font-medium">
              رابط بث المحرك الداخلي داخل «التعريب الحي»
            </span>
            <input
              type="text"
              dir="ltr"
              value={rpConfig.localStreamUrl}
              onChange={(e) => updateRpConfig({ localStreamUrl: e.target.value })}
              placeholder={
                activePlatform === 'playstation'
                  ? 'http://127.0.0.1:4100/stream'
                  : 'http://127.0.0.1:4200/stream'
              }
              className="w-full min-h-[40px] px-3 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
            />
          </label>
        </div>

        {probeResult && (
          <div
            className={`p-3.5 rounded-xl border text-xs leading-relaxed ${
              probeResult.reachable
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-amber-500/10 border-amber-500/30 text-amber-700 dark:text-amber-300'
            }`}
          >
            {probeResult.message}
          </div>
        )}

        {/* Download Free Open-Source Companion Scripts */}
        <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed max-w-2xl">
            <strong>معلومة تقنية صريحة:</strong> متصفح الويب وحده لا يملك صلاحية فتح حزم UDP لبروتوكول PlayStation (Takion) مباشرة من السحابة؛ لذلك يعمل الجسر الحر المفتوح المصدر داخل نفس شبكة الواي فاي ويُدخل البث مباشرة داخل «يلا عربي» بدون أي تطبيق خارجي مدفوع أو رسمي.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                if (activePlatform === 'playstation') {
                  downloadTextFile(
                    'yalla-arabi-ps-bridge.mjs',
                    buildPsRemoteBridgeScript(rpConfig),
                    'text/javascript;charset=utf-8'
                  );
                } else {
                  downloadTextFile(
                    'yalla-arabi-xbox-bridge.mjs',
                    buildXboxRemoteBridgeScript(rpConfig),
                    'text/javascript;charset=utf-8'
                  );
                }
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-xl bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" aria-hidden="true" />
              <span>
                {activePlatform === 'playstation'
                  ? 'تنزيل جسر chiaki-ng (.mjs)'
                  : 'تنزيل جسر Xbox WebRTC (.mjs)'}
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (activePlatform === 'playstation') {
                  downloadTextFile(
                    'ps-remote-config.json',
                    buildPsRemoteConfigJson(rpConfig),
                    'application/json;charset=utf-8'
                  );
                } else {
                  downloadTextFile(
                    'xbox-remote-config.json',
                    buildXboxRemoteConfigJson(rpConfig),
                    'application/json;charset=utf-8'
                  );
                }
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 text-xs font-medium rounded-xl border border-neutral-300 dark:border-neutral-700 text-neutral-700 dark:text-neutral-200 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>ملف الإعداد JSON</span>
            </button>
          </div>
        </div>
      </section>

      {/* Pre-Flight Readiness Summary */}
      <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-neutral-200 dark:border-neutral-800">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
              فحص الجاهزية قبل البدء
            </h2>
          </div>
          <span className="text-xs font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
            {readyCount} / {preflightItems.length} جاهز
          </span>
        </div>

        <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
          {preflightItems.map((item) => (
            <div
              key={item.id}
              className="py-3.5 flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-3 min-w-0">
                {item.ready ? (
                  <CheckCircle2
                    className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                ) : (
                  <AlertCircle
                    className="w-5 h-5 text-amber-500 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                )}
                <div className="space-y-0.5 min-w-0">
                  <div className="text-sm font-medium text-neutral-900 dark:text-white">
                    {item.label}
                  </div>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    {item.detail}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={item.onAction}
                className="min-h-[38px] px-3.5 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 shrink-0 cursor-pointer"
              >
                {item.actionLabel}
              </button>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Internal Setup Checklist */}
        <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center gap-2">
            <Tv className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
              خطوات الربط الداخلي ({activePlatform === 'playstation' ? 'PlayStation' : 'Xbox'})
            </h2>
          </div>

          <div className="space-y-2.5">
            {REMOTE_PLAY_STEPS[activePlatform].map((step) => {
              const checked = checklist[step.key];
              return (
                <label
                  key={step.key}
                  className={`flex items-start gap-3 p-3.5 rounded-xl border cursor-pointer transition-colors ${
                    checked
                      ? 'bg-emerald-500/10 border-emerald-500/30'
                      : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleChecklistItem(step.key)}
                    className="mt-1 w-4 h-4 accent-emerald-600 shrink-0"
                  />
                  <div className="space-y-0.5">
                    <div className="text-xs font-semibold text-neutral-900 dark:text-white">
                      {step.title}
                    </div>
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
                      {step.hint}
                    </p>
                  </div>
                </label>
              );
            })}
          </div>
        </section>

        {/* Live Bluetooth Controller Detector & Shield Combo */}
        <section
          id="gamepad-card"
          className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center gap-2">
            <Gamepad2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-neutral-900 dark:text-white">
              اختبار الكنترولر (بلوتوث)
            </h2>
          </div>

          <div
            className={`p-4 rounded-xl border space-y-2 ${
              gamepad.connected
                ? 'bg-emerald-500/10 border-emerald-500/30'
                : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800'
            }`}
          >
            <div className="text-sm font-semibold text-neutral-900 dark:text-white">
              {gamepad.connected
                ? gamepad.controllerType === 'playstation'
                  ? 'تم اكتشاف يد PlayStation بنجاح'
                  : gamepad.controllerType === 'xbox'
                  ? 'تم اكتشاف يد Xbox بنجاح'
                  : 'تم اكتشاف يد تحكم بنجاح'
                : 'في انتظار الضغط على أي زر في يد التحكم...'}
            </div>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
              {gamepad.connected
                ? gamepad.name
                : 'وصّل يد البلايستيشن أو الإكس بوكس ببلوتوث الجوال/الجهاز ثم اضغط أي زر ليقرأها المتصفح مباشرة.'}
            </p>
            {gamepad.connected && (
              <div className="pt-2 text-xs text-emerald-700 dark:text-emerald-300 tabular-nums">
                الأزرار المضغوطة حالياً:{' '}
                {gamepad.pressedButtons.length > 0
                  ? gamepad.pressedButtons.map((b) => `#${b}`).join(' · ')
                  : 'لا يوجد'}
              </div>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t border-neutral-200 dark:border-neutral-800">
            <h3 className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
              اختصار «حجب فوري» من الكنترولر
            </h3>
            <div className="space-y-1.5">
              {COMBO_OPTIONS.map((combo) => (
                <label
                  key={combo}
                  className={`flex items-center gap-2.5 p-3 rounded-xl border text-xs cursor-pointer ${
                    settings.controllerShieldCombo === combo
                      ? 'bg-neutral-900 dark:bg-white border-neutral-900 dark:border-white text-white dark:text-neutral-950 font-semibold'
                      : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="controller-combo"
                    checked={settings.controllerShieldCombo === combo}
                    onChange={() =>
                      onUpdateSettings({ ...settings, controllerShieldCombo: combo })
                    }
                    className="accent-emerald-600"
                  />
                  <span>{COMBO_LABELS[combo]}</span>
                </label>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
