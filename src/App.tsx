import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  Gamepad2,
  Languages,
  QrCode,
  ScanText,
  Shield,
} from 'lucide-react';
import {
  BlackoutEvent,
  ConnectionMode,
  DialectId,
  DiscoveredTv,
  EmergencyAudioBehavior,
  HajbAppState,
  HajbSettings,
  LgConnectionStatus,
  MediaSceneMode,
  PairedTvState,
  ProfanityFilterMode,
  SessionProfile,
  ShieldScenarioId,
  SyncedSubtitlePayload,
  TvDevice,
} from './types';
import { LgWebOsConnection } from './utils/lgWebosClient';
import { ambientAudio, AudioLevelMode } from './utils/ambientAudio';
import { DEFAULT_FUNNY_REPLACEMENTS } from './utils/profanityFilter';
import { SHIELD_PRESETS } from './data/presets';
import { GAME_GLOSSARIES } from './data/languagePacks';
import { YallaArabiPairClient } from './utils/pairClient';
import { getControllerShortLabel, useGamepad } from './hooks/useGamepad';
import { LiveTranslatorView } from './components/LiveTranslatorView';
import { ReadinessHubView } from './components/ReadinessHubView';
import { LanguagePacksView } from './components/LanguagePacksView';
import { TvAppHubView } from './components/TvAppHubView';
import { TvReceiverView } from './components/TvReceiverView';
import { QrScannerModal } from './components/QrScannerModal';
import { EmergencyRemoteView } from './components/EmergencyRemoteView';
import { SettingsView } from './components/SettingsView';
import { HistoryView } from './components/HistoryView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';

type AppTab = 'live' | 'setup' | 'packs' | 'tv' | 'shield';
type ShieldSubTab = 'remote' | 'settings' | 'history';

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

const DEFAULT_REMOTE_PLAY_CHECKLIST = {
  appInstalled: false,
  remoteEnabledOnConsole: false,
  controllerPairedBluetooth: false,
  subtitlesEnabledInGame: true,
};

const DEFAULT_REMOTE_PLAY_CONFIG = {
  playstation: {
    consoleIp: '192.168.1.50',
    pairingPin: '',
    psnAccountId: '',
    xboxConsoleId: '',
    resolution: '720p' as const,
    fps: 60 as const,
    localStreamUrl: 'http://127.0.0.1:4100/stream',
    isPaired: false,
    pairedAt: null,
    consoleName: 'PlayStation 5 / PS4',
  },
  xbox: {
    consoleIp: '192.168.1.60',
    pairingPin: '',
    psnAccountId: '',
    xboxConsoleId: '',
    resolution: '720p' as const,
    fps: 60 as const,
    localStreamUrl: 'http://127.0.0.1:4200/stream',
    isPaired: false,
    pairedAt: null,
    consoleName: 'Xbox Series / One',
  },
};

const DEFAULT_TV_SUBTITLE_STYLE = {
  fontScale: 'xlarge' as const,
  position: 'bottom' as const,
  bgStyle: 'translucent' as const,
  showOriginal: false,
  showMeta: false,
};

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
  activeDialect: 'sudanese',
  installedPacks: ['msa', 'sudanese', 'egyptian', 'qatari', 'saudi'],
  activeConsole: 'playstation',
  remotePlaySetup: {
    playstation: { ...DEFAULT_REMOTE_PLAY_CHECKLIST },
    xbox: { ...DEFAULT_REMOTE_PLAY_CHECKLIST },
  },
  remotePlayConfig: {
    playstation: { ...DEFAULT_REMOTE_PLAY_CONFIG.playstation },
    xbox: { ...DEFAULT_REMOTE_PLAY_CONFIG.xbox },
  },
  tvSubtitleStyle: { ...DEFAULT_TV_SUBTITLE_STYLE },
  controllerShieldCombo: 'l3_r3',
  activeGameGlossary: 'gta',
  customGlossary: [],
  roiTopPercent: 74,
  roiHeightPercent: 20,
  ocrIntervalMs: 1400,
};

