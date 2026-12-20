import { DiscoveredTv } from '../types';

interface CastMediaInfo {
  contentId: string;
  contentType: string;
}

interface CastLoadRequest {
  autoplay: boolean;
}

interface CastSession {
  getSessionId: () => string;
  getCastDevice: () => { friendlyName?: string; modelName?: string };
  loadMedia: (req: CastLoadRequest) => Promise<unknown>;
  setMute: (muted: boolean) => Promise<void>;
  endSession: (stopCasting: boolean) => void;
}

interface CastContextInstance {
  setOptions: (options: { receiverApplicationId: string; autoJoinPolicy: string }) => void;
  requestSession: () => Promise<void>;
  getCurrentSession: () => CastSession | null;
}

interface CastWindow extends Window {
  __onGCastApiAvailable?: (isAvailable: boolean) => void;
  cast?: {
    framework?: {
      CastContext?: {
        getInstance: () => CastContextInstance;
      };
    };
  };
  chrome?: {
    cast?: {
      AutoJoinPolicy: { ORIGIN_SCOPED: string };
      media: {
        DEFAULT_MEDIA_RECEIVER_APP_ID: string;
        MediaInfo: new (contentId: string, contentType: string) => CastMediaInfo;
        LoadRequest: new (mediaInfo: CastMediaInfo) => CastLoadRequest;
        GenericMediaMetadata: new () => { title?: string; images?: Array<{ url: string }> };
      };
      Image: new (url: string) => { url: string };
    };
  };
}

let sdkLoadPromise: Promise<boolean> | null = null;

export function isRunningInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

export function loadGoogleCastSdk(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  const w = window as CastWindow;

  if (w.cast?.framework?.CastContext && w.chrome?.cast?.media) {
    return Promise.resolve(true);
  }

  if (sdkLoadPromise) return sdkLoadPromise;

  sdkLoadPromise = new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      sdkLoadPromise = null;
      resolve(false);
    }, 4500);

    w.__onGCastApiAvailable = (isAvailable: boolean) => {
      window.clearTimeout(timer);
      if (!isAvailable || !w.cast?.framework?.CastContext || !w.chrome?.cast) {
        sdkLoadPromise = null;
        resolve(false);
        return;
      }
      try {
        const ctx = w.cast.framework.CastContext.getInstance();
        ctx.setOptions({
          receiverApplicationId: w.chrome.cast.media.DEFAULT_MEDIA_RECEIVER_APP_ID,
          autoJoinPolicy: w.chrome.cast.AutoJoinPolicy.ORIGIN_SCOPED,
        });
        resolve(true);
      } catch {
        sdkLoadPromise = null;
        resolve(false);
      }
    };

    const existing = document.querySelector('script[data-hajb-cast="1"]');
    if (existing) {
      existing.remove();
    }
    const script = document.createElement('script');
    script.src =
      'https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1';
    script.async = true;
    script.dataset.hajbCast = '1';
    script.onerror = () => {
      window.clearTimeout(timer);
      sdkLoadPromise = null;
      resolve(false);
    };
    document.head.appendChild(script);
  });

  return sdkLoadPromise;
}

export function hasActiveCastSession(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as CastWindow;
  try {
    return Boolean(w.cast?.framework?.CastContext?.getInstance()?.getCurrentSession());
  } catch {
    return false;
  }
}

