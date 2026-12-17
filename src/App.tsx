import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  History,
  Settings,
  Shield,
  Wifi,
} from 'lucide-react';
import {
  BlackoutEvent,
  ConnectionMode,
  DiscoveredTv,
  EmergencyAudioBehavior,
  HajbAppState,
  HajbSettings,
  LgConnectionStatus,
  MediaSceneMode,
  ProfanityFilterMode,
  SessionProfile,
  ShieldScenarioId,
  TvDevice,
} from './types';
import { LgWebOsConnection } from './utils/lgWebosClient';
import { ambientAudio, AudioLevelMode } from './utils/ambientAudio';
import { DEFAULT_FUNNY_REPLACEMENTS } from './utils/profanityFilter';
import { SHIELD_PRESETS } from './data/presets';
import { EmergencyRemoteView } from './components/EmergencyRemoteView';
import { TvPairingView } from './components/TvPairingView';
import { SettingsView } from './components/SettingsView';
import { HistoryView } from './components/HistoryView';
import { OfflineIndicator } from './components/OfflineIndicator';

type AppTab = 'remote' | 'tv' | 'settings' | 'history';

const STORAGE_KEY = 'hajb_tv_shield_state_v3';
const THEME_KEY = 'hajb_tv_theme_v1';

const DEFAULT_DEVICES: TvDevice[] = [
  {
    id: 'tv-android-majlis',
    name: 'شاشة المجلس — Android TV (حجب Overlay)',
    room: 'المجلس',
    model: 'Google TV 12',
    platform: 'android_overlay',
    ip: '192.168.1.62',
    port: 8765,
    useTls: false,
    clientKey: '',
    mode: 'simulator',
    bridgeUrl: 'http://localhost:3456',
    supportsZeroCut: true,
    supportsOverlayImage: true,
    supportsLiveSubtitles: true,
  },
  {
    id: 'tv-living-room',
    name: 'تلفزيون الصالة — LG OLED',
    room: 'الصالة الرئيسية',
    model: 'LG webOS 23',
    platform: 'lg_webos',
    ip: '192.168.1.45',
    port: 3000,
    useTls: false,
    clientKey: '',
    mode: 'simulator',
    bridgeUrl: 'http://localhost:3456',
    supportsZeroCut: true,
    supportsOverlayImage: false,
    supportsLiveSubtitles: false,
  },
];

const DEFAULT_SETTINGS: HajbSettings = {
  timedPresets: [10, 20, 30, 60],
  sessionProfile: 'majlis',
  emergencyAudioBehavior: 'soft_fade',
  hapticFeedback: true,
  keyboardShortcut: true,
  showTvOverlayHint: true,
  coverMode: 'black',
  selectedPresetId: SHIELD_PRESETS[0].id,
  customCoverImage: null,
  subtitlesEnabled: true,
  aiLiveTranslationEnabled: true,
  profanityMode: 'replacement',
  customFunnyWords: DEFAULT_FUNNY_REPLACEMENTS,
  customBlockedWords: [],
};

function normalizeProfanityMode(mode: unknown): ProfanityFilterMode {
  if (mode === 'replacement' || mode === 'censored' || mode === 'raw') {
    return mode;
  }
  if (mode === 'masked') {
    return 'censored';
  }
  return 'replacement';
}

function loadInitialState(): HajbAppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as HajbAppState;
      if (parsed && Array.isArray(parsed.devices) && parsed.devices.length > 0) {
        const mergedSettings = { ...DEFAULT_SETTINGS, ...parsed.settings };
        return {
          ...parsed,
          settings: {
            ...mergedSettings,
            profanityMode: normalizeProfanityMode(mergedSettings.profanityMode),
          },
        };
      }
    }
  } catch {
    // Fallback cleanly
  }
  return {
    devices: DEFAULT_DEVICES,
    activeDeviceId: DEFAULT_DEVICES[0].id,
    history: [],
    settings: DEFAULT_SETTINGS,
  };
}

const NAV_TABS: {
  id: AppTab;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'remote', label: 'زر الطوارئ', icon: Shield },
  { id: 'tv', label: 'الشاشات القريبة', icon: Wifi },
  { id: 'settings', label: 'الصورة والفلتر', icon: Settings },
  { id: 'history', label: 'السجل', icon: History },
];

