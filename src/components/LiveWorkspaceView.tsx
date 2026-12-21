import React, { useEffect, useRef, useState } from 'react';
import { Camera, MonitorUp, Play, Square } from 'lucide-react';
import {
  DialectId,
  PairedTvState,
  ProfanityFilterMode,
  SyncedSubtitlePayload,
  TvSubtitleStyle,
} from '../types';
import { LANGUAGE_PACKS } from '../data/languagePacks';
import { translateWithServer } from '../utils/geminiTranslator';
import { translationHashCache, TranslationCacheStats } from '../utils/translationCache';
import { getControllerShortLabel, GamepadStatus } from '../hooks/useGamepad';
import { ApkDownloadButton } from './ApkDownloadButton';
import { getNativeBridge, isNativeAndroid } from '../utils/nativeBridge';

interface LiveWorkspaceViewProps {
  dialect: DialectId;
  profanityMode: ProfanityFilterMode;
  tvStyle: TvSubtitleStyle;
  pairedTv: PairedTvState;
  gamepad: GamepadStatus;
  groqConfigured: boolean;
  geminiConfigured: boolean;
  onUpdateTvStyle: (next: TvSubtitleStyle) => void;
  onSendSubtitleToTv: (payload: SyncedSubtitlePayload | null) => void;
  onNavigateTab: (tab: 'live' | 'android' | 'lg-tv' | 'setup') => void;
}

type StreamSource = 'none' | 'display' | 'camera';

