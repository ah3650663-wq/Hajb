import React, { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { Camera, CameraOff, Check, Keyboard, X } from 'lucide-react';

interface QrScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCodeDetected: (code: string) => void;
}

function extractSixDigitCode(raw: string): string | null {
  const trimmed = raw.trim();
  if (/^\d{6}$/.test(trimmed)) return trimmed;
  try {
    const url = new URL(trimmed);
    const pairParam = url.searchParams.get('pair');
    if (pairParam && /^\d{6}$/.test(pairParam)) return pairParam;
  } catch {
    // Not a URL, check regex below
  }
  const match = trimmed.match(/(?:pair=|code=)?(\d{6})/);
  return match ? match[1] : null;
}

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  isOpen,
  onClose,
  onCodeDetected,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const handledRef = useRef(false);

  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [manualCode, setManualCode] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    handledRef.current = false;
    setCameraError(null);
    setManualError(null);
    setCameraActive(false);

    let cancelled = false;

    const stopStream = () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
      setCameraActive(false);
    };

    const startCamera = async () => {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        setCameraError('المتصفح لا يدعم تشغيل الكاميرا هنا. أدخل الرمز المكوّن من 6 أرقام يدوياً.');
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        await video.play();
        setCameraActive(true);

        const scanFrame = () => {
          if (cancelled || handledRef.current) return;
          const v = videoRef.current;
          const canvas = canvasRef.current;
          if (v && canvas && v.readyState >= 2 && v.videoWidth > 0 && v.videoHeight > 0) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const qr = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (qr?.data) {
                const code = extractSixDigitCode(qr.data);
                if (code) {
                  handledRef.current = true;
                  stopStream();
                  onCodeDetected(code);
                  onClose();
                  return;
                }
              }
            }
          }
          rafRef.current = window.requestAnimationFrame(scanFrame);
        };

        rafRef.current = window.requestAnimationFrame(scanFrame);
      } catch {
        if (!cancelled) {
          setCameraError(
            'تعذر فتح الكاميرا أو تم رفض الإذن. يمكنك إدخال رمز التلفاز (6 أرقام) مباشرة بالأسفل.'
          );
        }
      }
    };

    void startCamera();

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      cancelled = true;
      stopStream();
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose, onCodeDetected]);

  if (!isOpen) return null;

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = manualCode.replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) {
      setManualError('أدخل رمز التلفاز كاملاً (6 أرقام).');
      return;
    }
    setManualError(null);
    onCodeDetected(cleaned);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-scanner-title"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md bg-white dark:bg-[#0c0c0e] border border-neutral-200 dark:border-neutral-800 rounded-2xl p-5 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Camera className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
            <h2
              id="qr-scanner-title"
              className="text-base font-semibold text-neutral-900 dark:text-white"
            >
              مسح رمز QR على التلفاز
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الماسح"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-neutral-200 dark:border-neutral-800 text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-900"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        {/* Live Camera Viewfinder */}
        <div className="relative aspect-square w-full overflow-hidden rounded-2xl bg-[#050506] border border-neutral-200 dark:border-neutral-800 flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {cameraActive && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-56 h-56 rounded-2xl border-2 border-emerald-400/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
            </div>
          )}

          {!cameraActive && !cameraError && (
            <p className="absolute inset-x-6 text-center text-xs text-neutral-300">
              جاري تشغيل الكاميرا... وجّهها نحو رمز QR الظاهر في شاشة التلفاز.
            </p>
          )}

          {cameraError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center">
              <CameraOff className="w-8 h-8 text-amber-400" aria-hidden="true" />
              <p className="text-xs leading-relaxed text-neutral-200">{cameraError}</p>
            </div>
          )}
        </div>

        {/* Manual 6-digit Fallback */}
        <form
          onSubmit={handleManualSubmit}
          className="pt-3 border-t border-neutral-200 dark:border-neutral-800 space-y-2.5"
        >
          <label
            htmlFor="manual-qr-code"
            className="flex items-center gap-2 text-xs font-medium text-neutral-700 dark:text-neutral-300"
          >
            <Keyboard className="w-4 h-4 text-neutral-500" aria-hidden="true" />
            <span>أو أدخل الرمز المكوّن من 6 أرقام يدوياً</span>
          </label>
          <div className="flex gap-2 min-w-0">
            <input
              id="manual-qr-code"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={manualCode}
              onChange={(e) => {
                setManualCode(e.target.value.replace(/\D/g, '').slice(0, 6));
                setManualError(null);
              }}
              placeholder="مثال: 482910"
              className="flex-1 min-w-0 min-h-[44px] px-3.5 text-center text-base font-semibold tracking-[0.25em] tabular-nums bg-neutral-50 dark:bg-[#070708] border border-neutral-300 dark:border-neutral-800 rounded-xl text-neutral-900 dark:text-white"
              dir="ltr"
            />
            <button
              type="submit"
              className="min-h-[44px] px-4 inline-flex items-center gap-1.5 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl whitespace-nowrap shrink-0"
            >
              <Check className="w-4 h-4" aria-hidden="true" />
              <span>ربط</span>
            </button>
          </div>
          {manualError && (
            <p className="text-xs text-red-600 dark:text-red-400">{manualError}</p>
          )}
        </form>
      </div>
    </div>
  );
};