export async function requestRealCastSession(): Promise<{
  ok: boolean;
  blockedInIframe?: boolean;
  tv?: DiscoveredTv;
  message: string;
}> {
  if (isRunningInIframe()) {
    return {
      ok: false,
      blockedInIframe: true,
      message:
        'المعاينة تعمل داخل إطار محمي يمنع نافذة Cast؛ افتح التطبيق في نافذة متصفح Chrome مستقلة وسيتعرف على شاشات Cast في بيتك فوراً.',
    };
  }

  const ready = await loadGoogleCastSdk();
  const w = window as CastWindow;

  if (ready && w.cast?.framework?.CastContext) {
    try {
      const ctx = w.cast.framework.CastContext.getInstance();
      await ctx.requestSession();
      const session = ctx.getCurrentSession();
      if (!session) {
        return { ok: false, message: 'لم تكتمل جلسة Cast مع التلفزيون.' };
      }
      const dev = session.getCastDevice();
      const friendlyName = dev.friendlyName || 'شاشة Google Cast';
      return {
        ok: true,
        tv: {
          id: `cast-${session.getSessionId() || Date.now()}`,
          name: friendlyName,
          room: 'بث Cast مباشر',
          model: dev.modelName || 'Google Cast Receiver',
          platform: 'cast',
          ip: 'cast-session',
          port: 8009,
          signalStrength: 'قوي جداً',
          supportsZeroCut: false,
          supportsOverlayImage: true,
          supportsLiveSubtitles: false,
          source: 'cast_sdk',
        },
        message: `تم الربط عبر Google Cast مع «${friendlyName}».`,
      };
    } catch (err) {
      const code =
        typeof err === 'object' && err && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const msg = err instanceof Error ? err.message : String(err);
      if (code === 'cancel' || /cancel/i.test(msg)) {
        return { ok: false, message: 'تم إلغاء اختيار شاشة Cast.' };
      }
      return {
        ok: false,
        message:
          'لم يتم العثور على أجهزة Cast قريبة. تأكد أن الجوال والتلفزيون على نفس شبكة الواي فاي وتعمل من متصفح Chrome.',
      };
    }
  }

  // Fallback check for PresentationRequest outside iframe
  const PresReq = (
    window as unknown as {
      PresentationRequest?: new (urls: string[]) => { start: () => Promise<unknown> };
    }
  ).PresentationRequest;

  if (!PresReq) {
    return {
      ok: false,
      message:
        'متصفحك الحالي لا يدعم Google Cast Sender. استخدم Google Chrome على أندرويد أو الكمبيوتر للربط المباشر عبر Cast.',
    };
  }

  try {
    const req = new PresReq([`${window.location.origin}/shield-black.png`]);
    await req.start();
    return {
      ok: true,
      tv: {
        id: `cast-pres-${Date.now()}`,
        name: 'شاشة Cast قريبة',
        room: 'بث Cast مباشر',
        model: 'Cast Display',
        platform: 'cast',
        ip: 'cast-session',
        port: 8009,
        signalStrength: 'ممتاز',
        supportsZeroCut: false,
        supportsOverlayImage: true,
        supportsLiveSubtitles: false,
        source: 'cast_sdk',
      },
      message: 'تم فتح جلسة البث عبر Cast.',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (/cancel|abort/i.test(msg)) {
      return { ok: false, message: 'تم إلغاء اختيار شاشة Cast.' };
    }
    return {
      ok: false,
      message:
        'تعذر العثور على مستقبل Cast متاح من المتصفح. استخدم Chrome على نفس شبكة الواي فاي أو شغّل أداة الواي فاي المحلية.',
    };
  }
}

export async function sendCastShieldCommand(
  hideScreen: boolean,
  imageUrl?: string
): Promise<{ ok: boolean; message: string }> {
  const w = window as CastWindow;
  const session = w.cast?.framework?.CastContext?.getInstance()?.getCurrentSession();
  if (!session || !w.chrome?.cast?.media) {
    return {
      ok: false,
      message: 'جلسة Cast غير نشطة حالياً. اضغط «ربط عبر Cast» لإعادة الاتصال بالشاشة.',
    };
  }

  if (!hideScreen) {
    try {
      session.endSession(true);
      return { ok: true, message: 'تم إيقاف غطاء Cast وإظهار الشاشة.' };
    } catch {
      return { ok: false, message: 'تعذر إنهاء جلسة Cast.' };
    }
  }

  try {
    const resolvedUrl =
      imageUrl && /^https?:\/\//i.test(imageUrl)
        ? imageUrl
        : `${window.location.origin}/shield-black.png`;
    const mimeType = /\.jpe?g(?:$|\?)/i.test(resolvedUrl)
      ? 'image/jpeg'
      : /\.webp(?:$|\?)/i.test(resolvedUrl)
      ? 'image/webp'
      : 'image/png';
    const mediaInfo = new w.chrome.cast.media.MediaInfo(resolvedUrl, mimeType);
    const request = new w.chrome.cast.media.LoadRequest(mediaInfo);
    request.autoplay = true;
    await session.loadMedia(request);
    return { ok: true, message: 'تم حجب الشاشة عبر Google Cast بنجاح.' };
  } catch {
    return {
      ok: false,
      message: 'تعذر إرسال صورة الحجب لجهاز Cast. تأكد من استمرار الاتصال بالشبكة.',
    };
  }
}

export async function sendCastMuteCommand(
  muted: boolean
): Promise<{ ok: boolean; message: string }> {
  const w = window as CastWindow;
  const session = w.cast?.framework?.CastContext?.getInstance()?.getCurrentSession();
  if (!session) {
    return { ok: false, message: 'جلسة Cast غير نشطة.' };
  }
  try {
    await session.setMute(muted);
    return { ok: true, message: muted ? 'تم كتم صوت Cast.' : 'تمت إعادة صوت Cast.' };
  } catch {
    return { ok: false, message: 'تعذر التحكم في صوت Cast.' };
  }
}
