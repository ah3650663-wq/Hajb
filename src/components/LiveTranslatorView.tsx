import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Gamepad2,
  Mic,
  MicOff,
  Monitor,
  Pause,
  Play,
  Radio,
  ScanText,
  Send,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Tv,
  WifiOff,
} from 'lucide-react';
import {
  CaptureSourceMode,
  DialectId,
  HajbSettings,
  PairedTvState,
  ProfanityFilterMode,
  SubtitleLine,
  SyncedSubtitlePayload,
  TvSubtitleBgStyle,
  TvSubtitleFontScale,
  TvSubtitlePosition,
} from '../types';
import {
  adaptArabicToDialect,
  DIALECT_GAME_DIALOGUES,
  GAME_GLOSSARIES,
  LANGUAGE_PACKS,
  renderDialectPresetLine,
  translateLocallyByDialect,
} from '../data/languagePacks';
import { translateWithFreeNeural, translateWithGemini } from '../utils/geminiTranslator';
import {
  recognizeSubtitleFromSource,
  resetOcrFrameCache,
} from '../utils/ocrEngine';
import { COMBO_LABELS, GamepadStatus } from '../hooks/useGamepad';

interface LiveTranslatorViewProps {
  settings: HajbSettings;
  onUpdateSettings: (next: HajbSettings) => void;
  pairedTv: PairedTvState;
  gamepad: GamepadStatus;
  geminiConfigured: boolean | null;
  screenHidden: boolean;
  onToggleScreen: () => void;
  onSendSubtitleToTv: (payload: SyncedSubtitlePayload | null) => void;
  onNavigateTab: (tab: 'setup' | 'packs' | 'tv' | 'shield') => void;
  openConsoleSignal?: number;
  onLiveStreamActiveChange?: (active: boolean) => void;
}

const FILTER_OPTIONS: { id: ProfanityFilterMode; label: string }[] = [
  { id: 'replacement', label: 'البديل' },
  { id: 'censored', label: 'مشفّر ****' },
  { id: 'raw', label: 'العادي' },
];

