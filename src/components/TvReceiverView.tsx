import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  ArrowRight,
  Maximize2,
  Minimize2,
  Smartphone,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  DialectId,
  ProfanityFilterMode,
  SyncedShieldPayload,
  SyncedSubtitlePayload,
  TvSubtitleStyle,
} from '../types';
import { LANGUAGE_PACKS } from '../data/languagePacks';
import { YallaArabiPairClient } from '../utils/pairClient';
import { SHIELD_PRESETS } from '../data/presets';

interface TvReceiverViewProps {
  onExitTvMode: () => void;
}

const DEFAULT_SHIELD: SyncedShieldPayload = {
  hidden: false,
  coverMode: 'black',
  coverUrl: null,
  audioLevel: 'normal',
};

const DEFAULT_TV_STYLE: TvSubtitleStyle = {
  fontScale: 'xlarge',
  position: 'bottom',
  bgStyle: 'translucent',
  showOriginal: false,
  showMeta: false,
};

const FILTER_LABELS: Record<ProfanityFilterMode, string> = {
  replacement: 'البديل',
  censored: 'مشفّر',
  raw: 'عادي',
};

export const TvReceiverView: React.FC<TvReceiverViewProps> = ({ onExitTvMode }) => {
  const isOverlayParam = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('overlay') === '1';
  }, []);

  const [wsConnected, setWsConnected] = useState(false);
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [phoneConnected, setPhoneConnected] = useState(false);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [subtitle, setSubtitle] = useState<SyncedSubtitlePayload | null>(null);
  const [shield, setShield] = useState<SyncedShieldPayload>(DEFAULT_SHIELD);
  const [activeDialect, setActiveDialect] = useState<DialectId>('sudanese');
  const [tvStyle, setTvStyle] = useState<TvSubtitleStyle>(() => ({
    ...DEFAULT_TV_STYLE,
    bgStyle: isOverlayParam ? 'transparent' : 'translucent',
  }));
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showCornerHud, setShowCornerHud] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const clientRef = useRef<YallaArabiPairClient | null>(null);
  const hudTimerRef = useRef<number | null>(null);

  const pairUrl = useMemo(() => {
    if (!roomCode || typeof window === 'undefined') return '';
    return `${window.location.origin}/?pair=${roomCode}`;
  }, [roomCode]);

  // Apply transparent body when ?overlay=1 so native WebView/OBS sees pure floating Arabic text
  useEffect(() => {
    if (!isOverlayParam) return;
    const prevHtmlBg = document.documentElement.style.background;
    const prevBodyBg = document.body.style.background;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    return () => {
      document.documentElement.style.background = prevHtmlBg;
      document.body.style.background = prevBodyBg;
    };
  }, [isOverlayParam]);

  useEffect(() => {
    const client = new YallaArabiPairClient(
      'tv',
      (msg) => {
        if (msg.type === 'tv:created' && msg.code) {
          setRoomCode(msg.code);
          setPhoneConnected(Boolean(msg.phoneConnected));
          setErrorMsg(null);
        } else if (msg.type === 'pair:status') {
          if (typeof msg.phoneConnected === 'boolean') {
            setPhoneConnected(msg.phoneConnected);
          }
          if (msg.subtitle !== undefined) {
            setSubtitle(msg.subtitle);
          }
          if (msg.shield) {
            setShield(msg.shield);
          }
          if (msg.config) {
            setActiveDialect(msg.config.dialect);
            if (msg.config.tvStyle) {
              setTvStyle(msg.config.tvStyle);
            }
          }
        } else if (msg.type === 'state:subtitle' && msg.subtitle !== undefined) {
          setSubtitle(msg.subtitle);
        } else if (msg.type === 'state:shield' && msg.shield) {
          setShield(msg.shield);
        } else if (msg.type === 'state:config' && msg.config) {
          setActiveDialect(msg.config.dialect);
          if (msg.config.tvStyle) {
            setTvStyle(msg.config.tvStyle);
          }
        } else if (msg.type === 'pair:error' && msg.error) {
          setErrorMsg(msg.error);
        }
      },
      (connected) => {
        setWsConnected(connected);
      }
    );
    clientRef.current = client;
    client.connect();

    return () => {
      client.disconnect();
      clientRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!pairUrl) return;
    let active = true;
    QRCode.toDataURL(pairUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#050506',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl(null);
      });
    return () => {
      active = false;
    };
  }, [pairUrl]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const revealCornerHud = () => {
    setShowCornerHud(true);
    if (hudTimerRef.current !== null) {
      window.clearTimeout(hudTimerRef.current);
    }
    hudTimerRef.current = window.setTimeout(() => {
      setShowCornerHud(false);
    }, 3000);
  };

  useEffect(() => {
    return () => {
      if (hudTimerRef.current !== null) {
        window.clearTimeout(hudTimerRef.current);
      }
    };
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fullscreen may be restricted inside iframe
    }
  };

  const resolvedCoverSrc = useMemo(() => {
    if (shield.coverMode === 'black') return null;
    if (shield.coverUrl) return shield.coverUrl;
    return SHIELD_PRESETS[0].src;
  }, [shield.coverMode, shield.coverUrl]);

  const dialectName =
    LANGUAGE_PACKS.find((p) => p.id === (subtitle?.dialect ?? activeDialect))?.shortLabel ??
    'سوداني';

  const screenBgClass = !phoneConnected
    ? 'bg-[#050506]'
    : tvStyle.bgStyle === 'chroma'
    ? 'bg-[#00b140]'
    : tvStyle.bgStyle === 'transparent' || isOverlayParam
    ? 'bg-transparent'
    : 'bg-black';

  const justifyPosClass =
    tvStyle.position === 'top'
      ? 'justify-start pt-10 sm:pt-14'
      : tvStyle.position === 'center'
      ? 'justify-center'
      : 'justify-end pb-10 sm:pb-14';

  const fontSizeClass =
    tvStyle.fontScale === 'giant'
      ? 'text-4xl sm:text-6xl leading-[1.35]'
      : tvStyle.fontScale === 'xlarge'
      ? 'text-3xl sm:text-5xl leading-[1.4]'
      : 'text-2xl sm:text-4xl leading-[1.45]';

  const subtitleContainerClass =
    tvStyle.bgStyle === 'transparent'
      ? 'px-6 py-2'
      : tvStyle.bgStyle === 'bar'
      ? 'w-full bg-black/95 py-6 px-8 sm:px-14 border-y border-neutral-800'
      : tvStyle.bgStyle === 'chroma'
      ? 'px-8 py-4 rounded-2xl bg-black/80'
      : 'px-8 sm:px-12 py-5 rounded-2xl bg-black/80 backdrop-blur-md border border-white/10';

  return (
    <div
      dir="rtl"
      onMouseMove={revealCornerHud}
      onTouchStart={revealCornerHud}
      className={`fixed inset-0 z-50 ${screenBgClass} text-white flex flex-col select-none overflow-hidden transition-colors`}
    >
      {/* Waiting for QR Scan: Show full setup card with real QR code */}
      {!phoneConnected ? (
        <>
          <header className="px-6 sm:px-10 py-5 flex items-center justify-between gap-4 border-b border-neutral-900 bg-[#050506]">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-[#0b0f0e] border border-neutral-800 overflow-hidden inline-flex items-center justify-center shrink-0">
                <img
                  src="/assets/aistudio/app_icon_preview_b6c2c106.jpg"
                  alt="شعار يلا عربي"
                  className="w-full h-full object-cover scale-[1.68]"
                />
              </span>
              <div>
                <h1 className="text-lg font-bold tracking-tight text-white">
                  يلا عربي — شاشة التلفاز
                </h1>
                <p className="text-xs text-neutral-400">
                  {isOverlayParam
                    ? 'وضع الطبقة الشفافة (Overlay) جاهز للربط بـ QR'
                    : 'ستُعرض الترجمة مباشرة على هذه الشاشة فور ربط الجوال'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs text-neutral-300 tabular-nums px-3 py-1.5 rounded-xl bg-[#0c0c0e] border border-neutral-800">
                {wsConnected ? (
                  <Wifi className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                ) : (
                  <WifiOff className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
                )}
                <span>{wsConnected ? (roomCode ? `غرفة ${roomCode}` : 'متصل') : 'إعادة اتصال...'}</span>
              </span>

              <button
                type="button"
                onClick={toggleFullscreen}
                className="min-h-[40px] px-3 rounded-xl bg-[#0c0c0e] border border-neutral-800 text-neutral-300 hover:text-white inline-flex items-center gap-1.5 text-xs cursor-pointer"
                aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-4 h-4" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">{isFullscreen ? 'خروج' : 'ملء الشاشة'}</span>
              </button>

              <button
                type="button"
                onClick={onExitTvMode}
                className="min-h-[40px] px-3 rounded-xl bg-[#0c0c0e] border border-neutral-800 text-neutral-300 hover:text-white inline-flex items-center gap-1.5 text-xs cursor-pointer"
              >
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
                <span>العودة</span>
              </button>
            </div>
          </header>

          <main className="flex-1 flex flex-col items-center justify-center px-6 py-8 bg-[#050506]">
            <div className="w-full max-w-2xl bg-[#0c0c0e] border border-neutral-800 rounded-3xl p-8 sm:p-10 grid grid-cols-1 sm:grid-cols-2 gap-8 items-center">
              <div className="flex flex-col items-center justify-center gap-4">
                <div className="w-56 h-56 sm:w-64 sm:h-64 rounded-2xl bg-white p-3 flex items-center justify-center">
                  {qrDataUrl ? (
                    <img
                      src={qrDataUrl}
                      alt="رمز QR لربط شاشة التلفاز بتطبيق يلا عربي على الجوال"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-xs text-neutral-600">جاري توليد رمز QR...</span>
                  )}
                </div>
                <div className="text-center">
                  <p className="text-[11px] text-neutral-400">رمز الربط الخاص بهذه الشاشة</p>
                  <p
                    dir="ltr"
                    className="text-3xl sm:text-4xl font-bold tracking-[0.22em] text-white tabular-nums mt-1"
                  >
                    {roomCode ?? '------'}
                  </p>
                </div>
              </div>

              <div className="space-y-4 text-right">
                <div className="inline-flex items-center gap-2 text-emerald-400 text-xs font-semibold">
                  <Smartphone className="w-4 h-4" aria-hidden="true" />
                  <span>الترجمة مباشرة على هذه الشاشة</span>
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-white leading-snug">
                  امسح الرمز من «يلا عربي» على جوالك
                </h2>
                <ol className="space-y-2.5 text-sm text-neutral-300 leading-relaxed list-decimal list-inside">
                  <li>افتح التطبيق على جوالك وأدخل تبويب «تلفاز وQR».</li>
                  <li>امسح هذا الرمز أو أدخل الأرقام الستة.</li>
                  <li>بعد الربط ستختفي هذه القوائم وتظهر الترجمة العربية فقط مباشرة على الشاشة.</li>
                </ol>
                {errorMsg && (
                  <p className="text-xs text-amber-400 pt-2">{errorMsg}</p>
                )}
              </div>
            </div>
          </main>
        </>
      ) : (
        /* Paired PURE TV Subtitle Overlay — zero header clutter */
        <main className={`relative flex-1 flex flex-col items-center ${justifyPosClass} px-4 sm:px-8`}>
          {/* Minimal auto-hiding corner HUD (only visible on hover/tap) */}
          {!shield.hidden && (
            <div
              className={`fixed top-4 left-4 z-40 flex items-center gap-2 transition-opacity duration-200 ${
                showCornerHud ? 'opacity-100' : 'opacity-0 hover:opacity-100'
              }`}
            >
              <span className="px-2.5 py-1.5 rounded-lg bg-black/75 border border-white/10 text-[11px] text-neutral-300 tabular-nums">
                #{roomCode} · {dialectName}
              </span>
              <button
                type="button"
                onClick={toggleFullscreen}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg bg-black/75 border border-white/10 text-neutral-200 hover:text-white cursor-pointer"
                aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
              >
                {isFullscreen ? (
                  <Minimize2 className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
              <button
                type="button"
                onClick={onExitTvMode}
                className="min-h-[36px] px-2.5 inline-flex items-center gap-1 rounded-lg bg-black/75 border border-white/10 text-xs text-neutral-200 hover:text-white cursor-pointer"
              >
                <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                <span>خروج</span>
              </button>
            </div>
          )}

          {/* Direct On-Screen Arabic Subtitle */}
          {subtitle ? (
            <div
              className={`${tvStyle.bgStyle === 'bar' ? 'w-full' : 'max-w-5xl w-full'} flex justify-center`}
            >
              <div className={`${subtitleContainerClass} text-center space-y-2 max-w-full`}>
                {tvStyle.showMeta && (
                  <div className="flex items-center justify-center gap-2.5 text-xs text-emerald-300 font-semibold drop-shadow-[0_2px_4px_rgba(0,0,0,0.95)]">
                    <span>{subtitle.speaker}</span>
                    <span>·</span>
                    <span>{dialectName}</span>
                    <span>·</span>
                    <span>{FILTER_LABELS[subtitle.profanityMode]}</span>
                  </div>
                )}
                <p
                  className={`${fontSizeClass} font-extrabold text-white tracking-tight drop-shadow-[0_3px_10px_rgba(0,0,0,0.98)]`}
                >
                  {subtitle.filteredArabic}
                </p>
                {tvStyle.showOriginal && subtitle.rawText && (
                  <p
                    dir="ltr"
                    className="text-sm sm:text-lg font-medium text-neutral-200/90 drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]"
                  >
                    {subtitle.rawText}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="text-center px-6 py-3 rounded-xl bg-black/60 border border-white/10 text-sm text-neutral-300">
              الشاشة جاهزة — الترجمة العربية ستظهر هنا مباشرة
            </div>
          )}
        </main>
      )}

      {/* Full-Screen «حجب» Blackout / 16:9 Cover Overlay */}
      {shield.hidden && (
        <div
          className="fixed inset-0 z-50 bg-black flex items-center justify-center"
          role="alert"
          aria-live="assertive"
        >
          {resolvedCoverSrc ? (
            <img
              src={resolvedCoverSrc}
              alt="غطاء الحجب على التلفاز"
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="text-center space-y-2 select-none">
              <p className="text-xs tracking-[0.2em] text-neutral-800">
                يلا عربي · حجب نشط
              </p>
            </div>
          )}
          <div className="fixed bottom-4 left-4 text-[11px] text-neutral-700">
            {shield.audioLevel === 'muted'
              ? 'الصوت مكتوم'
              : shield.audioLevel === 'soft'
              ? 'الصوت خافت'
              : ''}
          </div>
        </div>
      )}
    </div>
  );
};