const VALID_DIALECTS: DialectId[] = ['msa', 'sudanese', 'egyptian', 'qatari', 'saudi'];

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
      const parsed = JSON.parse(raw) as Partial<HajbAppState>;
      const validDevices =
        Array.isArray(parsed?.devices) && parsed.devices.length > 0
          ? parsed.devices.filter((d) => d && typeof d.id === 'string' && typeof d.name === 'string')
          : DEFAULT_DEVICES;
      const devices = validDevices.length > 0 ? validDevices : DEFAULT_DEVICES;
      const activeDeviceId =
        typeof parsed?.activeDeviceId === 'string' &&
        devices.some((d) => d.id === parsed.activeDeviceId)
          ? parsed.activeDeviceId
          : devices[0].id;
      const rawSettings: Partial<HajbSettings> = parsed?.settings ?? {};
      const installedPacks =
        Array.isArray(rawSettings.installedPacks) && rawSettings.installedPacks.length > 0
          ? Array.from(
              new Set([
                'msa' as DialectId,
                ...rawSettings.installedPacks.filter((d): d is DialectId =>
                  VALID_DIALECTS.includes(d as DialectId)
                ),
              ])
            )
          : DEFAULT_SETTINGS.installedPacks;

      const activeDialect =
        rawSettings.activeDialect &&
        VALID_DIALECTS.includes(rawSettings.activeDialect) &&
        installedPacks.includes(rawSettings.activeDialect)
          ? rawSettings.activeDialect
          : installedPacks.includes('sudanese')
          ? 'sudanese'
          : 'msa';

      const mergedSettings: HajbSettings = {
        ...DEFAULT_SETTINGS,
        ...rawSettings,
        profanityMode: normalizeProfanityMode(rawSettings.profanityMode),
        timedPresets:
          Array.isArray(rawSettings.timedPresets) && rawSettings.timedPresets.length > 0
            ? rawSettings.timedPresets
            : DEFAULT_SETTINGS.timedPresets,
        selectedPresetId: SHIELD_PRESETS.some((p) => p.id === rawSettings.selectedPresetId)
          ? (rawSettings.selectedPresetId as string)
          : SHIELD_PRESETS[0].id,
        customFunnyWords: Array.isArray(rawSettings.customFunnyWords)
          ? rawSettings.customFunnyWords.filter((w): w is string => typeof w === 'string')
          : DEFAULT_SETTINGS.customFunnyWords,
        customBlockedWords: Array.isArray(rawSettings.customBlockedWords)
          ? rawSettings.customBlockedWords.filter((w): w is string => typeof w === 'string')
          : DEFAULT_SETTINGS.customBlockedWords,
        installedPacks,
        activeDialect,
        activeConsole:
          rawSettings.activeConsole === 'xbox' ? 'xbox' : 'playstation',
        remotePlaySetup: {
          playstation: {
            ...DEFAULT_REMOTE_PLAY_CHECKLIST,
            ...(rawSettings.remotePlaySetup?.playstation ?? {}),
          },
          xbox: {
            ...DEFAULT_REMOTE_PLAY_CHECKLIST,
            ...(rawSettings.remotePlaySetup?.xbox ?? {}),
          },
        },
        remotePlayConfig: {
          playstation: {
            ...DEFAULT_REMOTE_PLAY_CONFIG.playstation,
            ...(rawSettings.remotePlayConfig?.playstation ?? {}),
          },
          xbox: {
            ...DEFAULT_REMOTE_PLAY_CONFIG.xbox,
            ...(rawSettings.remotePlayConfig?.xbox ?? {}),
          },
        },
        tvSubtitleStyle: {
          ...DEFAULT_TV_SUBTITLE_STYLE,
          ...(rawSettings.tvSubtitleStyle ?? {}),
        },
        customGlossary: Array.isArray(rawSettings.customGlossary)
          ? rawSettings.customGlossary.filter(
              (g) => g && typeof g.term === 'string' && typeof g.translation === 'string'
            )
          : [],
        roiTopPercent:
          typeof rawSettings.roiTopPercent === 'number'
            ? Math.min(85, Math.max(45, rawSettings.roiTopPercent))
            : DEFAULT_SETTINGS.roiTopPercent,
        roiHeightPercent:
          typeof rawSettings.roiHeightPercent === 'number'
            ? Math.min(35, Math.max(10, rawSettings.roiHeightPercent))
            : DEFAULT_SETTINGS.roiHeightPercent,
        ocrIntervalMs:
          typeof rawSettings.ocrIntervalMs === 'number'
            ? Math.min(5000, Math.max(1000, rawSettings.ocrIntervalMs))
            : DEFAULT_SETTINGS.ocrIntervalMs,
      };

      return {
        devices,
        activeDeviceId,
        history: Array.isArray(parsed?.history) ? parsed.history : [],
        settings: mergedSettings,
      };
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
  mobileLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}[] = [
  { id: 'live', label: 'التعريب الحي', mobileLabel: 'التعريب', icon: ScanText },
  { id: 'setup', label: 'الجاهزية', mobileLabel: 'الجاهزية', icon: CheckSquare },
  { id: 'packs', label: 'حزم اللهجات', mobileLabel: 'اللهجات', icon: Languages },
  { id: 'tv', label: 'تلفاز وQR', mobileLabel: 'التلفاز', icon: QrCode },
  { id: 'shield', label: 'حجب', mobileLabel: 'حجب', icon: Shield },
];