export function App() {
  const [state, setState] = useState<HajbAppState>(loadInitialState);
  const [activeTab, setActiveTab] = useState<AppTab>('remote');
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      return saved ? saved === 'dark' : true;
    } catch {
      return true;
    }
  });

  const [screenHidden, setScreenHidden] = useState(false);
  const [audioLevel, setAudioLevel] = useState<AudioLevelMode>('normal');
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [sceneMode, setSceneMode] = useState<MediaSceneMode>('ps5_gta');
  const [audioPreviewEnabled, setAudioPreviewEnabled] = useState(false);

  const [connectionStatus, setConnectionStatus] = useState<LgConnectionStatus>('simulator');
  const [connectionDetail, setConnectionDetail] = useState('وضع المعاينة التفاعلية جاهز');

  const activeSessionRef = useRef<{
    startedAt: string;
    triggerType: 'manual' | 'timed';
    plannedSeconds: number | null;
    elapsed: number;
    wasMuted: boolean;
  } | null>(null);

  const activeDevice = useMemo(
    () => state.devices.find((d) => d.id === state.activeDeviceId) ?? state.devices[0],
    [state.devices, state.activeDeviceId]
  );

  const lgClientRef = useRef<LgWebOsConnection | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors
    }
  }, [isDark]);

  useEffect(() => {
    if (!lgClientRef.current) {
      lgClientRef.current = new LgWebOsConnection(
        (status, detail) => {
          setConnectionStatus(status);
          if (detail) setConnectionDetail(detail);
        },
        (clientKey) => {
          setState((prev) => ({
            ...prev,
            devices: prev.devices.map((d) =>
              d.id === prev.activeDeviceId ? { ...d, clientKey } : d
            ),
          }));
        }
      );
    }

    lgClientRef.current.connect(activeDevice);
    return () => {
      lgClientRef.current?.disconnect();
    };
  }, [activeDevice]);

  useEffect(() => {
    if (audioPreviewEnabled) {
      ambientAudio.stop();
      ambientAudio.start(sceneMode === 'ps5_gta' ? 'game' : 'movie');
      ambientAudio.setAudioLevel(audioLevel);
    } else {
      ambientAudio.stop();
    }
    return () => {
      ambientAudio.stop();
    };
  }, [audioPreviewEnabled, sceneMode]);

  useEffect(() => {
    ambientAudio.setAudioLevel(audioLevel);
  }, [audioLevel]);

  const commitSessionToHistory = useCallback(() => {
    const sess = activeSessionRef.current;
    if (!sess) return;
    const durationSeconds = Math.max(1, sess.elapsed);
    const event: BlackoutEvent = {
      id: `evt-${Date.now()}`,
      tvName: activeDevice.name,
      triggerType: sess.triggerType,
      plannedSeconds: sess.plannedSeconds,
      startedAt: sess.startedAt,
      durationSeconds,
      wasMuted: sess.wasMuted,
      coverMode: state.settings.coverMode,
      sceneMode,
    };
    setState((prev) => ({
      ...prev,
      history: [event, ...prev.history].slice(0, 50),
    }));
    activeSessionRef.current = null;
  }, [activeDevice.name, sceneMode, state.settings.coverMode]);

  const triggerHaptic = useCallback(() => {
    if (state.settings.hapticFeedback && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(35);
    }
  }, [state.settings.hapticFeedback]);

  const hideScreen = useCallback(
    (
      triggerType: 'manual' | 'timed',
      plannedSeconds: number | null = null,
      audioBehaviorOverride?: EmergencyAudioBehavior
    ) => {
      triggerHaptic();
      setScreenHidden(true);
      setElapsedSeconds(0);
      setRemainingSeconds(plannedSeconds);

      const behavior = audioBehaviorOverride ?? state.settings.emergencyAudioBehavior;
      let nextLevel = audioLevel;
      if (behavior === 'mute') {
        nextLevel = 'muted';
        lgClientRef.current?.sendMuteState(activeDevice, true);
      } else if (behavior === 'soft_fade') {
        nextLevel = 'soft';
        lgClientRef.current?.sendMuteState(activeDevice, false);
      }
      setAudioLevel(nextLevel);

      activeSessionRef.current = {
        startedAt: new Date().toLocaleTimeString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }),
        triggerType,
        plannedSeconds,
        elapsed: 0,
        wasMuted: nextLevel !== 'normal',
      };

      lgClientRef.current?.sendScreenState(activeDevice, true);
    },
    [activeDevice, audioLevel, state.settings.emergencyAudioBehavior, triggerHaptic]
  );

  const restoreScreen = useCallback(() => {
    triggerHaptic();
    setScreenHidden(false);
    setRemainingSeconds(null);
    setElapsedSeconds(0);
    commitSessionToHistory();

    if (state.settings.emergencyAudioBehavior !== 'keep') {
      setAudioLevel('normal');
      lgClientRef.current?.sendMuteState(activeDevice, false);
    }

    lgClientRef.current?.sendScreenState(activeDevice, false);
  }, [activeDevice, commitSessionToHistory, state.settings.emergencyAudioBehavior, triggerHaptic]);

  const handleToggleScreen = useCallback(() => {
    if (screenHidden) {
      restoreScreen();
    } else {
      hideScreen('manual', null);
    }
  }, [hideScreen, restoreScreen, screenHidden]);

  useEffect(() => {
    if (!screenHidden) return;
    const id = window.setInterval(() => {
      setElapsedSeconds((prev) => {
        const next = prev + 1;
        if (activeSessionRef.current) {
          activeSessionRef.current.elapsed = next;
        }
        return next;
      });
      setRemainingSeconds((prev) => {
        if (prev === null) return null;
        if (prev <= 1) {
          restoreScreen();
          return null;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [restoreScreen, screenHidden]);

  useEffect(() => {
    if (!state.settings.keyboardShortcut) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleToggleScreen();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleToggleScreen, state.settings.keyboardShortcut]);

  const handleSetAudioLevel = (lvl: AudioLevelMode) => {
    setAudioLevel(lvl);
    if (activeSessionRef.current && lvl !== 'normal') {
      activeSessionRef.current.wasMuted = true;
    }
    lgClientRef.current?.sendMuteState(activeDevice, lvl === 'muted');
  };

  const handleMuteWithSubtitles = () => {
    setAudioLevel('muted');
    lgClientRef.current?.sendMuteState(activeDevice, true);
    if (!state.settings.subtitlesEnabled) {
      setState((prev) => ({
        ...prev,
        settings: { ...prev.settings, subtitlesEnabled: true },
      }));
    }
  };

  const handleSwitchSessionProfile = (profile: SessionProfile) => {
    if (profile === 'kids') {
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          sessionProfile: 'kids',
          emergencyAudioBehavior: 'mute',
          profanityMode: 'censored',
          coverMode: prev.settings.coverMode === 'black' ? 'preset' : prev.settings.coverMode,
        },
      }));
    } else {
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          sessionProfile: 'majlis',
          emergencyAudioBehavior: 'soft_fade',
          profanityMode: 'replacement',
        },
      }));
    }
  };

  const handleActivateScenario = (scenario: ShieldScenarioId) => {
    if (scenario === 'guests') {
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          emergencyAudioBehavior: 'soft_fade',
          coverMode: prev.settings.customCoverImage ? 'custom' : 'preset',
        },
      }));
      hideScreen('manual', null, 'soft_fade');
    } else if (scenario === 'athan') {
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          emergencyAudioBehavior: 'mute',
          coverMode: 'black',
        },
      }));
      hideScreen('manual', null, 'mute');
    } else {
      setState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          emergencyAudioBehavior: 'mute',
        },
      }));
      hideScreen('timed', 30, 'mute');
    }
  };

  const handlePairDiscoveredTv = (discovered: DiscoveredTv, mode: ConnectionMode) => {
    const existing = state.devices.find(
      (d) => d.ip === discovered.ip && d.platform === discovered.platform
    );
    if (existing) {
      setState((prev) => ({ ...prev, activeDeviceId: existing.id }));
      setActiveTab('remote');
      return;
    }

    const newDevice: TvDevice = {
      id: `tv-${Date.now()}`,
      name: discovered.name,
      room: discovered.room,
      model: discovered.model,
      platform: discovered.platform,
      ip: discovered.ip,
      port: discovered.port,
      useTls: false,
      clientKey: '',
      mode,
      bridgeUrl: 'http://localhost:3456',
      supportsZeroCut: discovered.supportsZeroCut,
      supportsOverlayImage: discovered.supportsOverlayImage,
      supportsLiveSubtitles: discovered.supportsLiveSubtitles,
    };

    setState((prev) => ({
      ...prev,
      devices: [newDevice, ...prev.devices],
      activeDeviceId: newDevice.id,
    }));
  };

  return (
    <div className="min-h-screen flex flex-col bg-neutral-50 dark:bg-[#050506] text-neutral-900 dark:text-neutral-100 pb-20 md:pb-0">
      {/* Top Navigation Bar — 3-Zone Contract */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 px-4 sm:px-8 bg-white/95 dark:bg-[#09090b]/95 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-8">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('remote');
          }}
          className="text-xl font-bold tracking-tight text-neutral-900 dark:text-white whitespace-nowrap shrink-0"
        >
          حجب
        </a>

        <nav className="hidden md:flex items-center gap-6 text-sm font-medium" aria-label="التنقل الرئيسي">
          {NAV_TABS.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-neutral-950 dark:text-white underline underline-offset-8 decoration-2 decoration-emerald-600 dark:decoration-emerald-400'
                    : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        <div className="shrink-0">
          <button
            type="button"
            onClick={handleToggleScreen}
            className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              screenHidden
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-red-600 hover:bg-red-700 text-white'
            }`}
          >
            {screenHidden ? 'إظهار الشاشة' : 'حجب فوري'}
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
        {activeTab === 'remote' && (
          <EmergencyRemoteView
            devices={state.devices}
            activeDevice={activeDevice}
            onSelectDevice={(id) => setState((prev) => ({ ...prev, activeDeviceId: id }))}
            connectionStatus={connectionStatus}
            connectionDetail={connectionDetail}
            screenHidden={screenHidden}
            audioLevel={audioLevel}
            elapsedSeconds={elapsedSeconds}
            remainingSeconds={remainingSeconds}
            sceneMode={sceneMode}
            onChangeSceneMode={setSceneMode}
            audioPreviewEnabled={audioPreviewEnabled}
            onToggleAudioPreview={() => setAudioPreviewEnabled((v) => !v)}
            settings={state.settings}
            onSwitchSessionProfile={handleSwitchSessionProfile}
            onChangeAudioBehavior={(behavior: EmergencyAudioBehavior) =>
              setState((prev) => ({
                ...prev,
                settings: { ...prev.settings, emergencyAudioBehavior: behavior },
              }))
            }
            onChangeCoverMode={(mode) =>
              setState((prev) => ({
                ...prev,
                settings: { ...prev.settings, coverMode: mode },
              }))
            }
            onChangeProfanityMode={(mode) =>
              setState((prev) => ({
                ...prev,
                settings: { ...prev.settings, profanityMode: mode },
              }))
            }
            onToggleAiTranslation={() =>
              setState((prev) => ({
                ...prev,
                settings: {
                  ...prev.settings,
                  aiLiveTranslationEnabled: !prev.settings.aiLiveTranslationEnabled,
                },
              }))
            }
            onActivateScenario={handleActivateScenario}
            onToggleSubtitles={() =>
              setState((prev) => ({
                ...prev,
                settings: {
                  ...prev.settings,
                  subtitlesEnabled: !prev.settings.subtitlesEnabled,
                },
              }))
            }
            onToggleScreen={handleToggleScreen}
            onTimedHide={(sec) => hideScreen('timed', sec)}
            onExtendTimer={(extra) =>
              setRemainingSeconds((prev) => (prev !== null ? prev + extra : extra))
            }
            onSetAudioLevel={handleSetAudioLevel}
            onMuteWithSubtitles={handleMuteWithSubtitles}
            onNavigateToSetup={() => setActiveTab('tv')}
            onNavigateToSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'tv' && (
          <TvPairingView
            devices={state.devices}
            activeDeviceId={state.activeDeviceId}
            connectionStatus={connectionStatus}
            connectionDetail={connectionDetail}
            onSelectDevice={(id) => setState((prev) => ({ ...prev, activeDeviceId: id }))}
            onPairDiscoveredTv={handlePairDiscoveredTv}
            onAddManualDevice={(deviceData) => {
              const id = `tv-${Date.now()}`;
              setState((prev) => ({
                ...prev,
                devices: [...prev.devices, { ...deviceData, id }],
                activeDeviceId: id,
              }));
            }}
            onDeleteDevice={(id) =>
              setState((prev) => {
                const remaining = prev.devices.filter((d) => d.id !== id);
                return {
                  ...prev,
                  devices: remaining,
                  activeDeviceId:
                    prev.activeDeviceId === id ? remaining[0].id : prev.activeDeviceId,
                };
              })
            }
            onReconnect={(device) => lgClientRef.current?.connect(device)}
            onRunQuickTest={() => {
              hideScreen('timed', 2);
              setActiveTab('remote');
            }}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            settings={state.settings}
            isDark={isDark}
            onToggleTheme={() => setIsDark((d) => !d)}
            onUpdateSettings={(next) =>
              setState((prev) => ({ ...prev, settings: next }))
            }
            onResetDefaults={() => {
              setScreenHidden(false);
              setAudioLevel('normal');
              setRemainingSeconds(null);
              setState({
                devices: DEFAULT_DEVICES,
                activeDeviceId: DEFAULT_DEVICES[0].id,
                history: [],
                settings: DEFAULT_SETTINGS,
              });
            }}
          />
        )}

        {activeTab === 'history' && (
          <HistoryView
            history={state.history}
            onClearHistory={() => setState((prev) => ({ ...prev, history: [] }))}
          />
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation Bar */}
      <nav
        aria-label="شريط التنقل للجوال"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-[#09090b]/95 backdrop-blur-md border-t border-neutral-200 dark:border-neutral-800 grid grid-cols-4 items-center"
      >
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-neutral-500 dark:text-neutral-400'
              }`}
            >
              <Icon className="w-5 h-5" aria-hidden="true" />
              <span className="text-[11px] font-medium whitespace-nowrap">
                {tab.label}
              </span>
            </button>
          );
        })}
      </nav>
      <OfflineIndicator />
    </div>
  );
}

export default App;