export const LiveWorkspaceView: React.FC<LiveWorkspaceViewProps> = ({
  dialect,
  profanityMode,
  tvStyle,
  pairedTv,
  gamepad,
  groqConfigured,
  geminiConfigured,
  onUpdateTvStyle,
  onSendSubtitleToTv,
  onNavigateTab,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const nativeAndroid = isNativeAndroid();
  const nativeBridge = getNativeBridge();

  const [streamSource, setStreamSource] = useState<StreamSource>('none');
  const [streamError, setStreamError] = useState<string | null>(null);
  const [inputLine, setInputLine] = useState('');
  const [translating, setTranslating] = useState(false);
  const [trError, setTrError] = useState<string | null>(null);
  const [currentSub, setCurrentSub] = useState<{
    original: string;
    arabic: string;
    sourceLabel: string;
  } | null>(null);
  const [cacheStats, setCacheStats] = useState<TranslationCacheStats>(() =>
    translationHashCache.getStats()
  );

  const sendNativeSubtitle = (
    type: 'subtitle' | 'subtitle-settings',
    arabic?: string,
    original?: string,
    style: TvSubtitleStyle = tvStyle,
  ) => {
    if (!nativeBridge) return;
    nativeBridge.sendSubtitle(JSON.stringify({
      type,
      arabic,
      original,
      fontScale: style.fontScale,
      position: style.position,
      showOriginal: style.showOriginal,
      background: '#0B0F0E',
      backgroundAlpha: 0.88,
    }));
  };

  const stopLiveStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setStreamSource('none');
  };

  useEffect(() => {
    return () => {
      stopLiveStream();
    };
  }, []);

  const startDisplayCapture = async () => {
    setStreamError(null);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getDisplayMedia !== 'function') {
      setStreamError('المتصفح الحالي لا يدعم مشاركة الشاشة مباشرة. استخدم تطبيق Android للالتقاط الأصلي.');
      return;
    }
    try {
      stopLiveStream();
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 60, max: 60 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setStreamSource('display');
      const [videoTrack] = stream.getVideoTracks();
      if (videoTrack) {
        videoTrack.onended = () => {
          stopLiveStream();
        };
      }
    } catch {
      setStreamError('تم إلغاء مشاركة الشاشة أو رفض الإذن من المتصفح.');
    }
  };

  const startCameraCapture = async () => {
    setStreamError(null);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      setStreamError('المتصفح الحالي لا يدعم الوصول إلى الكاميرا.');
      return;
    }
    try {
      stopLiveStream();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setStreamSource('camera');
    } catch {
      setStreamError('تعذر تشغيل الكاميرا. تأكد من منح الإذن في المتصفح.');
    }
  };

  const handleTranslate = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = inputLine.trim();
    if (!text) return;
    setTrError(null);

    // 1) Check exact Hash / LRU Cache first
    const cached = translationHashCache.get(text, dialect, profanityMode);
    if (cached) {
      setCurrentSub({
        original: text,
        arabic: cached.translatedArabic,
        sourceLabel: `ذاكرة محلية (${cached.provider.toUpperCase()})`,
      });
      setCacheStats(translationHashCache.getStats());
      onSendSubtitleToTv({
        speaker: 'حوار',
        rawText: text,
        filteredArabic: cached.translatedArabic,
        dialect,
        profanityMode,
        timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
      });
      sendNativeSubtitle('subtitle', cached.translatedArabic, text);
      return;
    }

    // 2) Skip near-identical repeated subtitle frame (Diff >= 92%)
    if (translationHashCache.shouldSkipAsDuplicate(text)) {
      setCacheStats(translationHashCache.getStats());
      setTrError('تم تخطي السطر لأن نسبته مطابقة (>= 92%) للسطر السابق — تم توفير طلب API.');
      return;
    }

    setTranslating(true);
    try {
      const res = await translateWithServer({
        text,
        mode: profanityMode,
        dialect,
        customReplacements: [],
        customBlockedWords: [],
      });
      translationHashCache.set(text, dialect, profanityMode, {
        translatedArabic: res.translatedArabic,
        replacedCount: res.replacedCount,
        detectedCategories: res.detectedCategories,
        provider: res.provider,
        model: res.model,
      });
      setCurrentSub({
        original: text,
        arabic: res.translatedArabic,
        sourceLabel: res.fallbackUsed
          ? 'Gemini (احتياطي بعد Groq)'
          : res.provider === 'groq'
          ? 'Groq (أساسي)'
          : 'Gemini',
      });
      onSendSubtitleToTv({
        speaker: 'حوار',
        rawText: text,
        filteredArabic: res.translatedArabic,
        dialect,
        profanityMode,
        timestamp: new Date().toLocaleTimeString('ar-EG', { hour: '2-digit', minute: '2-digit' }),
      });
      sendNativeSubtitle('subtitle', res.translatedArabic, text);
    } catch (err) {
      setTrError(
        err instanceof Error
          ? err.message
          : 'تعذر إتمام الترجمة عبر الخادم. تأكد من ضبط GROQ_API_KEY أو GEMINI_API_KEY.'
      );
    } finally {
      setCacheStats(translationHashCache.getStats());
      setTranslating(false);
    }
  };

  const activeDialectLabel =
    LANGUAGE_PACKS.find((p) => p.id === dialect)?.shortLabel ?? 'سوداني';

  const hasLiveVideo = streamSource !== 'none';
  const tvLive = pairedTv.tvConnected;

  const sizeClass =
    tvStyle.fontScale === 'giant'
      ? 'text-2xl sm:text-4xl'
      : tvStyle.fontScale === 'xlarge'
      ? 'text-xl sm:text-3xl'
      : 'text-lg sm:text-2xl';

  const posClass =
    tvStyle.position === 'top'
      ? 'top-5'
      : tvStyle.position === 'center'
      ? 'top-1/2 -translate-y-1/2'
      : 'bottom-5';

  return (
    <div className="space-y-6">
      {/* Compact heading row — zero fake status claims */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#FFFFFF]">
            التعريب الحي للألعاب
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-[#CBD5D2]">
            <span>{hasLiveVideo ? (streamSource === 'display' ? 'بث شاشة فعلي نشط' : 'كاميرا فعلية نشطة') : 'لا يوجد بث فيديو نشط'}</span>
            <span aria-hidden="true">·</span>
            <span>{tvLive ? `تلفاز مرتبط بنبضة #${pairedTv.roomCode}` : 'تلفاز غير متصل'}</span>
            <span aria-hidden="true">·</span>
            <span>{gamepad.connected ? getControllerShortLabel(gamepad) : 'لا توجد يد بلوتوث'}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!hasLiveVideo ? (
            <>
              {!nativeAndroid && (
                <button
                  type="button"
                  onClick={() => void startDisplayCapture()}
                  className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-[8px] bg-[#10B981] hover:bg-[#059669] text-[#0B0F0E] hover:text-[#FFFFFF] transition-colors cursor-pointer whitespace-nowrap"
                >
                  <MonitorUp className="w-4 h-4" aria-hidden="true" />
                  <span>مشاركة نافذة Remote Play / HDMI</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void startCameraCapture()}
                className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-[8px] bg-[#121917] border border-[#CBD5D2]/20 hover:border-[#10B981] text-[#FFFFFF] transition-colors cursor-pointer whitespace-nowrap"
              >
                <Camera className="w-4 h-4" aria-hidden="true" />
                <span>التقاط بالكاميرا</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={stopLiveStream}
              className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-[8px] bg-[#121917] border border-red-500/40 text-red-300 hover:bg-red-500/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Square className="w-4 h-4" aria-hidden="true" />
              <span>إيقاف البث الفعلي</span>
            </button>
          )}
        </div>
      </div>

      {streamError && (
        <div className="p-3.5 rounded-[12px] bg-[#121917] border border-red-500/40 text-xs text-red-200">
          {streamError}
        </div>
      )}

      {/* Main 16:9 Live Video Stage + Embedded Subtitle Overlay */}
      <section className="relative aspect-video w-full rounded-[12px] overflow-hidden border border-[#CBD5D2]/15 bg-[#0B0F0E] ya-pattern-bg">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`absolute inset-0 w-full h-full object-contain bg-[#0B0F0E] ${
            hasLiveVideo ? 'opacity-100' : 'opacity-0 pointer-events-none'
          }`}
        />

        {!hasLiveVideo && (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center space-y-4">
            <img
              src="/assets/aistudio/icon_live_60fps_transparent_512_a3184ab0.png"
              alt="بث حي 60 إطار"
              className="w-16 h-16 object-contain"
            />
            <div className="max-w-lg space-y-2">
              <h2 className="text-lg sm:text-xl font-bold text-[#FFFFFF]">
                لا يوجد ربط وهمي — ابدأ بثاً فعلياً
              </h2>
              <p className="text-xs sm:text-sm text-[#CBD5D2] leading-relaxed">
                {nativeAndroid
                  ? 'لبث شاشة الهاتف إلى تلفاز LG، استخدم «بدء البث الحقيقي» في تبويب Android وامنح إذن MediaProjection؛ حالة الاتصال لا تظهر إلا بعد تفاوض WebRTC فعلي.'
                  : <>لا تظهر حالة «متصل» إلا عند وجود بث فيديو فعلي أو نبضة اتصال حقيقية. شارك نافذة Remote Play / Capture Card مباشرة هنا، أو ثبّت تطبيق Android + حزمة LG webOS (.ipk) للبث المحلي بدقة مستهدفة <bdi dir="ltr" className="ltr-isolate">1080p @ 60fps</bdi>.</>}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <ApkDownloadButton variant="hero" />
              <button
                type="button"
                onClick={() => onNavigateTab('lg-tv')}
                className="min-h-[46px] px-5 text-sm font-semibold rounded-[8px] bg-[#121917] border border-[#CBD5D2]/20 hover:border-[#10B981] text-[#FFFFFF] transition-colors cursor-pointer"
              >
                تفاصيل تطبيق تلفاز LG (.ipk)
              </button>
            </div>
          </div>
        )}

        {/* Embedded Arabic Subtitle Layer */}
        {currentSub && (
          <div className={`absolute inset-x-4 sm:inset-x-10 ${posClass} flex justify-center pointer-events-none z-10`}>
            <div className="max-w-3xl px-5 py-3 rounded-[12px] bg-[#0B0F0E]/90 border border-[#10B981]/40 text-center space-y-1">
              <p className={`${sizeClass} font-bold text-[#FFFFFF] leading-snug`}>
                {currentSub.arabic}
              </p>
              {tvStyle.showOriginal && (
                <p dir="ltr" className="text-xs sm:text-sm text-[#CBD5D2]">
                  {currentSub.original}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Live Hash/Diff + Cache Server Translation Panel */}
      <section className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/icon_ai_translate_transparent_512_6972b6bc.png"
              alt="الترجمة عبر الخادم"
              className="w-9 h-9 object-contain shrink-0"
            />
            <div>
              <h2 className="text-base font-bold text-[#FFFFFF]">
                اختبار الترجمة الحية عبر الخادم الوسيط
              </h2>
              <div className="text-xs text-[#CBD5D2]">
                اللهجة: {activeDialectLabel} · أساسي: {groqConfigured ? 'Groq جاهز' : 'GROQ_API_KEY غير مضبوط'} · احتياطي: {geminiConfigured ? 'Gemini جاهز' : 'GEMINI_API_KEY غير مضبوط'}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => {
                const nextStyle = { ...tvStyle, showOriginal: !tvStyle.showOriginal };
                onUpdateTvStyle(nextStyle);
                sendNativeSubtitle('subtitle-settings', undefined, undefined, nextStyle);
              }}
              className="min-h-[36px] px-3 rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/20 hover:border-[#10B981] text-[#FFFFFF] cursor-pointer"
            >
              {tvStyle.showOriginal ? 'إخفاء النص الأصلي' : 'إظهار النص الأصلي'}
            </button>
          </div>
        </div>

        <form onSubmit={handleTranslate} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            dir="ltr"
            value={inputLine}
            onChange={(e) => setInputLine(e.target.value)}
            placeholder="Get to the car now, they are coming!"
            className="flex-1 min-h-[44px] px-3.5 text-sm rounded-[8px] bg-[#0B0F0E] border border-[#CBD5D2]/20 focus:border-[#10B981] focus:outline-none text-[#FFFFFF]"
          />
          <button
            type="submit"
            disabled={translating || !inputLine.trim()}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold rounded-[8px] bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-[#0B0F0E] hover:text-[#FFFFFF] transition-colors cursor-pointer shrink-0"
          >
            <Play className="w-4 h-4" aria-hidden="true" />
            <span>{translating ? 'جاري الترجمة...' : 'ترجمة وعرض'}</span>
          </button>
        </form>

        {trError && (
          <p className="text-xs text-[#CBD5D2] bg-[#0B0F0E] border border-[#CBD5D2]/15 rounded-[8px] px-3.5 py-2.5">
            {trError}
          </p>
        )}

        {currentSub && (
          <div className="pt-2 border-t border-[#CBD5D2]/10 flex flex-wrap items-center justify-between gap-2 text-xs text-[#CBD5D2]">
            <span>المصدر: {currentSub.sourceLabel}</span>
            <span className="tabular-nums">
              الذاكرة: {cacheStats.entries} · مُوفّر بالذاكرة: {cacheStats.cacheHits} · تخطي Diff: {cacheStats.diffSkips} · Groq: {cacheStats.groqCalls} · Gemini: {cacheStats.geminiCalls}
            </span>
          </div>
        )}
      </section>

      {/* Clean 3-Card Architecture Summary with User Brand Icons */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 space-y-2.5">
          <img
            src="/assets/aistudio/icon_bluetooth_controller_transparent_512_d57821ea.png"
            alt="يد التحكم بالبلوتوث"
            className="w-10 h-10 object-contain"
          />
          <h3 className="text-sm font-bold text-[#FFFFFF]">تحكم بالبلوتوث بوضعين</h3>
          <p className="text-xs text-[#CBD5D2] leading-relaxed">
            ربط اليد مباشرة بالكونسل لأقل تأخير ممكن (0ms إضافي)، أو ربطها بتطبيق Android وتمرير المدخلات عبر DataChannel.
          </p>
        </div>

        <div className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 space-y-2.5">
          <img
            src="/assets/aistudio/icon_arabic_subtitles_transparent_512_60634ea5.png"
            alt="ترجمة عربية مدمجة"
            className="w-10 h-10 object-contain"
          />
          <h3 className="text-sm font-bold text-[#FFFFFF]">تجاوز منع طبقات HDMI في LG</h3>
          <p className="text-xs text-[#CBD5D2] leading-relaxed">
            عرض بث WebRTC المحلي والترجمة العربية فوق عنصر &lt;video&gt; داخل نفس تطبيق LG webOS (.ipk) بدون أي طبقة خارجية.
          </p>
        </div>

        <div className="rounded-[12px] bg-[#121917] border border-[#CBD5D2]/15 p-5 space-y-2.5">
          <img
            src="/assets/aistudio/icon_verified_shield_transparent_512_bf781b9d.png"
            alt="أمان المفاتيح"
            className="w-10 h-10 object-contain"
          />
          <h3 className="text-sm font-bold text-[#FFFFFF]">مفاتيح API محمية على الخادم</h3>
          <p className="text-xs text-[#CBD5D2] leading-relaxed">
            Groq أساسي وGemini احتياطي عند 429 أو الفشل. تقرأ المفاتيح حصراً من متغيرات البيئة داخل Vercel ولا تظهر في الكود.
          </p>
        </div>
      </section>
    </div>
  );
};
