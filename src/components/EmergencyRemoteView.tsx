import React, { useEffect, useRef, useState } from 'react';
import {
  Baby,
  Captions,
  Clock,
  DoorOpen,
  Eye,
  EyeOff,
  Gamepad2,
  Hand,
  Image as ImageIcon,
  Loader2,
  Mic,
  MicOff,
  PhoneCall,
  Plus,
  Send,
  Sparkles,
  Tv,
  Users,
  Volume1,
  Volume2,
  VolumeX,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import {
  EmergencyAudioBehavior,
  HajbSettings,
  LgConnectionStatus,
  MediaSceneMode,
  ProfanityFilterMode,
  SessionProfile,
  ShieldCoverMode,
  ShieldScenarioId,
  SubtitleLine,
  TvDevice,
} from '../types';
import { AudioLevelMode } from '../utils/ambientAudio';
import { SHIELD_PRESETS } from '../data/presets';
import {
  CATEGORY_LABELS_AR,
  filterAndTranslateText,
  GTA_CHASE_DIALOGUES,
  renderPresetDialogue,
} from '../utils/profanityFilter';
import { translateWithGemini } from '../utils/geminiTranslator';
import { PWAInstallButton } from './PWAInstallButton';

interface EmergencyRemoteViewProps {
  devices: TvDevice[];
  activeDevice: TvDevice;
  onSelectDevice: (id: string) => void;
  connectionStatus: LgConnectionStatus;
  connectionDetail: string;
  screenHidden: boolean;
  audioLevel: AudioLevelMode;
  elapsedSeconds: number;
  remainingSeconds: number | null;
  sceneMode: MediaSceneMode;
  onChangeSceneMode: (mode: MediaSceneMode) => void;
  audioPreviewEnabled: boolean;
  onToggleAudioPreview: () => void;
  settings: HajbSettings;
  onSwitchSessionProfile: (profile: SessionProfile) => void;
  onChangeAudioBehavior: (behavior: EmergencyAudioBehavior) => void;
  onChangeCoverMode: (mode: ShieldCoverMode) => void;
  onChangeProfanityMode: (mode: ProfanityFilterMode) => void;
  onToggleAiTranslation: () => void;
  geminiConfigured: boolean | null;
  onActivateScenario: (scenario: ShieldScenarioId) => void;
  onToggleSubtitles: () => void;
  onToggleScreen: () => void;
  onTimedHide: (seconds: number) => void;
  onExtendTimer: (extraSeconds: number) => void;
  onSetAudioLevel: (level: AudioLevelMode) => void;
  onMuteWithSubtitles: () => void;
  onNavigateToSetup: () => void;
  onNavigateToSettings: () => void;
}

function formatClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const EmergencyRemoteView: React.FC<EmergencyRemoteViewProps> = ({
  devices,
  activeDevice,
  onSelectDevice,
  connectionStatus,
  connectionDetail,
  screenHidden,
  audioLevel,
  elapsedSeconds,
  remainingSeconds,
  sceneMode,
  onChangeSceneMode,
  audioPreviewEnabled,
  onToggleAudioPreview,
  settings,
  onSwitchSessionProfile,
  onChangeCoverMode,
  onChangeProfanityMode,
  onToggleAiTranslation,
  geminiConfigured,
  onActivateScenario,
  onToggleSubtitles,
  onToggleScreen,
  onTimedHide,
  onExtendTimer,
  onSetAudioLevel,
  onMuteWithSubtitles,
  onNavigateToSetup,
  onNavigateToSettings,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const blindOverlayRef = useRef<HTMLDivElement | null>(null);
  const sceneTimeRef = useRef<number>(4462);
  const [displayTimecode, setDisplayTimecode] = useState('01:14:22');
  const [gameScore, setGameScore] = useState(2480);

  const [blindTouchMode, setBlindTouchMode] = useState(false);

  const [dialogueIndex, setDialogueIndex] = useState(0);
  const [subtitleFeed, setSubtitleFeed] = useState<SubtitleLine[]>(() => [
    renderPresetDialogue(
      GTA_CHASE_DIALOGUES[0],
      settings.profanityMode,
      settings.customFunnyWords
    ),
  ]);
  const [customInput, setCustomInput] = useState('');
  const [isTranslating, setIsTranslating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [micActive, setMicActive] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);
  const topCustomRawRef = useRef<{ id: string; rawText: string; isGemini: boolean } | null>(null);
  const pauseAutoRotateUntilRef = useRef<number>(0);

  const effectiveAiActive = geminiConfigured === true && settings.aiLiveTranslationEnabled;
  const currentSubtitle = subtitleFeed[0];

  useEffect(() => {
    if (blindTouchMode) {
      blindOverlayRef.current?.focus();
    }
  }, [blindTouchMode]);

  useEffect(() => {
    const id = window.setInterval(() => {
      sceneTimeRef.current += 1;
      const t = sceneTimeRef.current;
      const h = Math.floor(t / 3600);
      const m = Math.floor((t % 3600) / 60);
      const s = t % 60;
      setDisplayTimecode(
        `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
      );
      setGameScore((prev) => prev + 25);
    }, 1000);
    return () => clearInterval(id);
  }, []);

  const lastDialogueIdxRef = useRef<number>(0);

  useEffect(() => {
    if (!settings.subtitlesEnabled || micActive) return;
    const id = window.setInterval(() => {
      if (Date.now() < pauseAutoRotateUntilRef.current) return;
      setDialogueIndex((prev) => (prev + 1) % GTA_CHASE_DIALOGUES.length);
    }, 4500);
    return () => clearInterval(id);
  }, [micActive, settings.subtitlesEnabled]);

  useEffect(() => {
    if (micActive) return;

    if (dialogueIndex !== lastDialogueIdxRef.current) {
      lastDialogueIdxRef.current = dialogueIndex;
      topCustomRawRef.current = null;
      const nextLine = renderPresetDialogue(
        GTA_CHASE_DIALOGUES[dialogueIndex],
        settings.profanityMode,
        settings.customFunnyWords
      );
      setSubtitleFeed((feed) => [nextLine, ...feed].slice(0, 4));
      return;
    }

    const customTop = topCustomRawRef.current;
    if (customTop && customTop.isGemini && effectiveAiActive) {
      let cancelled = false;
      setIsTranslating(true);
      setAiError(null);
      translateWithGemini({
        text: customTop.rawText,
        mode: settings.profanityMode,
        dialect: settings.activeDialect,
        customReplacements: settings.customFunnyWords,
        customBlockedWords: settings.customBlockedWords,
      })
        .then((res) => {
          if (cancelled) return;
          setSubtitleFeed((feed) =>
            feed.map((item) =>
              item.id === customTop.id
                ? {
                    ...item,
                    filteredArabic: res.translatedArabic,
                    replacedCount: res.replacedCount,
                    detectedCategories: res.detectedCategories,
                    translationSource: 'gemini',
                  }
                : item
            )
          );
        })
        .catch((err) => {
          if (cancelled) return;
          setAiError(err instanceof Error ? err.message : 'تعذر الاتصال بخدمة Gemini.');
        })
        .finally(() => {
          if (!cancelled) setIsTranslating(false);
        });
      return () => {
        cancelled = true;
      };
    }

    setSubtitleFeed((feed) => {
      const top = feed[0];
      if (top && top.id.startsWith('sub-custom-')) {
        const reFiltered = filterAndTranslateText(
          top.rawText,
          settings.profanityMode,
          settings.customFunnyWords,
          settings.customBlockedWords
        );
        return [
          {
            ...top,
            filteredArabic: reFiltered.filteredText,
            replacedCount: reFiltered.replacedCount,
            detectedCategories: reFiltered.detectedCategories,
            translationSource: 'local',
          },
          ...feed.slice(1),
        ];
      }
      const refreshed = renderPresetDialogue(
        GTA_CHASE_DIALOGUES[dialogueIndex],
        settings.profanityMode,
        settings.customFunnyWords
      );
      return [refreshed, ...feed.slice(1)];
    });
  }, [
    dialogueIndex,
    effectiveAiActive,
    micActive,
    settings.customBlockedWords,
    settings.customFunnyWords,
    settings.profanityMode,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animId = 0;
    let tick = 0;

    const buildings = Array.from({ length: 14 }, (_, i) => ({
      offset: i * 64,
      height: 55 + ((i * 43) % 85),
      lights: (i % 3) + 1,
    }));

    const render = () => {
      tick += 1;
      const w = canvas.width;
      const h = canvas.height;

      if (sceneMode === 'ps5_gta') {
        const sky = ctx.createLinearGradient(0, 0, 0, h * 0.7);
        sky.addColorStop(0, '#1e1b4b');
        sky.addColorStop(0.55, '#7c2d12');
        sky.addColorStop(1, '#ea580c');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);

        const pan = (tick * 1.4) % 896;
        for (let pass = 0; pass < 2; pass++) {
          for (const b of buildings) {
            const x = b.offset - pan + pass * 896;
            if (x > w || x + 56 < 0) continue;
            ctx.fillStyle = '#09090b';
            ctx.fillRect(x, h * 0.68 - b.height, 56, b.height);
            ctx.fillStyle = 'rgba(253, 224, 71, 0.35)';
            for (let row = 0; row < b.lights; row++) {
              ctx.fillRect(x + 10, h * 0.68 - b.height + 12 + row * 16, 12, 6);
              ctx.fillRect(x + 30, h * 0.68 - b.height + 12 + row * 16, 12, 6);
            }
          }
        }

        ctx.fillStyle = '#18181b';
        ctx.fillRect(0, h * 0.68, w, h * 0.32);

        ctx.fillStyle = '#facc15';
        const dashOffset = (tick * 9) % 64;
        for (let x = -dashOffset; x < w; x += 64) {
          ctx.fillRect(x, h * 0.83, 34, 4);
        }

        const carBob = Math.sin(tick * 0.2) * 1.5;
        ctx.fillStyle = '#14b8a6';
        ctx.fillRect(180, h * 0.74 + carBob, 96, 22);
        ctx.fillStyle = '#09090b';
        ctx.fillRect(198, h * 0.74 - 10 + carBob, 52, 12);
        ctx.fillStyle = 'rgba(254, 240, 138, 0.28)';
        ctx.beginPath();
        ctx.moveTo(276, h * 0.77 + carBob);
        ctx.lineTo(395, h * 0.71);
        ctx.lineTo(395, h * 0.86);
        ctx.closePath();
        ctx.fill();

        const sirenRed = Math.floor(tick / 8) % 2 === 0;
        ctx.fillStyle = sirenRed ? 'rgba(239, 68, 68, 0.75)' : 'rgba(59, 130, 246, 0.75)';
        ctx.fillRect(54, h * 0.73, 56, 18);
      } else {
        const sky = ctx.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#050506');
        sky.addColorStop(0.65, '#121216');
        sky.addColorStop(1, '#1a1a20');
        ctx.fillStyle = sky;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = 'rgba(45, 212, 191, 0.22)';
        ctx.lineWidth = 1;
        const offset = (tick * 2.5) % 48;
        for (let x = -offset; x < w; x += 48) {
          ctx.beginPath();
          ctx.moveTo(x, h * 0.72);
          ctx.lineTo(x - 40, h);
          ctx.stroke();
        }

        ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
        ctx.beginPath();
        ctx.arc(w * 0.5, h * 0.45, 42 + (tick % 36), 0, Math.PI * 2);
        ctx.stroke();
      }

      animId = requestAnimationFrame(render);
    };

    animId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(animId);
  }, [sceneMode]);

  const activeCoverSrc =
    settings.coverMode === 'custom' && settings.customCoverImage
      ? settings.customCoverImage.dataUrl
      : settings.coverMode === 'preset'
      ? (SHIELD_PRESETS.find((p) => p.id === settings.selectedPresetId) ?? SHIELD_PRESETS[0]).src
      : null;

  useEffect(() => {
    setImgFailed(false);
  }, [activeCoverSrc]);

  const handleTestCustomPhrase = async (e: React.FormEvent) => {
    e.preventDefault();
    const raw = customInput.trim();
    if (!raw || isTranslating) return;

    setAiError(null);
    if (!settings.subtitlesEnabled) {
      onToggleSubtitles();
    }
    pauseAutoRotateUntilRef.current = Date.now() + 12000;

    const nowTime = new Date().toLocaleTimeString('ar-EG', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    });

    if (effectiveAiActive) {
      setIsTranslating(true);
      try {
        const res = await translateWithGemini({
          text: raw,
          mode: settings.profanityMode,
          dialect: settings.activeDialect,
          customReplacements: settings.customFunnyWords,
          customBlockedWords: settings.customBlockedWords,
        });
        const lineId = `sub-custom-${Date.now()}`;
        topCustomRawRef.current = { id: lineId, rawText: raw, isGemini: true };
        const line: SubtitleLine = {
          id: lineId,
          speaker: 'ترجمة Gemini السودانية',
          rawText: raw,
          filteredArabic: res.translatedArabic,
          replacedCount: res.replacedCount,
          detectedCategories: res.detectedCategories,
          timestamp: nowTime,
          translationSource: 'gemini',
        };
        setSubtitleFeed((feed) => [line, ...feed].slice(0, 4));
        setCustomInput('');
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'تعذر الاتصال بخدمة Gemini.');
      } finally {
        setIsTranslating(false);
      }
      return;
    }

    const { filteredText, replacedCount, detectedCategories } = filterAndTranslateText(
      raw,
      settings.profanityMode,
      settings.customFunnyWords,
      settings.customBlockedWords
    );
    const lineId = `sub-custom-${Date.now()}`;
    topCustomRawRef.current = { id: lineId, rawText: raw, isGemini: false };
    const line: SubtitleLine = {
      id: lineId,
      speaker: 'اختبار محلي',
      rawText: raw,
      filteredArabic: filteredText,
      replacedCount,
      detectedCategories,
      timestamp: nowTime,
      translationSource: 'local',
    };
    setSubtitleFeed((feed) => [line, ...feed].slice(0, 4));
    setCustomInput('');
  };

  const handleToggleMic = () => {
    if (micActive) {
      recognitionRef.current?.stop();
      setMicActive(false);
      return;
    }

    const SpeechRec =
      (window as unknown as { SpeechRecognition?: new () => unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;

    if (!SpeechRec) {
      setMicError('التقاط الميكروفون المباشر غير مدعوم في هذا المتصفح. جرّب Chrome أو استخدم حقل اختبار الجمل.');
      return;
    }

    setMicError(null);
    setAiError(null);
    const recognition = new SpeechRec() as {
      lang: string;
      continuous: boolean;
      interimResults: boolean;
      onresult: (event: {
        results: ArrayLike<{ isFinal?: boolean; 0: { transcript: string } }>;
      }) => void;
      onerror: (ev?: { error?: string }) => void;
      onend: () => void;
      start: () => void;
      stop: () => void;
    };

    recognition.lang = 'en-US';
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onresult = (event) => {
      const last = event.results[event.results.length - 1];
      const transcript = last?.[0]?.transcript?.trim();
      if (!transcript) return;
      const nowTime = new Date().toLocaleTimeString('ar-EG', {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      });

      if (effectiveAiActive && last.isFinal) {
        setIsTranslating(true);
        translateWithGemini({
          text: transcript,
          mode: settings.profanityMode,
          dialect: settings.activeDialect,
          customReplacements: settings.customFunnyWords,
          customBlockedWords: settings.customBlockedWords,
        })
          .then((res) => {
            const lineId = `sub-mic-${Date.now()}`;
            topCustomRawRef.current = { id: lineId, rawText: transcript, isGemini: true };
            const line: SubtitleLine = {
              id: lineId,
              speaker: 'مايك + Gemini',
              rawText: transcript,
              filteredArabic: res.translatedArabic,
              replacedCount: res.replacedCount,
              detectedCategories: res.detectedCategories,
              timestamp: nowTime,
              translationSource: 'gemini',
            };
            setSubtitleFeed((feed) => [line, ...feed].slice(0, 4));
          })
          .catch((err) => {
            setAiError(err instanceof Error ? err.message : 'تعذر الترجمة عبر Gemini.');
          })
          .finally(() => setIsTranslating(false));
        return;
      }

      const { filteredText, replacedCount, detectedCategories } = filterAndTranslateText(
        transcript,
        settings.profanityMode,
        settings.customFunnyWords,
        settings.customBlockedWords
      );
      const line: SubtitleLine = {
        id: `sub-mic-${Date.now()}`,
        speaker: 'التقاط المايك',
        rawText: transcript,
        filteredArabic: filteredText,
        replacedCount,
        detectedCategories,
        timestamp: nowTime,
        translationSource: 'local',
      };
      setSubtitleFeed((feed) => [line, ...feed].slice(0, 4));
    };

    recognition.onerror = (ev) => {
      setMicActive(false);
      if (ev?.error === 'aborted' || ev?.error === 'no-speech') return;
      setMicError('تعذر تشغيل الميكروفون. تأكد من منح الإذن في المتصفح.');
    };

    recognition.onend = () => {
      setMicActive(false);
    };

    recognitionRef.current = recognition;
    try {
      recognition.start();
      setMicActive(true);
    } catch {
      setMicActive(false);
      setMicError('تعذر بدء التقاط الميكروفون حالياً.');
    }
  };

  useEffect(() => {
    return () => {
      recognitionRef.current?.stop();
    };
  }, []);

  const statusText =
    connectionStatus === 'connected'
      ? activeDevice.mode === 'cast_sdk'
        ? 'متصل ومرتبط عبر Google Cast'
        : 'متصل تلقائياً عبر الواي فاي'
      : connectionStatus === 'connecting'
      ? 'جاري الاتصال بالشاشة...'
      : connectionStatus === 'awaiting_pairing'
      ? 'بانتظار موافقة الشاشة'
      : connectionStatus === 'error'
      ? 'تعذر الاتصال المباشر'
      : 'وضع المعاينة التفاعلية';

  const profanityModeLabel =
    settings.profanityMode === 'replacement'
      ? 'البديل (سوداني 100%)'
      : settings.profanityMode === 'censored'
      ? 'المشفّر (****)'
      : 'العادي (بدون تنقيح)';

  return (
    <>
      {/* FULLSCREEN BLIND-TOUCH MODE OVERLAY */}
      {blindTouchMode && (
        <div
          ref={blindOverlayRef}
          role="button"
          tabIndex={0}
          onClick={onToggleScreen}
          onKeyDown={(e) => {
            if (e.code === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setBlindTouchMode(false);
              return;
            }
            if (e.code === 'Space' || e.code === 'Enter') {
              e.preventDefault();
              e.stopPropagation();
              onToggleScreen();
            }
          }}
          className={`fixed inset-0 z-50 flex flex-col items-center justify-between p-6 select-none cursor-pointer transition-colors outline-none ${
            screenHidden ? 'bg-emerald-950 text-emerald-50' : 'bg-[#050506] text-neutral-100'
          }`}
        >
          <div className="w-full flex items-center justify-between">
            <span className="text-xs text-neutral-400">
              وضع اللمس الأعمى · المس أي مكان في الشاشة
            </span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setBlindTouchMode(false);
              }}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-xl bg-neutral-900 border border-neutral-800 text-neutral-200 hover:bg-neutral-800"
            >
              <X className="w-4 h-4" aria-hidden="true" />
              <span>خروج</span>
            </button>
          </div>

          <div className="text-center space-y-4 max-w-sm">
            <div
              className={`w-24 h-24 rounded-3xl mx-auto flex items-center justify-center ${
                screenHidden ? 'bg-emerald-600' : 'bg-red-600'
              }`}
            >
              {screenHidden ? (
                <Eye className="w-12 h-12 text-white" aria-hidden="true" />
              ) : (
                <EyeOff className="w-12 h-12 text-white" aria-hidden="true" />
              )}
            </div>
            <h2 className="text-3xl font-bold">
              {screenHidden ? 'الشاشة محجوبة — المس للإظهار' : 'الشاشة ظاهرة — المس للحجب فوراً'}
            </h2>
            {screenHidden && (
              <div className="text-2xl font-mono tabular-nums text-emerald-300">
                {remainingSeconds !== null ? formatClock(remainingSeconds) : formatClock(elapsedSeconds)}
              </div>
            )}
          </div>

          {/* Story feed while screen hidden */}
          <div className="w-full max-w-md min-h-[72px]">
            {screenHidden && settings.subtitlesEnabled && currentSubtitle && (
              <div className="p-3.5 rounded-2xl bg-black/60 border border-white/10 text-center">
                <div className="text-[11px] text-emerald-300 mb-1">
                  متابعة الحوار ({currentSubtitle.speaker})
                </div>
                <p className="text-sm font-medium text-white leading-relaxed">
                  {currentSubtitle.filteredArabic}
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
        {/* Right Column (RTL): Phone Emergency Remote */}
        <section
          aria-label="وحدة التحكم السريع"
          className="lg:col-span-5 bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-5"
        >
          {/* Session Profile Quick Toggle (Majlis vs Kids) */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-neutral-100 dark:bg-[#060607] border border-neutral-200 dark:border-neutral-800 rounded-xl">
            <button
              type="button"
              onClick={() => onSwitchSessionProfile('majlis')}
              className={`min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                settings.sessionProfile === 'majlis'
                  ? 'bg-white dark:bg-[#17171b] text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span>جلسة المجلس / الشباب</span>
            </button>
            <button
              type="button"
              onClick={() => onSwitchSessionProfile('kids')}
              className={`min-h-[42px] inline-flex items-center justify-center gap-2 px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap ${
                settings.sessionProfile === 'kids'
                  ? 'bg-white dark:bg-[#17171b] text-neutral-900 dark:text-white shadow-xs'
                  : 'text-neutral-500 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
              }`}
            >
              <Baby className="w-3.5 h-3.5" aria-hidden="true" />
              <span>وضع وجود الأطفال</span>
            </button>
          </div>

          {/* Active TV & Status Header */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-neutral-200 dark:border-neutral-800">
            <div className="min-w-0 flex-1">
              <label htmlFor="tv-select" className="sr-only">
                اختر شاشة التلفزيون
              </label>
              <div className="flex items-center gap-2">
                <Tv className="w-4 h-4 text-neutral-400 shrink-0" aria-hidden="true" />
                <select
                  id="tv-select"
                  value={activeDevice.id}
                  onChange={(e) => onSelectDevice(e.target.value)}
                  className="bg-transparent text-sm font-semibold text-neutral-900 dark:text-neutral-100 focus:outline-none truncate max-w-full cursor-pointer"
                >
                  {devices.map((d) => (
                    <option key={d.id} value={d.id} className="bg-white dark:bg-[#0c0c0e]">
                      {d.name} ({d.room})
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-1 flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
                {connectionStatus === 'error' ? (
                  <WifiOff className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
                ) : (
                  <Wifi className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                )}
                <span>{statusText}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onNavigateToSetup}
              className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-lg border border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap shrink-0"
            >
              الشاشات القريبة
            </button>
          </div>

          {connectionStatus === 'error' && (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              {connectionDetail}
            </div>
          )}

          {/* THE GIANT EMERGENCY BUTTON + Blind Touch Trigger */}
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={onToggleScreen}
              aria-pressed={screenHidden}
              className={`w-full min-h-[205px] sm:min-h-[228px] rounded-3xl p-6 flex flex-col items-center justify-center text-center transition-all duration-150 active:scale-[0.985] focus-visible:outline-2 focus-visible:outline-offset-2 cursor-pointer select-none ${
                screenHidden
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white focus-visible:outline-emerald-500 shadow-lg shadow-emerald-950/30'
                  : 'bg-red-600 hover:bg-red-700 text-white focus-visible:outline-red-500 shadow-lg shadow-red-950/30'
              }`}
            >
              <div className="w-16 h-16 rounded-2xl bg-white/15 flex items-center justify-center mb-3.5">
                {screenHidden ? (
                  <Eye className="w-9 h-9 text-white" aria-hidden="true" />
                ) : (
                  <EyeOff className="w-9 h-9 text-white" aria-hidden="true" />
                )}
              </div>

              <span className="text-2xl sm:text-3xl font-bold tracking-tight">
                {screenHidden ? 'إظهار الشاشة' : 'حجب الشاشة'}
              </span>

              {screenHidden ? (
                <div className="mt-2 space-y-1">
                  <div className="text-lg font-mono font-semibold tabular-nums">
                    {remainingSeconds !== null
                      ? `تعود الصورة خلال ${formatClock(remainingSeconds)}`
                      : `الشاشة محجوبة منذ ${formatClock(elapsedSeconds)}`}
                  </div>
                  <p className="text-xs text-emerald-100">
                    السوني مستمر · اضغط لإرجاع اللعب فوراً
                  </p>
                </div>
              ) : (
                <p className="mt-2 text-sm text-red-100 max-w-xs leading-relaxed">
                  {settings.coverMode === 'black'
                    ? 'إعتام فوري للشاشة بدون قطع اللعب أو الصوت'
                    : 'تغطية الشاشة بالصورة المختارة (16:9) بدون قطع'}
                </p>
              )}
            </button>

            <button
              type="button"
              onClick={() => setBlindTouchMode(true)}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#070708] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors"
            >
              <Hand className="w-4 h-4 text-emerald-500" aria-hidden="true" />
              <span>تفعيل وضع اللمس الأعمى (أي لمسة في الشاشة تحجب)</span>
            </button>
          </div>

          {/* Ready-made Emergency Scenario Presets */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-neutral-700 dark:text-neutral-300">
                سيناريوهات جاهزة بلمسة واحدة
              </span>
              <PWAInstallButton />
            </div>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => onActivateScenario('guests')}
                className="min-h-[54px] p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#070708] hover:bg-neutral-100 dark:hover:bg-neutral-900 text-right transition-colors space-y-1"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  <DoorOpen className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
                  <span className="truncate">دخول الضيوف</span>
                </div>
                <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                  صورة + خفض 15%
                </div>
              </button>

              <button
                type="button"
                onClick={() => onActivateScenario('athan')}
                className="min-h-[54px] p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#070708] hover:bg-neutral-100 dark:hover:bg-neutral-900 text-right transition-colors space-y-1"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  <VolumeX className="w-3.5 h-3.5 text-amber-500 shrink-0" aria-hidden="true" />
                  <span className="truncate">وقت الأذان</span>
                </div>
                <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                  سواد + كتم تام
                </div>
              </button>

              <button
                type="button"
                onClick={() => onActivateScenario('call')}
                className="min-h-[54px] p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#070708] hover:bg-neutral-100 dark:hover:bg-neutral-900 text-right transition-colors space-y-1"
              >
                <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                  <PhoneCall className="w-3.5 h-3.5 text-teal-500 shrink-0" aria-hidden="true" />
                  <span className="truncate">مكالمة هامة</span>
                </div>
                <div className="text-[10px] text-neutral-500 dark:text-neutral-400">
                  كتم + مؤقت 30 ث
                </div>
              </button>
            </div>
          </div>

          {/* Shield Visual Mode Quick Switch */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 font-medium text-neutral-700 dark:text-neutral-300">
                <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>شكل الحجب</span>
              </span>
              <button
                type="button"
                onClick={onNavigateToSettings}
                className="text-emerald-600 dark:text-emerald-400 font-medium hover:underline"
              >
                اختيار أو رفع صورة (16:9)
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'black', label: 'سواد تام' },
                  { id: 'preset', label: 'صورة جاهزة' },
                  { id: 'custom', label: 'صورتي', disabled: !settings.customCoverImage },
                ] as const
              ).map((opt) => {
                const active = settings.coverMode === opt.id;
                const disabled = 'disabled' in opt && opt.disabled;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={disabled}
                    onClick={() => onChangeCoverMode(opt.id)}
                    className={`min-h-[42px] px-2 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 border-neutral-900 dark:border-neutral-100'
                        : disabled
                        ? 'border-neutral-200 dark:border-neutral-800 text-neutral-400 dark:text-neutral-600 cursor-not-allowed'
                        : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Timed Auto-Restore Row */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-neutral-500 dark:text-neutral-400">
              <span className="inline-flex items-center gap-1.5 font-medium text-neutral-700 dark:text-neutral-300">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                <span>حجب مؤقت (ترجع الصورة لحالها)</span>
              </span>
              {remainingSeconds !== null && screenHidden && (
                <button
                  type="button"
                  onClick={() => onExtendTimer(10)}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 dark:text-emerald-400 hover:underline"
                >
                  <Plus className="w-3 h-3" aria-hidden="true" />
                  <span>تمديد 10 ث</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-4 gap-2">
              {settings.timedPresets.map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onTimedHide(sec)}
                  className="min-h-[44px] px-2 py-2 text-xs font-semibold font-mono tabular-nums rounded-xl border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-[#070708] text-neutral-800 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900 transition-colors whitespace-nowrap"
                >
                  {sec} ث
                </button>
              ))}
            </div>
          </div>

          {/* 3-State Audio Control (Normal / Soft 15% Fade / Mute) + Clean Subtitles */}
          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                {audioLevel === 'muted' ? (
                  <VolumeX className="w-4 h-4 text-amber-500 shrink-0" aria-hidden="true" />
                ) : audioLevel === 'soft' ? (
                  <Volume1 className="w-4 h-4 text-teal-500 shrink-0" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4 text-emerald-500 shrink-0" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-neutral-900 dark:text-neutral-100">
                    {audioLevel === 'muted'
                      ? 'الصوت مكتوم الآن'
                      : audioLevel === 'soft'
                      ? 'صوت خافت تدريجياً (15%)'
                      : 'صوت السوني مستمر'}
                  </div>
                  <div className="text-[11px] text-neutral-500 dark:text-neutral-400 truncate">
                    فلتر الترجمة: {profanityModeLabel}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onMuteWithSubtitles}
                className="min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-xl bg-teal-700 hover:bg-teal-800 text-white transition-colors whitespace-nowrap shrink-0"
              >
                كتم + ترجمة نظيفة
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'normal', label: 'صوت طبيعي' },
                  { id: 'soft', label: 'خفض تدريجي' },
                  { id: 'muted', label: 'كتم كامل' },
                ] as { id: AudioLevelMode; label: string }[]
              ).map((lvl) => (
                <button
                  key={lvl.id}
                  type="button"
                  onClick={() => onSetAudioLevel(lvl.id)}
                  className={`min-h-[40px] px-2 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                    audioLevel === lvl.id
                      ? 'bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 border-neutral-900 dark:border-neutral-100'
                      : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                  }`}
                >
                  {lvl.label}
                </button>
              ))}
            </div>

            {/* Story Continuity Feed on Phone while TV Screen is Hidden */}
            {screenHidden && settings.subtitlesEnabled && (
              <div className="p-3.5 rounded-xl bg-neutral-100 dark:bg-[#070708] border border-neutral-200 dark:border-neutral-800 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400">
                  <span className="font-semibold text-neutral-800 dark:text-neutral-200">
                    متابعة القصة على جوالك وقت الحجب
                  </span>
                  <span className="font-mono tabular-nums">{currentSubtitle?.timestamp}</span>
                </div>
                <div className="space-y-1.5">
                  {subtitleFeed.slice(0, 3).map((line, idx) => (
                    <div
                      key={line.id}
                      className={`text-xs leading-relaxed ${
                        idx === 0
                          ? 'text-neutral-900 dark:text-neutral-100 font-medium'
                          : 'text-neutral-500 dark:text-neutral-500'
                      }`}
                    >
                      <span className="text-emerald-600 dark:text-emerald-400">{line.speaker}: </span>
                      {line.filteredArabic}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Left Column (RTL): Live Living Room PS5 + TV Viewport */}
        <section
          aria-label="شاشة التلفزيون والترجمة المباشرة"
          className="lg:col-span-7 bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                معاينة السوني (PS5) والترجمة السودانية
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                يستمر اللعب على HDMI 1 بدون تغيير المنفذ، مع 3 مستويات للترجمة السودانية الخالصة.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#060607] rounded-xl">
                <button
                  type="button"
                  onClick={() => onChangeSceneMode('ps5_gta')}
                  className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    sceneMode === 'ps5_gta'
                      ? 'bg-white dark:bg-[#17171b] text-neutral-900 dark:text-white shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  <Gamepad2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>مطاردة مدينة</span>
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSceneMode('ps5_action')}
                  className={`inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                    sceneMode === 'ps5_action'
                      ? 'bg-white dark:bg-[#17171b] text-neutral-900 dark:text-white shadow-xs'
                      : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-200'
                  }`}
                >
                  <Gamepad2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>مهمة ليلية</span>
                </button>
              </div>

              <button
                type="button"
                onClick={onToggleSubtitles}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                  settings.subtitlesEnabled
                    ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                    : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                }`}
              >
                <Captions className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{settings.subtitlesEnabled ? 'الترجمة مفعّلة' : 'تفعيل الترجمة'}</span>
              </button>

              <button
                type="button"
                onClick={onToggleAudioPreview}
                className={`inline-flex items-center gap-1.5 min-h-[40px] px-3 py-1.5 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                  audioPreviewEnabled
                    ? 'border-teal-700 dark:border-teal-500 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300'
                    : 'border-neutral-200 dark:border-neutral-800 text-neutral-700 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                }`}
              >
                {audioPreviewEnabled ? (
                  <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
                ) : (
                  <VolumeX className="w-3.5 h-3.5" aria-hidden="true" />
                )}
                <span>{audioPreviewEnabled ? 'إيقاف الصوت' : 'صوت التجربة'}</span>
              </button>
            </div>
          </div>

          {/* Realistic TV Display Frame */}
          <div className="relative">
            <div className="aspect-video w-full rounded-xl bg-black border-4 border-neutral-800 overflow-hidden relative shadow-md">
              <canvas
                ref={canvasRef}
                width={640}
                height={360}
                className="w-full h-full object-cover block"
              />

              <div className="absolute top-3 left-3 right-3 flex items-center justify-between text-xs font-mono text-white/90 pointer-events-none">
                <span className="bg-black/65 px-2.5 py-1 rounded">
                  PS5 · HDMI 1 (بدون تغيير)
                </span>
                <span className="bg-black/65 px-2.5 py-1 rounded tabular-nums">
                  SCORE {gameScore}
                </span>
              </div>

              {/* SHIELD OVERLAY */}
              <div
                className={`absolute inset-0 transition-opacity duration-150 ${
                  screenHidden ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
                }`}
                aria-hidden={!screenHidden}
              >
                {activeCoverSrc && !imgFailed ? (
                  <div className="relative w-full h-full bg-black">
                    <img
                      src={activeCoverSrc}
                      alt="صورة الحجب المختارة"
                      referrerPolicy="no-referrer"
                      onError={() => setImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-black/30" />
                  </div>
                ) : (
                  <div className="w-full h-full bg-black" />
                )}

                {settings.showTvOverlayHint && (
                  <div className="absolute top-3 right-3 bg-black/75 px-3 py-1.5 rounded-lg text-[11px] text-neutral-300 select-none">
                    حجب نشط · اللعب والصوت مستمران ({displayTimecode})
                  </div>
                )}
              </div>

              {/* ON-SCREEN SUDANESE FILTERED SUBTITLES BAR */}
              {settings.subtitlesEnabled && currentSubtitle && (
                <div className="absolute bottom-4 left-4 right-4 flex justify-center pointer-events-none z-10">
                  <div className="max-w-xl bg-black/90 border border-white/10 text-white px-4 py-2.5 rounded-xl text-center shadow-lg">
                    <div className="text-[11px] text-emerald-300 mb-0.5 flex flex-wrap items-center justify-center gap-2">
                      <span>{currentSubtitle.speaker}</span>
                      {currentSubtitle.replacedCount > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            تم تبديل {currentSubtitle.replacedCount}{' '}
                            {currentSubtitle.detectedCategories.length > 0
                              ? `(${currentSubtitle.detectedCategories
                                  .map((c) => CATEGORY_LABELS_AR[c])
                                  .join('، ')})`
                              : 'لفظ'}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-sm sm:text-base font-medium leading-snug">
                      {currentSubtitle.filteredArabic}
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className="mx-auto w-28 h-2.5 bg-neutral-300 dark:bg-neutral-800 rounded-b-lg" />
            <div className="mx-auto w-48 h-1.5 bg-neutral-200 dark:bg-neutral-900 rounded-full" />
          </div>

          {/* Live Dialogue Filter Tester & 3-Level Switcher */}
          <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-neutral-800 dark:text-neutral-200">
                  اختبار الترجمة السودانية (المستوى: {profanityModeLabel})
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (geminiConfigured === false) {
                      setAiError(
                        'مفتاح Gemini غير مفعّل على الخادم؛ يعمل حالياً بالفلتر السوداني المحلي (لتفعيل Gemini أضف GEMINI_API_KEY في Secrets).'
                      );
                      return;
                    }
                    setAiError(null);
                    onToggleAiTranslation();
                  }}
                  className={`min-h-[32px] inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap ${
                    effectiveAiActive
                      ? 'border-emerald-600 dark:border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                      : 'border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                  }`}
                >
                  <Sparkles className="w-3 h-3" aria-hidden="true" />
                  <span>
                    {effectiveAiActive
                      ? 'Gemini AI مفعّل'
                      : geminiConfigured === false
                      ? 'فلتر سوداني محلي'
                      : 'محلي فقط'}
                  </span>
                </button>
              </div>

              <div className="inline-flex items-center gap-1 p-1 bg-neutral-100 dark:bg-[#060607] border border-neutral-200 dark:border-neutral-800 rounded-xl">
                {(
                  [
                    { id: 'replacement', label: 'البديل' },
                    { id: 'censored', label: 'المشفّر ****' },
                    { id: 'raw', label: 'العادي' },
                  ] as { id: ProfanityFilterMode; label: string }[]
                ).map((lvl) => (
                  <button
                    key={lvl.id}
                    type="button"
                    onClick={() => onChangeProfanityMode(lvl.id)}
                    className={`min-h-[34px] px-3 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
                      settings.profanityMode === lvl.id
                        ? 'bg-emerald-600 text-white'
                        : 'text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-neutral-100'
                    }`}
                  >
                    {lvl.label}
                  </button>
                ))}
              </div>
            </div>

            <form onSubmit={(e) => void handleTestCustomPhrase(e)} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                dir="ltr"
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                placeholder="مثال: Forget that strip club, this idiot brought bad weed, wtf!"
                className="flex-1 px-3 py-2 text-xs font-mono bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-neutral-100 focus:outline-none focus:border-emerald-600"
              />
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="submit"
                  disabled={isTranslating}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-neutral-900 dark:bg-neutral-100 text-white dark:text-neutral-900 rounded-xl hover:opacity-90 disabled:opacity-60 whitespace-nowrap"
                >
                  {isTranslating ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Send className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{isTranslating ? 'جاري الترجمة...' : 'ترجمة واختبار'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleMic}
                  className={`min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-xl border transition-colors whitespace-nowrap ${
                    micActive
                      ? 'bg-red-600 text-white border-red-600'
                      : 'border-neutral-300 dark:border-neutral-800 text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-neutral-900'
                  }`}
                >
                  {micActive ? (
                    <>
                      <MicOff className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>إيقاف المايك</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>التقاط بالمايك</span>
                    </>
                  )}
                </button>
              </div>
            </form>

            {aiError && (
              <p className="text-xs text-amber-600 dark:text-amber-400">{aiError}</p>
            )}

            {micError && (
              <p className="text-xs text-amber-600 dark:text-amber-400">{micError}</p>
            )}
          </div>
        </section>
      </div>
    </>
  );
};
