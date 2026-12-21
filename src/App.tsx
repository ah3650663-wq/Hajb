import { useCallback, useEffect, useRef, useState } from 'react';
import { Monitor, Radio, Settings, Smartphone } from 'lucide-react';
import {
  DialectId,
  PairedTvState,
  ProfanityFilterMode,
  SyncedSubtitlePayload,
  TvSubtitleStyle,
} from './types';
import { YallaArabiPairClient } from './utils/pairClient';
import { useGamepad } from './hooks/useGamepad';
import { LiveWorkspaceView } from './components/LiveWorkspaceView';
import { AndroidHubView } from './components/AndroidHubView';
import { LgWebosHubView } from './components/LgWebosHubView';
import { SetupStatusView } from './components/SetupStatusView';
import { TvReceiverView } from './components/TvReceiverView';
import { QrScannerModal } from './components/QrScannerModal';
import { ApkDownloadButton } from './components/ApkDownloadButton';
import { OfflineIndicator } from './components/OfflineIndicator';
import { apiFetch } from './utils/apiClient';
import { isNativeAndroid } from './utils/nativeBridge';

type AppTab = 'live' | 'android' | 'lg-tv' | 'setup';

const PREFS_KEY = 'yalla_arabi_prefs_v2';

interface UserPrefs {
  dialect: DialectId;
  profanityMode: ProfanityFilterMode;
  tvStyle: TvSubtitleStyle;
}

const DEFAULT_PREFS: UserPrefs = {
  dialect: 'sudanese',
  profanityMode: 'replacement',
  tvStyle: {
    fontScale: 'xlarge',
    position: 'bottom',
    bgStyle: 'translucent',
    showOriginal: false,
    showMeta: false,
  },
};