const SHIELD_SUBTABS: { id: ShieldSubTab; label: string }[] = [
  { id: 'remote', label: 'الدرع والتحكم' },
  { id: 'settings', label: 'الصورة والفلتر' },
  { id: 'history', label: 'السجل' },
];

export function App() {
  const [tvMode, setTvMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('mode') === 'tv';
  });

  const [state, setState] = useState<HajbAppState>(loadInitialState);
  const [activeTab, setActiveTab] = useState<AppTab>('live');
  const [shieldSubTab, setShieldSubTab] = useState<ShieldSubTab>('remote');
  const [qrModalOpen, setQrModalOpen] = useState(false);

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
  const [geminiConfigured, setGeminiConfigured] = useState<boolean | null>(null);

  const [pairedTv, setPairedTv] = useState<PairedTvState>({
    connected: false,
    roomCode: null,
    tvConnected: false,
    phoneConnected: false,
    error: null,
  });

  const pairClientRef = useRef<YallaArabiPairClient | null>(null);
  const lgClientRef = useRef<LgWebOsConnection | null>(null);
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

  // Single health check for optional server-side Gemini availability
  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { geminiConfigured?: boolean } | null) => {
        if (active && data && typeof data.geminiConfigured === 'boolean') {
          setGeminiConfigured(data.geminiConfigured);
        }
      })
      .catch(() => {
        if (active) setGeminiConfigured(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Persist app state cleanly
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  // Apply light/dark theme class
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

  // Connect real-time QR WebSocket client (phone role) when not in full-screen TV receiver mode
  useEffect(() => {
    if (tvMode) return;

    const initialPairCode = new URLSearchParams(window.location.search).get('pair');
    const cleanPairCode =
      initialPairCode && /^\d{6}$/.test(initialPairCode) ? initialPairCode : null;

    const client = new YallaArabiPairClient(
      'phone',
      (msg) => {
        if (msg.type === 'phone:joined' && msg.code) {
          setPairedTv((prev) => ({
            ...prev,
            roomCode: msg.code ?? null,
            tvConnected: Boolean(msg.tvConnected),
            phoneConnected: true,
            error: null,
          }));
        } else if (msg.type === 'pair:status') {
          setPairedTv((prev) => ({
            ...prev,
            roomCode: msg.code ?? prev.roomCode,
            tvConnected:
              typeof msg.tvConnected === 'boolean' ? msg.tvConnected : prev.tvConnected,
            phoneConnected:
              typeof msg.phoneConnected === 'boolean' ? msg.phoneConnected : prev.phoneConnected,
          }));
        } else if (msg.type === 'pair:left') {
          setPairedTv((prev) => ({
            ...prev,
            roomCode: null,
            tvConnected: false,
            phoneConnected: false,
            error: null,
          }));
        } else if (msg.type === 'pair:error' && msg.error) {
          setPairedTv((prev) => ({
            ...prev,
            error: msg.error ?? 'تعذر الربط بالرمز المدخل.',
          }));
        }
      },
      (connected) => {
        setPairedTv((prev) => ({ ...prev, connected }));
      }
    );

    pairClientRef.current = client;
    if (cleanPairCode) {
      client.connect(cleanPairCode);
      setActiveTab('live');
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete('pair');
      window.history.replaceState({}, '', nextUrl.toString());
    }

    return () => {
      client.disconnect();
      pairClientRef.current = null;
    };
  }, [tvMode]);

  const handleJoinRoomCode = useCallback((code: string) => {
    setPairedTv((prev) => ({ ...prev, error: null }));
    pairClientRef.current?.joinRoom(code);
  }, []);

  const handleDisconnectPair = useCallback(() => {
    pairClientRef.current?.leaveRoom();
    setPairedTv((prev) => ({
      ...prev,
      roomCode: null,
      tvConnected: false,
      phoneConnected: false,
      error: null,
    }));
  }, []);

  const resolveCoverUrl = useCallback((): string | null => {
    if (state.settings.coverMode === 'black') return null;
    if (state.settings.coverMode === 'custom' && state.settings.customCoverImage?.dataUrl) {
      return state.settings.customCoverImage.dataUrl;
    }
    const preset =
      SHIELD_PRESETS.find((p) => p.id === state.settings.selectedPresetId) ??
      SHIELD_PRESETS[0];
    if (/^https?:\/\//i.test(preset.src)) return preset.src;
    return `${window.location.origin}${preset.src.startsWith('/') ? '' : '/'}${preset.src}`;
  }, [
    state.settings.coverMode,
    state.settings.customCoverImage,
    state.settings.selectedPresetId,
  ]);

  // Sync active dialect / filter / game / TV subtitle style whenever paired TV connects or settings change
  useEffect(() => {
    if (!pairedTv.tvConnected || !pairedTv.roomCode) return;
    const gameTitle =
      GAME_GLOSSARIES.find((g) => g.id === state.settings.activeGameGlossary)?.title ??
      'GTA Series';
    pairClientRef.current?.sendConfig({
      dialect: state.settings.activeDialect,
      profanityMode: state.settings.profanityMode,
      gameTitle,
      tvStyle: state.settings.tvSubtitleStyle,
    });
  }, [
    pairedTv.roomCode,
    pairedTv.tvConnected,
    state.settings.activeDialect,
    state.settings.activeGameGlossary,
    state.settings.profanityMode,
    state.settings.tvSubtitleStyle,
  ]);

  const handleSendSubtitleToTv = useCallback(
    (payload: SyncedSubtitlePayload | null) => {
      if (!pairedTv.tvConnected) return;
      pairClientRef.current?.sendSubtitle(payload);
    },
    [pairedTv.tvConnected]
  );

  // Sync shield state whenever blackout or cover/audio changes
  const syncShieldToPairedTv = useCallback(
    (hidden: boolean, nextAudio: AudioLevelMode) => {
      if (!pairedTv.tvConnected) return;
      pairClientRef.current?.sendShield({
        hidden,
        coverMode: state.settings.coverMode,
        coverUrl: resolveCoverUrl(),
        audioLevel: nextAudio,
      });
    },
    [pairedTv.tvConnected, resolveCoverUrl, state.settings.coverMode]
  );

  const activeDeviceRef = useRef(activeDevice);
  activeDeviceRef.current = activeDevice;

  useEffect(() => {
    if (tvMode) return;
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

    lgClientRef.current.connect(activeDeviceRef.current);
    return () => {
      lgClientRef.current?.disconnect();
    };
  }, [
    tvMode,
    activeDevice.id,
    activeDevice.mode,
    activeDevice.ip,
    activeDevice.port,
    activeDevice.useTls,
    activeDevice.bridgeUrl,
  ]);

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
      tvName: pairedTv.tvConnected && pairedTv.roomCode
        ? `تلفاز QR #${pairedTv.roomCode}`
        : activeDevice.name,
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
  }, [activeDevice.name, pairedTv.roomCode, pairedTv.tvConnected, sceneMode, state.settings.coverMode]);

  const triggerHaptic = useCallback(() => {
    if (state.settings.hapticFeedback && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(35);
    }
  }, [state.settings.hapticFeedback]);

  const resolveCastCoverUrl = useCallback((): string => {
    if (state.settings.coverMode === 'preset') {
      const preset =
        SHIELD_PRESETS.find((p) => p.id === state.settings.selectedPresetId) ??
        SHIELD_PRESETS[0];
      if (/^https?:\/\//i.test(preset.src)) return preset.src;
      return `${window.location.origin}${preset.src.startsWith('/') ? '' : '/'}${preset.src}`;
    }
    return `${window.location.origin}/shield-black.png`;
  }, [state.settings.coverMode, state.settings.selectedPresetId]);

  const hideScreen = useCallback(
    (
      triggerType: 'manual' | 'timed',
      plannedSeconds: number | null = null,
      audioBehaviorOverride?: EmergencyAudioBehavior
    ) => {
      if (activeSessionRef.current) {
        commitSessionToHistory();
      }
      triggerHaptic();
      setScreenHidden(true);
      setElapsedSeconds(0);
      setRemainingSeconds(plannedSeconds);

      const behavior = audioBehaviorOverride ?? state.settings.emergencyAudioBehavior;
      let nextLevel = audioLevel;
      if (behavior === 'mute') {
        nextLevel = 'muted';
        void lgClientRef.current?.sendMuteState(activeDevice, true);
      } else if (behavior === 'soft_fade') {
        nextLevel = 'soft';
        void lgClientRef.current?.sendMuteState(activeDevice, false);
      }
      setAudioLevel(nextLevel);
      syncShieldToPairedTv(true, nextLevel);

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

      void lgClientRef.current
        ?.sendScreenState(activeDevice, true, resolveCastCoverUrl())
        .then((res) => {
          if (res && !res.ok) {
            setConnectionStatus('error');
            setConnectionDetail(res.message);
          }
        });
    },
    [
      activeDevice,
      audioLevel,
      commitSessionToHistory,
      resolveCastCoverUrl,
      state.settings.emergencyAudioBehavior,
      syncShieldToPairedTv,
      triggerHaptic,
    ]
  );

  const restoreScreen = useCallback(() => {
    triggerHaptic();
    setScreenHidden(false);
    setRemainingSeconds(null);
    setElapsedSeconds(0);
    commitSessionToHistory();

    let nextAudio = audioLevel;
    if (state.settings.emergencyAudioBehavior !== 'keep') {
      nextAudio = 'normal';
      setAudioLevel('normal');
      void lgClientRef.current?.sendMuteState(activeDevice, false);
    }
    syncShieldToPairedTv(false, nextAudio);

    void lgClientRef.current?.sendScreenState(activeDevice, false).then((res) => {
      if (res && !res.ok) {
        setConnectionStatus('error');
        setConnectionDetail(res.message);
      }
    });
  }, [
    activeDevice,
    audioLevel,
    commitSessionToHistory,
    state.settings.emergencyAudioBehavior,
    syncShieldToPairedTv,
    triggerHaptic,
  ]);

  const handleToggleScreen = useCallback(() => {
    if (screenHidden) {
      restoreScreen();
    } else {
      hideScreen('manual', null);
    }
  }, [hideScreen, restoreScreen, screenHidden]);

  // Real Bluetooth Controller detection + customizable Hajb shortcut
  const gamepad = useGamepad(state.settings.controllerShieldCombo, handleToggleScreen);
  const [liveStreamActive, setLiveStreamActive] = useState(false);
  const [openConsoleSignal, setOpenConsoleSignal] = useState(0);
  const [autoToast, setAutoToast] = useState<string | null>(null);
  const prevGamepadConnRef = useRef(false);
  const toastTimerRef = useRef<number | null>(null);

  const showAutoToast = useCallback((msg: string) => {
    setAutoToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setAutoToast(null);
    }, 4500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // Automatic readiness sync the instant a Bluetooth controller connects/disconnects
  useEffect(() => {
    const wasConnected = prevGamepadConnRef.current;
    prevGamepadConnRef.current = gamepad.connected;

    if (gamepad.connected && !wasConnected) {
      const detectedPlatform =
        gamepad.controllerType === 'xbox'
          ? 'xbox'
          : gamepad.controllerType === 'playstation'
          ? 'playstation'
          : null;

      setState((prev) => {
        const targetPlatform = detectedPlatform ?? prev.settings.activeConsole;
        const shouldSwitchConsole =
          detectedPlatform !== null &&
          !prev.settings.remotePlayConfig[prev.settings.activeConsole].isPaired;
        return {
          ...prev,
          settings: {
            ...prev.settings,
            activeConsole: shouldSwitchConsole ? detectedPlatform : prev.settings.activeConsole,
            remotePlaySetup: {
              ...prev.settings.remotePlaySetup,
              [targetPlatform]: {
                ...prev.settings.remotePlaySetup[targetPlatform],
                controllerPairedBluetooth: true,
              },
            },
          },
        };
      });

      showAutoToast(`${getControllerShortLabel(gamepad)} تلقائياً عبر البلوتوث — الجاهزية محدّثة.`);
    } else if (!gamepad.connected && wasConnected) {
      showAutoToast('تم فصل يد التحكم (بلوتوث).');
    }
  }, [gamepad, showAutoToast]);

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
        return Math.max(0, prev - 1);
      });
    }, 1000);
    return () => clearInterval(id);
  }, [screenHidden]);

  useEffect(() => {
    if (screenHidden && remainingSeconds === 0) {
      restoreScreen();
    }
  }, [remainingSeconds, restoreScreen, screenHidden]);

  useEffect(() => {
    if (tvMode || !state.settings.keyboardShortcut) return;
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
  }, [handleToggleScreen, state.settings.keyboardShortcut, tvMode]);

  const handleSetAudioLevel = (lvl: AudioLevelMode) => {
    setAudioLevel(lvl);
    if (activeSessionRef.current && lvl !== 'normal') {
      activeSessionRef.current.wasMuted = true;
    }
    syncShieldToPairedTv(screenHidden, lvl);
    lgClientRef.current?.sendMuteState(activeDevice, lvl === 'muted');
  };

  const handleMuteWithSubtitles = () => {
    setAudioLevel('muted');
    if (activeSessionRef.current) {
      activeSessionRef.current.wasMuted = true;
    }
    syncShieldToPairedTv(screenHidden, 'muted');
    void lgClientRef.current?.sendMuteState(activeDevice, true);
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

  const handlePairDiscoveredTv = (
    discovered: DiscoveredTv,
    mode: ConnectionMode,
    bridgeUrlOverride?: string
  ) => {
    const existing = state.devices.find(
      (d) =>
        (discovered.source === 'cast_sdk' && d.mode === 'cast_sdk') ||
        (d.ip === discovered.ip && d.platform === discovered.platform)
    );
    if (existing) {
      setState((prev) => ({
        ...prev,
        devices: prev.devices.map((d) =>
          d.id === existing.id
            ? {
                ...d,
                name: discovered.name,
                model: discovered.model,
                port: discovered.port,
                useTls: Boolean(discovered.useTls),
                mode,
                bridgeUrl: bridgeUrlOverride || d.bridgeUrl,
                supportsZeroCut: discovered.supportsZeroCut,
                supportsOverlayImage: discovered.supportsOverlayImage,
                supportsLiveSubtitles: discovered.supportsLiveSubtitles,
              }
            : d
        ),
        activeDeviceId: existing.id,
      }));
      setActiveTab('shield');
      setShieldSubTab('remote');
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
      useTls: Boolean(discovered.useTls),
      clientKey: '',
      mode,
      bridgeUrl: bridgeUrlOverride || 'http://localhost:3456',
      supportsZeroCut: discovered.supportsZeroCut,
      supportsOverlayImage: discovered.supportsOverlayImage,
      supportsLiveSubtitles: discovered.supportsLiveSubtitles,
    };

    setState((prev) => ({
      ...prev,
      devices: [newDevice, ...prev.devices],
      activeDeviceId: newDevice.id,
    }));
    setActiveTab('shield');
    setShieldSubTab('remote');
  };

  // Dedicated full-screen TV Receiver view (`/?mode=tv`)
  if (tvMode) {
    return (
      <TvReceiverView
        onExitTvMode={() => {
          setTvMode(false);
          const nextUrl = new URL(window.location.href);
          nextUrl.searchParams.delete('mode');
          window.history.replaceState({}, '', nextUrl.toString());
        }}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-neutral-50 dark:bg-[#050506] text-neutral-900 dark:text-neutral-100 pb-20 md:pb-0">
      {/* Top Navigation Bar — 3-Zone Contract */}
      <header className="sticky top-0 z-30 h-14 sm:h-16 px-4 sm:px-8 bg-white/95 dark:bg-[#09090b]/95 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-6">
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setActiveTab('live');
          }}
          className="flex items-center gap-2.5 text-xl font-bold tracking-tight text-neutral-900 dark:text-white whitespace-nowrap shrink-0"
        >
          <span className="w-9 h-9 rounded-xl bg-[#0b0f0e] border border-neutral-800/80 overflow-hidden inline-flex items-center justify-center shrink-0">
            <img
              src="/assets/aistudio/app_icon_preview_b6c2c106.jpg"
              alt="شعار يلا عربي"
              className="w-full h-full object-cover scale-[1.68]"
            />
          </span>
          <span>يلا عربي</span>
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

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton variant="header" />
          <button
            type="button"
            onClick={handleToggleScreen}
            className={`min-h-[40px] px-3.5 sm:px-4 py-2 text-xs font-semibold rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              screenHidden
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                : 'bg-red-600 hover:bg-red-700 text-white'
            }`}
          >
            {screenHidden ? 'إظهار الشاشة' : 'حجب فوري'}
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
        {activeTab === 'live' && (
          <LiveTranslatorView
            settings={state.settings}
            onUpdateSettings={(next) => setState((prev) => ({ ...prev, settings: next }))}
            pairedTv={pairedTv}
            gamepad={gamepad}
            geminiConfigured={geminiConfigured}
            screenHidden={screenHidden}
            onToggleScreen={handleToggleScreen}
            onSendSubtitleToTv={handleSendSubtitleToTv}
            onNavigateTab={(tab) => setActiveTab(tab)}
            openConsoleSignal={openConsoleSignal}
            onLiveStreamActiveChange={setLiveStreamActive}
          />
        )}

        {activeTab === 'setup' && (
          <ReadinessHubView
            settings={state.settings}
            onUpdateSettings={(next) => setState((prev) => ({ ...prev, settings: next }))}
            pairedTv={pairedTv}
            gamepad={gamepad}
            geminiConfigured={geminiConfigured}
            liveStreamActive={liveStreamActive}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onOpenConsoleOnMain={() => {
              setOpenConsoleSignal((n) => n + 1);
              setActiveTab('live');
              window.scrollTo({ top: 0, behavior: 'auto' });
            }}
          />
        )}

        {activeTab === 'packs' && (
          <LanguagePacksView
            settings={state.settings}
            onUpdateSettings={(next) => setState((prev) => ({ ...prev, settings: next }))}
          />
        )}

        {activeTab === 'tv' && (
          <TvAppHubView
            pairedTv={pairedTv}
            onOpenQrScanner={() => setQrModalOpen(true)}
            onJoinRoomCode={handleJoinRoomCode}
            onDisconnectPair={handleDisconnectPair}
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
                if (remaining.length === 0) return prev;
                return {
                  ...prev,
                  devices: remaining,
                  activeDeviceId:
                    prev.activeDeviceId === id ? remaining[0].id : prev.activeDeviceId,
                };
              })
            }
            onReconnect={(device) => lgClientRef.current?.connect(device)}
            onUpdateDevice={(updated) =>
              setState((prev) => ({
                ...prev,
                devices: prev.devices.map((d) => (d.id === updated.id ? updated : d)),
              }))
            }
            onRunQuickTest={() => {
              hideScreen('timed', 2);
              setActiveTab('shield');
              setShieldSubTab('remote');
            }}
          />
        )}

        {activeTab === 'shield' && (
          <div className="space-y-5">
            {/* Sub-tabs inside integrated «حجب» module */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 dark:border-neutral-800 pb-3">
              <div>
                <h1 className="text-xl font-bold tracking-tight text-neutral-900 dark:text-white">
                  درع «حجب» للطوارئ
                </h1>
                <p className="text-xs text-neutral-500 dark:text-neutral-400">
                  إعتام فوري أو غطاء 16:9 على التلفاز، خفض الصوت، وضع المجلس/الأطفال، وسجل الجلسات.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {SHIELD_SUBTABS.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setShieldSubTab(sub.id)}
                    className={`min-h-[38px] px-3.5 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                      shieldSubTab === sub.id
                        ? 'bg-neutral-900 dark:bg-white border-neutral-900 dark:border-white text-white dark:text-neutral-950'
                        : 'bg-white dark:bg-[#0c0c0e] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            {shieldSubTab === 'remote' && (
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
                geminiConfigured={geminiConfigured}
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
                onNavigateToSettings={() => setShieldSubTab('settings')}
              />
            )}

            {shieldSubTab === 'settings' && (
              <SettingsView
                settings={state.settings}
                geminiConfigured={geminiConfigured}
                isDark={isDark}
                onToggleTheme={() => setIsDark((d) => !d)}
                onUpdateSettings={(next) =>
                  setState((prev) => ({ ...prev, settings: next }))
                }
                onResetDefaults={() => {
                  activeSessionRef.current = null;
                  setScreenHidden(false);
                  setAudioLevel('normal');
                  setElapsedSeconds(0);
                  setRemainingSeconds(null);
                  setAudioPreviewEnabled(false);
                  setState({
                    devices: DEFAULT_DEVICES,
                    activeDeviceId: DEFAULT_DEVICES[0].id,
                    history: [],
                    settings: DEFAULT_SETTINGS,
                  });
                }}
              />
            )}

            {shieldSubTab === 'history' && (
              <HistoryView
                history={state.history}
                onClearHistory={() => setState((prev) => ({ ...prev, history: [] }))}
              />
            )}
          </div>
        )}
      </main>

      {/* Mobile Bottom Thumb-Zone Navigation Bar (5 Tabs) */}
      <nav
        aria-label="شريط التنقل للجوال"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 dark:bg-[#09090b]/95 backdrop-blur-md border-t border-neutral-200 dark:border-neutral-800 grid grid-cols-5 items-center"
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
              <span className="text-[10px] font-medium whitespace-nowrap">
                {tab.mobileLabel}
              </span>
            </button>
          );
        })}
      </nav>

      <QrScannerModal
        isOpen={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        onCodeDetected={(code) => {
          handleJoinRoomCode(code);
          setActiveTab('tv');
        }}
      />

      {autoToast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 md:bottom-6 left-4 right-4 md:left-auto md:right-6 z-50 md:max-w-md flex items-center gap-2.5 px-4 py-3 rounded-xl bg-emerald-600 text-white text-xs font-semibold shadow-xl border border-emerald-400/40"
        >
          <Gamepad2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{autoToast}</span>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}

export default App;