export const LiveTranslatorView: React.FC<LiveTranslatorViewProps> = ({
  settings,
  onUpdateSettings,
  pairedTv,
  gamepad,
  geminiConfigured,
  screenHidden,
  onToggleScreen,
  onSendSubtitleToTv,
  onNavigateTab,
  openConsoleSignal = 0,
  onLiveStreamActiveChange,
}) => {
  const activeConsoleConfig = settings.remotePlayConfig[settings.activeConsole];
  const isConsolePaired = Boolean(activeConsoleConfig.isPaired);
  const platformLabel = settings.activeConsole === 'playstation' ? 'PlayStation' : 'Xbox';
  const [captureMode, setCaptureMode] = useState<CaptureSourceMode>(() =>
    activeConsoleConfig.isPaired ? 'bridge' : 'demo'
  );
  const [bridgeConnected, setBridgeConnected] = useState(false);
  const [ocrRunning, setOcrRunning] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrStatus, setOcrStatus] = useState(() =>
    activeConsoleConfig.isPaired
      ? `تم ربط ${platformLabel} (${activeConsoleConfig.consoleIp}) — الشاشة معروضة بالأسفل.`
      : 'جاهز لبدء القراءة من الشاشة أو المعاينة.'
  );
  const [demoIndex, setDemoIndex] = useState(0);
  const [customInput, setCustomInput] = useState('');
  const [translatingInput, setTranslatingInput] = useState(false);
  const [liveLine, setLiveLine] = useState<SubtitleLine>(() =>
    renderDialectPresetLine(
      DIALECT_GAME_DIALOGUES[0],
      settings.activeDialect,
      settings.profanityMode,
      settings.customFunnyWords
    )
  );
  const [recentLines, setRecentLines] = useState<SubtitleLine[]>([]);
  const [showRoiControls, setShowRoiControls] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const demoCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const ocrBusyRef = useRef(false);

  const activeGlossaryEntries = useMemo(() => {
    const profile = GAME_GLOSSARIES.find((g) => g.id === settings.activeGameGlossary);
    return [...(profile?.entries ?? []), ...settings.customGlossary];
  }, [settings.activeGameGlossary, settings.customGlossary]);

  const activePack = useMemo(
    () => LANGUAGE_PACKS.find((p) => p.id === settings.activeDialect) ?? LANGUAGE_PACKS[0],
    [settings.activeDialect]
  );

  const stopMediaStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
      videoRef.current.removeAttribute('src');
    }
  }, []);

  useEffect(() => {
    return () => stopMediaStream();
  }, [stopMediaStream]);

  // Draw live demo English game subtitle onto canvas so users can test OCR immediately
  useEffect(() => {
    if (captureMode !== 'demo') return;
    const canvas = demoCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const item = DIALECT_GAME_DIALOGUES[demoIndex % DIALECT_GAME_DIALOGUES.length];
    const w = 960;
    const h = 540;
    canvas.width = w;
    canvas.height = h;

    // Night road / Remote Play stylized scene backdrop
    const bg = ctx.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#090b10');
    bg.addColorStop(0.55, '#131722');
    bg.addColorStop(1, '#07080a');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    // Subtle perspective road lines
    ctx.strokeStyle = 'rgba(255,255,255,0.08)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(w * 0.42, h * 0.42);
    ctx.lineTo(w * 0.1, h);
    ctx.moveTo(w * 0.58, h * 0.42);
    ctx.lineTo(w * 0.9, h);
    ctx.stroke();

    // Subtle HUD marker
    ctx.fillStyle = 'rgba(16,185,129,0.22)';
    ctx.fillRect(32, 28, 178, 30);
    ctx.fillStyle = '#d1fae5';
    ctx.font = 'bold 14px sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(
      settings.activeConsole === 'playstation' ? 'PS5 REMOTE PLAY · DEMO' : 'XBOX REMOTE PLAY · DEMO',
      44,
      48
    );

    // Subtitle box positioned inside bottom ROI band
    ctx.fillStyle = 'rgba(0,0,0,0.82)';
    ctx.fillRect(72, h * 0.77, w - 144, 82);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 25px sans-serif';
    ctx.textAlign = 'center';
    const words = item.english.split(' ');
    const mid = Math.ceil(words.length / 2);
    if (item.english.length > 48) {
      ctx.fillText(words.slice(0, mid).join(' '), w / 2, h * 0.83);
      ctx.fillText(words.slice(mid).join(' '), w / 2, h * 0.89);
    } else {
      ctx.fillText(item.english, w / 2, h * 0.86);
    }
  }, [captureMode, demoIndex, settings.activeConsole]);

  // Re-render current demo subtitle instantly when dialect or profanity mode changes
  useEffect(() => {
    if (captureMode === 'demo') {
      const item = DIALECT_GAME_DIALOGUES[demoIndex % DIALECT_GAME_DIALOGUES.length];
      const next = renderDialectPresetLine(
        item,
        settings.activeDialect,
        settings.profanityMode,
        settings.customFunnyWords
      );
      setLiveLine(next);
      onSendSubtitleToTv({
        speaker: next.speaker,
        rawText: next.rawText,
        filteredArabic: next.filteredArabic,
        dialect: settings.activeDialect,
        profanityMode: settings.profanityMode,
        timestamp: next.timestamp,
      });
    }
  }, [
    captureMode,
    demoIndex,
    onSendSubtitleToTv,
    settings.activeDialect,
    settings.customFunnyWords,
    settings.profanityMode,
  ]);

  const pushTranslatedLine = useCallback(
    (line: SubtitleLine) => {
      setLiveLine(line);
      setRecentLines((prev) => [line, ...prev].slice(0, 8));
      onSendSubtitleToTv({
        speaker: line.speaker,
        rawText: line.rawText,
        filteredArabic: line.filteredArabic,
        dialect: settings.activeDialect,
        profanityMode: settings.profanityMode,
        timestamp: line.timestamp,
      });
    },
    [onSendSubtitleToTv, settings.activeDialect, settings.profanityMode]
  );

  const runTranslateText = useCallback(
    async (rawText: string, speaker: string, fromOcr = false) => {
      const clean = rawText.trim();
      if (!clean) return;

      const local = translateLocallyByDialect({
        text: clean,
        dialect: settings.activeDialect,
        mode: settings.profanityMode,
        customFunnyWords: settings.customFunnyWords,
        customBlockedWords: settings.customBlockedWords,
        glossary: activeGlossaryEntries,
      });

      const baseLine: SubtitleLine = {
        id: `sub-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        speaker,
        rawText: clean,
        filteredArabic: local.translatedArabic,
        replacedCount: local.replacedCount,
        detectedCategories: local.detectedCategories,
        dialect: settings.activeDialect,
        translationSource: local.fromCache ? 'cache' : fromOcr ? 'ocr_local' : 'local',
        timestamp: new Date().toLocaleTimeString('ar-EG', {
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hour12: false,
        }),
      };

      // Step 1: Push instant local result immediately (0 ms lag) only if already mostly Arabic or cached
      const hasRemainingEnglish = /[a-zA-Z]{2,}/.test(local.translatedArabic);
      if (!hasRemainingEnglish || local.fromCache) {
        pushTranslatedLine(baseLine);
      } else {
        setLiveLine(baseLine);
      }

      // Step 2: Optional Gemini Free Tier upgrade when GEMINI_API_KEY is configured on server
      if (settings.aiLiveTranslationEnabled && geminiConfigured === true) {
        try {
          const aiRes = await translateWithGemini({
            text: clean,
            mode: settings.profanityMode,
            dialect: settings.activeDialect,
            customReplacements: settings.customFunnyWords,
            customBlockedWords: settings.customBlockedWords,
          });
          pushTranslatedLine({
            ...baseLine,
            filteredArabic: aiRes.translatedArabic,
            replacedCount: aiRes.replacedCount,
            detectedCategories: aiRes.detectedCategories,
            translationSource: 'gemini',
          });
          return;
        } catch {
          // Fall through cleanly to 100% free neural MT below
        }
      }

      // Step 3: 100% Free Neural Translation (/api/translate/free — zero API key!) + Dialect Adapter
      if (hasRemainingEnglish || !local.fromCache) {
        try {
          const freeRes = await translateWithFreeNeural(clean);
          const adapted = adaptArabicToDialect(
            freeRes.translatedArabic,
            settings.activeDialect
          );
          const postFiltered = translateLocallyByDialect({
            text: adapted,
            dialect: settings.activeDialect,
            mode: settings.profanityMode,
            customFunnyWords: settings.customFunnyWords,
            customBlockedWords: settings.customBlockedWords,
            glossary: activeGlossaryEntries,
          });
          pushTranslatedLine({
            ...baseLine,
            filteredArabic: postFiltered.translatedArabic,
            replacedCount: local.replacedCount + postFiltered.replacedCount,
            detectedCategories: Array.from(
              new Set([...local.detectedCategories, ...postFiltered.detectedCategories])
            ),
            translationSource: freeRes.source === 'free_cache' ? 'cache' : 'free_neural',
          });
        } catch {
          // Graceful offline fallback: keep instant local translation
          if (hasRemainingEnglish) pushTranslatedLine(baseLine);
        }
      }
    },
    [
      activeGlossaryEntries,
      geminiConfigured,
      pushTranslatedLine,
      settings.activeDialect,
      settings.aiLiveTranslationEnabled,
      settings.customBlockedWords,
      settings.customFunnyWords,
      settings.profanityMode,
    ]
  );

  // Free live voice recognition (browser built-in SpeechRecognition — $0, no API key)
  const [micListening, setMicListening] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const toggleLiveMic = () => {
    if (micListening && recognitionRef.current) {
      recognitionRef.current.stop();
      recognitionRef.current = null;
      setMicListening(false);
      setOcrStatus('توقف الاستماع الصوتي المباشر.');
      return;
    }

    const SpeechCtor =
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
        .SpeechRecognition ||
      (window as unknown as { SpeechRecognition?: new () => any; webkitSpeechRecognition?: new () => any })
        .webkitSpeechRecognition;

    if (!SpeechCtor) {
      setOcrStatus('المتصفح الحالي لا يدعم الاستماع الصوتي المباشر. استخدم قراءة النص (OCR) أو Chrome.');
      return;
    }

    try {
      const rec = new SpeechCtor();
      rec.lang = 'en-US';
      rec.continuous = true;
      rec.interimResults = false;

      rec.onresult = (event: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => {
        const last = event.results[event.results.length - 1];
        const transcript = last?.[0]?.transcript?.trim();
        if (transcript && last.isFinal) {
          setOcrStatus(`التقاط صوتي: «${transcript.slice(0, 48)}»`);
          void runTranslateText(transcript, 'استماع صوتي', false);
        }
      };

      rec.onerror = () => {
        setMicListening(false);
        recognitionRef.current = null;
        setOcrStatus('تعذر تشغيل الميكروفون أو تم رفض الإذن.');
      };

      rec.onend = () => {
        setMicListening(false);
        recognitionRef.current = null;
      };

      rec.start();
      recognitionRef.current = rec;
      setMicListening(true);
      setOcrStatus('الاستماع الصوتي الحي نشط — يُترجم كلام اللعبة مباشرة إلى شاشة التلفاز.');
    } catch {
      setMicListening(false);
      setOcrStatus('تعذر بدء الاستماع الصوتي.');
    }
  };

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
    };
  }, []);

  const startScreenCapture = async () => {
    stopMediaStream();
    resetOcrFrameCache();
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      setOcrStatus('المتصفح الحالي لا يدعم مشاركة الشاشة (getDisplayMedia). استخدم الكاميرا أو المعاينة.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 15, max: 30 } },
        audio: false,
      });
      streamRef.current = stream;
      setCaptureMode('screen');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      stream.getVideoTracks()[0]?.addEventListener('ended', () => {
        setOcrRunning(false);
        setCaptureMode('demo');
        setOcrStatus('توقفت مشاركة الشاشة — عدت إلى مشهد المعاينة.');
      });
      setOcrRunning(true);
      setOcrStatus('تم ربط نافذة Remote Play — القراءة المحلية (OCR) تعمل مجاناً.');
    } catch {
      setOcrStatus('تم إلغاء مشاركة الشاشة أو لم يُمنح الإذن.');
    }
  };

  const startCameraCapture = async () => {
    stopMediaStream();
    resetOcrFrameCache();
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setOcrStatus('الكاميرا غير متاحة على هذا الجهاز.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      streamRef.current = stream;
      setCaptureMode('camera');
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setOcrRunning(true);
      setOcrStatus('الكاميرا موجهة لشريط الترجمة — جاري القراءة المحلية.');
    } catch {
      setOcrStatus('تعذر تشغيل الكاميرا. تحقق من صلاحية المتصفح.');
    }
  };

  const [bridgeError, setBridgeError] = useState(false);
  const [bridgeAttempted, setBridgeAttempted] = useState(false);

  const activeBridgeUrl =
    activeConsoleConfig.localStreamUrl.trim() ||
    (settings.activeConsole === 'playstation'
      ? 'http://127.0.0.1:4100/stream'
      : 'http://127.0.0.1:4200/stream');

  const lastHandledSignalRef = useRef(0);

  // Switch straight to PlayStation/Xbox screen stage when user links console from ReadinessHub
  useEffect(() => {
    if (openConsoleSignal > lastHandledSignalRef.current) {
      lastHandledSignalRef.current = openConsoleSignal;
      setBridgeError(false);
      setBridgeAttempted(false);
      setBridgeConnected(false);
      setCaptureMode('bridge');
      setOcrStatus(
        isConsolePaired
          ? `شاشة ${platformLabel} (${activeConsoleConfig.consoleIp}) جاهزة — اختر مصدر الصورة أو شغّل البث المحلي.`
          : `أدخل إعدادات ${platformLabel} أو التقط نافذة Remote Play مباشرة.`
      );
    }
  }, [activeConsoleConfig.consoleIp, isConsolePaired, openConsoleSignal, platformLabel]);

  // Automatically report live video stream state upward to ReadinessHubView
  useEffect(() => {
    const active =
      captureMode === 'screen' ||
      captureMode === 'camera' ||
      (captureMode === 'bridge' && bridgeConnected);
    onLiveStreamActiveChange?.(active);
  }, [bridgeConnected, captureMode, onLiveStreamActiveChange]);

  const startBridgeCapture = () => {
    setOcrRunning(false);
    stopMediaStream();
    resetOcrFrameCache();
    setBridgeError(false);
    setBridgeAttempted(false);
    setBridgeConnected(false);
    setCaptureMode('bridge');
    setOcrStatus(
      `شاشة ${platformLabel} جاهزة للربط على ${activeBridgeUrl}. اضغط «تشغيل البث المحلي» أو «عرض شاشة ${platformLabel}».`
    );
  };

  const switchToDemo = () => {
    setOcrRunning(false);
    setBridgeError(false);
    setBridgeConnected(false);
    stopMediaStream();
    resetOcrFrameCache();
    setCaptureMode('demo');
    setOcrStatus('مشهد المعاينة التفاعلية جاهز لاختبار التعريب والحجب فوراً.');
  };

  // Real OCR polling loop (crops bottom ROI only, skips unchanged frames)
  useEffect(() => {
    if (!ocrRunning) return;
    if (captureMode === 'demo') {
      const timer = window.setInterval(() => {
        setDemoIndex((prev) => (prev + 1) % DIALECT_GAME_DIALOGUES.length);
      }, Math.max(2400, settings.ocrIntervalMs * 2));
      return () => window.clearInterval(timer);
    }

    const interval = window.setInterval(async () => {
      if (ocrBusyRef.current) return;
      const src = videoRef.current;
      if (!src || src.readyState < 2) return;
      ocrBusyRef.current = true;
      setOcrBusy(true);
      try {
        const res = await recognizeSubtitleFromSource(
          src,
          settings.roiTopPercent,
          settings.roiHeightPercent
        );
        if (res && !res.skipped && res.text.length >= 3) {
          setOcrStatus(`تم التقاط نص: «${res.text.slice(0, 48)}»`);
          await runTranslateText(res.text, 'قراءة OCR', true);
        }
      } catch {
        setOcrStatus('تعذر تشغيل محرك OCR حالياً — يمكنك تجربة النص اليدوي أو المعاينة.');
        setOcrRunning(false);
      } finally {
        ocrBusyRef.current = false;
        setOcrBusy(false);
      }
    }, Math.max(1000, settings.ocrIntervalMs));

    return () => window.clearInterval(interval);
  }, [
    captureMode,
    ocrRunning,
    runTranslateText,
    settings.ocrIntervalMs,
    settings.roiHeightPercent,
    settings.roiTopPercent,
  ]);

  const handleManualTranslate = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = customInput.trim();
    if (!text) return;
    setTranslatingInput(true);
    try {
      await runTranslateText(text, 'اختبار فوري', false);
      setCustomInput('');
    } finally {
      setTranslatingInput(false);
    }
  };

  const handleSelectDialect = (id: DialectId) => {
    if (!settings.installedPacks.includes(id)) {
      onNavigateTab('packs');
      return;
    }
    onUpdateSettings({ ...settings, activeDialect: id });
  };

  return (
    <div className="space-y-6">
      {/* Compact Workspace Summary Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-neutral-900 dark:text-white">
            التعريب الحي للألعاب
          </h1>
          <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400 mt-0.5">
            قراءة نصوص اللعبة محلياً بدون تكلفة ومزامنتها مباشرة مع شاشة التلفاز ودرع «حجب».
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <button
            type="button"
            onClick={() => onNavigateTab('tv')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition-colors cursor-pointer ${
              pairedTv.tvConnected
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-white dark:bg-[#0c0c0e] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
            }`}
          >
            {pairedTv.tvConnected ? (
              <Tv className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <WifiOff className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span className="tabular-nums">
              {pairedTv.tvConnected && pairedTv.roomCode
                ? `تلفاز متصل #${pairedTv.roomCode}`
                : 'اربط التلفاز بـ QR'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('setup')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition-colors cursor-pointer ${
              isConsolePaired || bridgeConnected
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-white dark:bg-[#0c0c0e] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
            }`}
          >
            <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {bridgeConnected
                ? `${platformLabel} يبث الآن`
                : isConsolePaired
                ? `${platformLabel} مربوط`
                : `ربط ${platformLabel}`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('setup')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border transition-colors cursor-pointer ${
              gamepad.connected
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300'
                : 'bg-white dark:bg-[#0c0c0e] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
            }`}
          >
            <Gamepad2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {gamepad.connected
                ? gamepad.controllerType === 'playstation'
                  ? 'يد PlayStation متصلة'
                  : gamepad.controllerType === 'xbox'
                  ? 'يد Xbox متصلة'
                  : 'يد تحكم متصلة'
                : 'بانتظار اليد (بلوتوث)'}
            </span>
          </button>
        </div>
      </div>

      {/* Main Two-Column Living-Room Translation Desk */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left/Primary Stage (Video/Canvas Preview + Live Arabic Subtitle) */}
        <section className="lg:col-span-8 bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl overflow-hidden">
          {/* Source Selector Bar */}
          <div className="px-4 py-3 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={switchToDemo}
                className={`min-h-[36px] px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  captureMode === 'demo'
                    ? 'bg-neutral-900 dark:bg-white text-white dark:text-neutral-950'
                    : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                }`}
              >
                مشهد تجريبي
              </button>
              <button
                type="button"
                onClick={startBridgeCapture}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  captureMode === 'bridge'
                    ? 'bg-emerald-600 text-white'
                    : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                }`}
              >
                <Radio className="w-3.5 h-3.5" aria-hidden="true" />
                <span>شاشة {platformLabel}</span>
              </button>
              <button
                type="button"
                onClick={startScreenCapture}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  captureMode === 'screen'
                    ? 'bg-emerald-600 text-white'
                    : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                }`}
              >
                <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                <span>مشاركة نافذة</span>
              </button>
              <button
                type="button"
                onClick={startCameraCapture}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  captureMode === 'camera'
                    ? 'bg-emerald-600 text-white'
                    : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                }`}
              >
                <Camera className="w-3.5 h-3.5" aria-hidden="true" />
                <span>كاميرا</span>
              </button>
              <button
                type="button"
                onClick={toggleLiveMic}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
                  micListening
                    ? 'bg-red-600 text-white'
                    : 'text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                }`}
              >
                {micListening ? (
                  <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{micListening ? 'إيقاف الصوت' : 'استماع صوتي'}</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowRoiControls((v) => !v)}
                className="min-h-[36px] inline-flex items-center gap-1 px-2.5 text-xs rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                <span>منطقة النص</span>
              </button>

              <button
                type="button"
                onClick={() => setOcrRunning((v) => !v)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 px-3 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                  ocrRunning
                    ? 'bg-amber-500 hover:bg-amber-600 text-neutral-950'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                {ocrRunning ? (
                  <>
                    <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>إيقاف مؤقت</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>ابدأ القراءة</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 16:9 Stage with Adjustable OCR ROI Overlay + Live Hajb Preview */}
          <div
            className={`relative bg-[#050506] overflow-hidden ${
              captureMode === 'bridge' && (!bridgeAttempted || bridgeError) && !screenHidden
                ? 'min-h-[320px] sm:min-h-0 sm:aspect-video'
                : 'aspect-video'
            }`}
          >
            {captureMode === 'demo' ? (
              <canvas
                ref={demoCanvasRef}
                className="w-full h-full object-cover"
                aria-label="مشهد تجريبي لترجمة الألعاب"
              />
            ) : captureMode === 'bridge' ? (
              !bridgeAttempted || bridgeError ? (
                <div className="relative w-full min-h-[320px] sm:min-h-0 sm:h-full flex flex-col justify-between gap-4 bg-gradient-to-b from-[#070b14] via-[#0a0f18] to-[#050506] p-4 sm:p-6">
                  {/* Authentic top HUD bar inside the PlayStation / Xbox screen */}
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-black/70 border border-white/10 text-white">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isConsolePaired ? 'bg-emerald-400' : 'bg-amber-400'
                        }`}
                      />
                      <span className="font-bold">
                        {activeConsoleConfig.consoleName || `${platformLabel} Remote Play`}
                      </span>
                      <span className="text-neutral-400 tabular-nums" dir="ltr">
                        {activeConsoleConfig.consoleIp} · {activeConsoleConfig.resolution} ·{' '}
                        {activeConsoleConfig.fps}fps
                      </span>
                    </div>

                    <div
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border ${
                        gamepad.connected
                          ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                          : 'bg-black/70 border-white/10 text-neutral-300'
                      }`}
                    >
                      <Gamepad2 className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        {gamepad.connected
                          ? `${gamepad.controllerType === 'playstation' ? 'DualSense' : gamepad.controllerType === 'xbox' ? 'Xbox Pad' : 'كنترولر'} متصل تلقائياً`
                          : 'بانتظار اليد بلوتوث'}
                      </span>
                    </div>
                  </div>

                  {/* Center real-state message + 1-click live video input buttons */}
                  <div className="flex flex-col items-center justify-center gap-2.5 text-center my-auto px-2">
                    <p className="text-sm sm:text-base font-bold text-white">
                      {bridgeError
                        ? `تعذر التقاط إشارة الفيديو من ${activeBridgeUrl}`
                        : isConsolePaired
                        ? `تم ربط ${platformLabel} — اختر عرض الصورة الحية الآن`
                        : `شاشة ${platformLabel} المباشرة`}
                    </p>
                    <p className="text-[11px] sm:text-xs text-neutral-300/90 max-w-lg leading-relaxed">
                      {bridgeError
                        ? `شغّل جسر ${settings.activeConsole === 'playstation' ? 'chiaki-ng' : 'Greenlight WebRTC'} المحلي ثم أعد المحاولة، أو اعرض نافذة PlayStation/HDMI مباشرة.`
                        : `لتظهر صورة اللعبة الحية هنا، شغّل البث المحلي (${settings.activeConsole === 'playstation' ? 'chiaki-ng' : 'Greenlight'}) أو شارك نافذة Remote Play / HDMI مباشرة.`}
                    </p>
                    <div className="flex flex-wrap justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setBridgeError(false);
                          setBridgeConnected(false);
                          setBridgeAttempted(true);
                          setOcrStatus(`جاري الاتصال بـ ${activeBridgeUrl}...`);
                        }}
                        className="min-h-[38px] px-4 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                      >
                        {bridgeError ? 'إعادة الاتصال بالبث' : 'تشغيل البث المحلي'}
                      </button>
                      <button
                        type="button"
                        onClick={startScreenCapture}
                        className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 text-xs font-semibold rounded-xl bg-white/10 hover:bg-white/20 border border-white/20 text-white cursor-pointer"
                      >
                        <Monitor className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>مشاركة شاشة {platformLabel} / HDMI</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onNavigateTab('setup')}
                        className="min-h-[38px] px-3.5 text-xs font-medium rounded-xl border border-neutral-700 text-neutral-200 hover:bg-white/5 cursor-pointer"
                      >
                        إعدادات الربط والجسر
                      </button>
                    </div>
                  </div>

                  {/* Live Arabic subtitle overlay rendered directly inside the PlayStation/Xbox screen */}
                  <div className="flex justify-center pb-1">
                    <div className="max-w-2xl px-4 py-2 rounded-xl bg-black/80 border border-white/10 text-center">
                      <p className="text-sm sm:text-base font-bold text-white leading-snug">
                        {liveLine.filteredArabic}
                      </p>
                    </div>
                  </div>
                </div>
              ) : (
                <video
                  ref={videoRef}
                  src={activeBridgeUrl}
                  autoPlay
                  playsInline
                  muted
                  crossOrigin="anonymous"
                  onError={() => {
                    setBridgeError(true);
                    setBridgeConnected(false);
                    setOcrStatus('لم يتم العثور على بث محلي نشط على الرابط المحدد.');
                  }}
                  onCanPlay={() => {
                    setBridgeError(false);
                    setBridgeConnected(true);
                    setOcrRunning(true);
                    setOcrStatus(`تم عرض شاشة ${platformLabel} الحية — التعريب والقراءة نشطان.`);
                  }}
                  className="w-full h-full object-contain bg-black"
                />
              )
            ) : (
              <video
                ref={videoRef}
                playsInline
                muted
                className="w-full h-full object-contain bg-black"
              />
            )}

            {/* Live Arabic subtitle overlay on real active video stream */}
            {!screenHidden &&
              (captureMode === 'screen' ||
                captureMode === 'camera' ||
                (captureMode === 'bridge' && bridgeConnected)) && (
                <div className="pointer-events-none absolute inset-x-4 bottom-4 flex justify-center">
                  <div className="max-w-3xl px-5 py-2.5 rounded-xl bg-black/80 backdrop-blur-sm border border-white/10 text-center">
                    <p className="text-base sm:text-2xl font-extrabold text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)]">
                      {liveLine.filteredArabic}
                    </p>
                  </div>
                </div>
              )}

            {/* ROI Box Overlay (shown on demo or active live video, not over paired placeholder controls) */}
            {!screenHidden && (captureMode !== 'bridge' || bridgeConnected) && (
              <div
                style={{
                  top: `${settings.roiTopPercent}%`,
                  height: `${settings.roiHeightPercent}%`,
                }}
                className="pointer-events-none absolute inset-x-[6%] border-2 border-dashed border-emerald-400/75 rounded-lg"
              >
                <span className="absolute -top-5 right-1 text-[10px] font-medium px-1.5 py-0.5 rounded bg-emerald-600 text-white">
                  منطقة قراءة النص (OCR)
                </span>
              </div>
            )}

            {/* Active Hajb Shield Preview */}
            {screenHidden && (
              <div className="absolute inset-0 bg-black flex flex-col items-center justify-center gap-3 p-6 text-center">
                <Shield className="w-10 h-10 text-emerald-400" aria-hidden="true" />
                <p className="text-base font-bold text-white">«حجب» نشط الآن على التلفاز</p>
                <button
                  type="button"
                  onClick={onToggleScreen}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white"
                >
                  إظهار الشاشة والعودة للتعريب
                </button>
              </div>
            )}
          </div>

          {/* Optional ROI Sliders */}
          {showRoiControls && (
            <div className="px-4 py-3 border-t border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#070708] grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <label className="space-y-1.5 block">
                <div className="flex justify-between text-neutral-600 dark:text-neutral-300">
                  <span>ارتفاع شريط النص من الأعلى</span>
                  <span className="tabular-nums font-semibold">{settings.roiTopPercent}%</span>
                </div>
                <input
                  type="range"
                  min={45}
                  max={85}
                  value={settings.roiTopPercent}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, roiTopPercent: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-600"
                />
              </label>
              <label className="space-y-1.5 block">
                <div className="flex justify-between text-neutral-600 dark:text-neutral-300">
                  <span>سماكة منطقة القراءة</span>
                  <span className="tabular-nums font-semibold">{settings.roiHeightPercent}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={35}
                  value={settings.roiHeightPercent}
                  onChange={(e) =>
                    onUpdateSettings({ ...settings, roiHeightPercent: Number(e.target.value) })
                  }
                  className="w-full accent-emerald-600"
                />
              </label>
            </div>
          )}

          {/* Active Arabic Subtitle Output Card (synced straight to TV) */}
          <div className="p-4 sm:p-5 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <div className="flex items-center gap-2">
                <ScanText className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>
                  {pairedTv.tvConnected
                    ? `يُعرض الآن مباشرة على التلفاز (#${pairedTv.roomCode})`
                    : 'معاينة الجملة قبل إرسالها للتلفاز'}
                </span>
                <span className="text-neutral-300 dark:text-neutral-700">·</span>
                <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                  {activePack.shortLabel}
                </span>
                {ocrBusy && <span className="text-amber-500">جاري القراءة...</span>}
              </div>
              <div className="flex items-center gap-2">
                {pairedTv.tvConnected && (
                  <button
                    type="button"
                    onClick={() => onSendSubtitleToTv(null)}
                    className="text-xs text-neutral-500 hover:text-red-500 cursor-pointer"
                  >
                    مسح من التلفاز
                  </button>
                )}
                <span className="tabular-nums">{liveLine.timestamp}</span>
              </div>
            </div>

            <div className="p-4 rounded-xl bg-neutral-50 dark:bg-[#050506] border border-neutral-200 dark:border-neutral-800 space-y-1.5">
              <p className="text-lg sm:text-xl font-bold text-neutral-900 dark:text-white leading-relaxed">
                {liveLine.filteredArabic}
              </p>
              <p dir="ltr" className="text-xs text-neutral-500 dark:text-neutral-400 text-right">
                {liveLine.rawText}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
              <span>{ocrStatus}</span>
              {captureMode === 'demo' && (
                <button
                  type="button"
                  onClick={() => setDemoIndex((prev) => (prev + 1) % DIALECT_GAME_DIALOGUES.length)}
                  className="text-emerald-600 dark:text-emerald-400 hover:underline font-medium cursor-pointer"
                >
                  الجملة التالية في المعاينة
                </button>
              )}
            </div>
          </div>
        </section>

        {/* Right Controls Rail */}
        <aside className="lg:col-span-4 space-y-4">
          {/* Dialect & Filter Selector */}
          <div className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                اللهجة ومستوى الفلتر
              </h2>
              <button
                type="button"
                onClick={() => onNavigateTab('packs')}
                className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
              >
                إدارة الحزم
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {LANGUAGE_PACKS.map((pack) => {
                const installed = settings.installedPacks.includes(pack.id);
                const active = settings.activeDialect === pack.id;
                return (
                  <button
                    key={pack.id}
                    type="button"
                    onClick={() => handleSelectDialect(pack.id)}
                    className={`min-h-[40px] px-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                      active
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : installed
                        ? 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:border-emerald-500/50'
                        : 'bg-neutral-50/50 dark:bg-[#070708] border-dashed border-neutral-300 dark:border-neutral-800 text-neutral-400'
                    }`}
                  >
                    {pack.shortLabel}
                    {!installed && ' +'}
                  </button>
                );
              })}
            </div>

            <div className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2">
              <p className="text-xs text-neutral-500 dark:text-neutral-400">مستوى تصفية الألفاظ:</p>
              <div className="grid grid-cols-3 gap-1.5">
                {FILTER_OPTIONS.map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, profanityMode: opt.id })}
                    className={`min-h-[40px] px-2 text-xs font-medium rounded-xl border transition-colors cursor-pointer ${
                      settings.profanityMode === opt.id
                        ? 'bg-neutral-900 dark:bg-white border-neutral-900 dark:border-white text-white dark:text-neutral-950'
                        : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Direct TV Screen Display Controls */}
          <div className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Tv className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                  شكل الترجمة على شاشة التلفاز
                </h2>
              </div>
              <a
                href={
                  typeof window !== 'undefined'
                    ? `${window.location.origin}/?mode=tv&overlay=1`
                    : '/?mode=tv&overlay=1'
                }
                target="_blank"
                rel="noopener noreferrer"
                className="text-[11px] text-emerald-600 dark:text-emerald-400 hover:underline font-medium whitespace-nowrap"
              >
                فتح الشاشة ↗
              </a>
            </div>

            <div className="space-y-2 text-xs">
              <span className="text-neutral-500 dark:text-neutral-400">حجم الخط:</span>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  ['large', 'كبير'],
                  ['xlarge', 'ضخم'],
                  ['giant', 'عملاق'],
                ] as [TvSubtitleFontScale, string][]).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        tvSubtitleStyle: { ...settings.tvSubtitleStyle, fontScale: val },
                      })
                    }
                    className={`min-h-[36px] rounded-lg border font-medium cursor-pointer ${
                      settings.tvSubtitleStyle.fontScale === val
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <span className="text-neutral-500 dark:text-neutral-400">الموقع على الشاشة:</span>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  ['bottom', 'أسفل'],
                  ['center', 'وسط'],
                  ['top', 'أعلى'],
                ] as [TvSubtitlePosition, string][]).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        tvSubtitleStyle: { ...settings.tvSubtitleStyle, position: val },
                      })
                    }
                    className={`min-h-[36px] rounded-lg border font-medium cursor-pointer ${
                      settings.tvSubtitleStyle.position === val
                        ? 'bg-neutral-900 dark:bg-white border-neutral-900 dark:border-white text-white dark:text-neutral-950'
                        : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <span className="text-neutral-500 dark:text-neutral-400">خلفية الترجمة:</span>
              <div className="grid grid-cols-2 gap-1.5">
                {([
                  ['transparent', 'شفاف تماماً'],
                  ['translucent', 'شبه شفاف'],
                  ['bar', 'شريط أسود'],
                  ['chroma', 'كروما خضراء'],
                ] as [TvSubtitleBgStyle, string][]).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        tvSubtitleStyle: { ...settings.tvSubtitleStyle, bgStyle: val },
                      })
                    }
                    className={`min-h-[36px] rounded-lg border font-medium cursor-pointer ${
                      settings.tvSubtitleStyle.bgStyle === val
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-neutral-50 dark:bg-[#070708] border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 pt-2 border-t border-neutral-200 dark:border-neutral-800 text-xs text-neutral-700 dark:text-neutral-300 cursor-pointer">
              <span>إظهار النص الإنجليزي الأصلي على الشاشة</span>
              <input
                type="checkbox"
                checked={settings.tvSubtitleStyle.showOriginal}
                onChange={(e) =>
                  onUpdateSettings({
                    ...settings,
                    tvSubtitleStyle: {
                      ...settings.tvSubtitleStyle,
                      showOriginal: e.target.checked,
                    },
                  })
                }
                className="w-4 h-4 accent-emerald-600"
              />
            </label>
          </div>

          {/* Instant Manual Phrase Tester */}
          <div className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
                جرّب ترجمة أي جملة فوراً
              </h2>
            </div>
            <form onSubmit={handleManualTranslate} className="space-y-2">
              <input
                type="text"
                dir="ltr"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                placeholder="Example: Watch out! The cops are behind us"
                className="w-full min-h-[44px] px-3 text-xs bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
              />
              <button
                type="submit"
                disabled={translatingInput || !customInput.trim()}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-1.5 text-xs font-semibold rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{translatingInput ? 'جاري التعريب...' : `ترجم وأرسل للتلفاز (${activePack.shortLabel})`}</span>
              </button>
            </form>
            <p className="text-[11px] text-neutral-500 dark:text-neutral-400 leading-relaxed">
              {geminiConfigured
                ? 'يعمل بالترجمة العصبية المجانية + ترقية تلقائية عبر Gemini AI (الفئة المجانية) مع محوّل اللهجات المحلي.'
                : 'يعمل الآن بمحرك ترجمة عصبية مجاني 100% بدون مفتاح API + محوّل اللهجات المحلي وذاكرة سريعة للتكرار.'}
            </p>
          </div>

          {/* Controller Shortcut Card */}
          <div className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-neutral-900 dark:text-white">
                اختصار «حجب» من الكنترولر
              </span>
              {gamepad.connected && (
                <CheckCircle2 className="w-4 h-4 text-emerald-500" aria-hidden="true" />
              )}
            </div>
            <p className="text-xs text-neutral-600 dark:text-neutral-400">
              {COMBO_LABELS[settings.controllerShieldCombo]}
            </p>
            <button
              type="button"
              onClick={() => onNavigateTab('shield')}
              className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline font-medium"
            >
              فتح إعدادات درع «حجب» والمؤقت ←
            </button>
          </div>
        </aside>
      </div>

      {/* Recent Subtitles Feed */}
      {recentLines.length > 0 && (
        <section className="bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-4 sm:p-5 space-y-3">
          <h2 className="text-sm font-semibold text-neutral-900 dark:text-white">
            آخر الجمل المترجمة
          </h2>
          <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
            {recentLines.map((line) => (
              <div key={line.id} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <p className="text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    {line.filteredArabic}
                  </p>
                  <p dir="ltr" className="text-xs text-neutral-500 dark:text-neutral-400 text-right truncate">
                    {line.rawText}
                  </p>
                </div>
                <span className="text-[11px] text-neutral-400 tabular-nums shrink-0">
                  {line.timestamp}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