function loadPrefs(): UserPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<UserPrefs>;
    return {
      dialect: parsed.dialect ?? DEFAULT_PREFS.dialect,
      profanityMode: parsed.profanityMode ?? DEFAULT_PREFS.profanityMode,
      tvStyle: { ...DEFAULT_PREFS.tvStyle, ...(parsed.tvStyle ?? {}) },
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

const NAV_TABS: { id: AppTab; label: string; icon: typeof Radio }[] = [
  { id: 'live', label: 'التعريب الحي', icon: Radio },
  { id: 'android', label: 'Android', icon: Smartphone },
  { id: 'lg-tv', label: 'تلفاز LG', icon: Monitor },
  { id: 'setup', label: 'الإعدادات', icon: Settings },
];

export function App() {
  const [tvMode, setTvMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('mode') === 'tv';
  });
  const [activeTab, setActiveTab] = useState<AppTab>('live');
  const activeTabRef = useRef<AppTab>('live');
  const tabHistoryRef = useRef<AppTab[]>([]);
  const [prefs, setPrefs] = useState<UserPrefs>(() => loadPrefs());
  const [groqConfigured, setGroqConfigured] = useState(false);
  const [geminiConfigured, setGeminiConfigured] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [pairedTv, setPairedTv] = useState<PairedTvState>({
    connected: false,
    roomCode: null,
    tvConnected: false,
    phoneConnected: false,
    error: null,
  });

  const pairClientRef = useRef<YallaArabiPairClient | null>(null);
  const gamepad = useGamepad('none', () => {});
  const nativeAndroid = isNativeAndroid();

  const navigateToTab = useCallback((tab: AppTab) => {
    if (activeTabRef.current === tab) return;
    tabHistoryRef.current.push(activeTabRef.current);
    activeTabRef.current = tab;
    setActiveTab(tab);
  }, []);

  useEffect(() => {
    if (!nativeAndroid) return;
    window.__yallaAndroidBack = () => {
      if (qrModalOpen) {
        setQrModalOpen(false);
        return true;
      }
      if (tvMode) {
        setTvMode(false);
        const nextUrl = new URL(window.location.href);
        nextUrl.searchParams.delete('mode');
        nextUrl.searchParams.delete('overlay');
        window.history.replaceState({}, '', nextUrl.toString());
        return true;
      }
      const previousTab = tabHistoryRef.current.pop();
      if (!previousTab) return false;
      activeTabRef.current = previousTab;
      setActiveTab(previousTab);
      return true;
    };
    return () => {
      delete window.__yallaAndroidBack;
    };
  }, [nativeAndroid, qrModalOpen, tvMode]);

  useEffect(() => {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Ignore storage quota errors
    }
  }, [prefs]);

  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, []);

  // Honest server provider check (boolean flags only — zero secrets exposed)
  useEffect(() => {
    apiFetch('/api/health')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { groqConfigured?: boolean; geminiConfigured?: boolean } | null) => {
        if (!data) return;
        setGroqConfigured(Boolean(data.groqConfigured));
        setGeminiConfigured(Boolean(data.geminiConfigured));
      })
      .catch(() => {
        setGroqConfigured(false);
        setGeminiConfigured(false);
      });
  }, []);

  // Real heartbeat-based TV pairing client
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
        } else if (msg.type === 'pair:error' && msg.error) {
          setPairedTv((prev) => ({ ...prev, error: msg.error ?? null }));
        }
      },
      (connected) => {
        setPairedTv((prev) => ({ ...prev, connected }));
      }
    );

    pairClientRef.current = client;
    if (cleanPairCode) {
      client.connect(cleanPairCode);
      navigateToTab('lg-tv');
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.delete('pair');
      window.history.replaceState({}, '', nextUrl.toString());
    }

    return () => {
      client.disconnect();
      pairClientRef.current = null;
    };
  }, [tvMode, navigateToTab]);

  const handleJoinRoomCode = useCallback((code: string) => {
    setPairedTv((prev) => ({ ...prev, error: null }));
    pairClientRef.current?.joinRoom(code);
  }, []);

  const handleDisconnectPair = useCallback(() => {
    pairClientRef.current?.leaveRoom();
    setPairedTv({
      connected: false,
      roomCode: null,
      tvConnected: false,
      phoneConnected: false,
      error: null,
    });
  }, []);

  const handleSendSubtitleToTv = useCallback(
    (payload: SyncedSubtitlePayload | null) => {
      if (pairedTv.tvConnected) {
        pairClientRef.current?.sendSubtitle(payload);
      }
    },
    [pairedTv.tvConnected]
  );

  // Sync TV style & dialect when paired
  useEffect(() => {
    if (pairedTv.tvConnected) {
      pairClientRef.current?.sendConfig({
        dialect: prefs.dialect,
        profanityMode: prefs.profanityMode,
        gameTitle: 'Live',
        tvStyle: prefs.tvStyle,
      });
    }
  }, [pairedTv.tvConnected, prefs.dialect, prefs.profanityMode, prefs.tvStyle]);

  if (tvMode) {
    return (
      <TvReceiverView
        onExitTvMode={() => {
          setTvMode(false);
          const nextUrl = new URL(window.location.href);
          nextUrl.searchParams.delete('mode');
          nextUrl.searchParams.delete('overlay');
          window.history.replaceState({}, '', nextUrl.toString());
        }}
      />
    );
  }

  return (
    <div dir="rtl" className="min-h-screen bg-[#0B0F0E] text-[#FFFFFF] flex flex-col pb-20 md:pb-0">
      {/* Clean 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 h-16 bg-[#0B0F0E]/95 backdrop-blur-md border-b border-[#CBD5D2]/10 px-4 sm:px-8 flex items-center justify-between gap-6">
        {/* Zone 1: Brand lockup */}
        <button
          type="button"
          onClick={() => navigateToTab('live')}
          className="flex items-center gap-2.5 shrink-0 whitespace-nowrap cursor-pointer"
        >
          <img
            src="/assets/aistudio/app_icon_preview_b6c2c106.jpg"
            alt="شعار يلا عربي"
            className="w-8 h-8 rounded-[8px] object-cover shrink-0"
          />
          <span className="text-base font-bold tracking-tight text-[#FFFFFF]">
            يلا عربي
          </span>
        </button>

        {/* Zone 2: 4 Clean Single-Line Nav Links */}
        <nav
          aria-label="التنقل الرئيسي"
          className="hidden md:flex items-center gap-6 text-sm font-medium"
        >
          {NAV_TABS.map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => navigateToTab(tab.id)}
                className={`py-1.5 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                  isActive
                    ? 'border-[#10B981] text-[#FFFFFF] font-semibold'
                    : 'border-transparent text-[#CBD5D2] hover:text-[#FFFFFF]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>

        {/* Zone 3: Single Primary Action — Direct APK Download */}
        {!nativeAndroid && (
          <div className="shrink-0">
            <ApkDownloadButton
              variant="header"
              onMissingBuild={() => navigateToTab('android')}
            />
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8">
        {activeTab === 'live' && (
          <LiveWorkspaceView
            dialect={prefs.dialect}
            profanityMode={prefs.profanityMode}
            tvStyle={prefs.tvStyle}
            pairedTv={pairedTv}
            gamepad={gamepad}
            groqConfigured={groqConfigured}
            geminiConfigured={geminiConfigured}
            onUpdateTvStyle={(tvStyle) => setPrefs((p) => ({ ...p, tvStyle }))}
            onSendSubtitleToTv={handleSendSubtitleToTv}
            onNavigateTab={navigateToTab}
          />
        )}

        {activeTab === 'android' && <AndroidHubView gamepad={gamepad} />}

        <div hidden={activeTab !== 'lg-tv'}>
          <LgWebosHubView
            pairedTv={pairedTv}
            onOpenQrScanner={() => setQrModalOpen(true)}
            onJoinRoomCode={handleJoinRoomCode}
            onDisconnectPair={handleDisconnectPair}
          />
        </div>

        {activeTab === 'setup' && (
          <SetupStatusView
            dialect={prefs.dialect}
            profanityMode={prefs.profanityMode}
            tvStyle={prefs.tvStyle}
            groqConfigured={groqConfigured}
            geminiConfigured={geminiConfigured}
            gamepad={gamepad}
            onChangeDialect={(dialect) => setPrefs((p) => ({ ...p, dialect }))}
            onChangeProfanityMode={(profanityMode) =>
              setPrefs((p) => ({ ...p, profanityMode }))
            }
            onUpdateTvStyle={(tvStyle) => setPrefs((p) => ({ ...p, tvStyle }))}
          />
        )}
      </main>

      {/* Mobile Bottom Nav (<= 15% height) */}
      <nav
        aria-label="شريط التنقل للجوال"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-[#0B0F0E]/95 backdrop-blur-md border-t border-[#CBD5D2]/15 grid grid-cols-4 items-center"
      >
        {NAV_TABS.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => navigateToTab(tab.id)}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-1 transition-colors ${
                active ? 'text-[#10B981]' : 'text-[#CBD5D2]'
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

      <QrScannerModal
        isOpen={qrModalOpen}
        onClose={() => setQrModalOpen(false)}
        onCodeDetected={(code) => {
          handleJoinRoomCode(code);
          navigateToTab('lg-tv');
        }}
      />

      <OfflineIndicator />
    </div>
  );
}

export default App;
