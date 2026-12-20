import { CustomShieldImage } from '../types';

export const MIN_SHIELD_WIDTH = 1200;
export const MIN_SHIELD_HEIGHT = 675;
export const TARGET_ASPECT_RATIO = 16 / 9;
export const ASPECT_RATIO_TOLERANCE = 0.12;
export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB (supports 4K PS5 PNG screenshots)

export type ImageValidationResult =
  | { ok: true; image: CustomShieldImage }
  | { ok: false; error: string };

const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp|avif|bmp)$/i;
const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/webp',
  'image/avif',
  'image/bmp',
];

function compressToTvDataUrl(
  img: HTMLImageElement,
  originalWidth: number,
  originalHeight: number
): string | null {
  const maxWidth = 1920;
  const maxHeight = 1080;
  const scale = Math.min(1, maxWidth / originalWidth, maxHeight / originalHeight);
  const targetW = Math.round(originalWidth * scale);
  const targetH = Math.round(originalHeight * scale);

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(img, 0, 0, targetW, targetH);

  let dataUrl = canvas.toDataURL('image/jpeg', 0.88);
  if (dataUrl.length > 900_000) {
    dataUrl = canvas.toDataURL('image/jpeg', 0.72);
  }
  if (!dataUrl || dataUrl === 'data:,') {
    return null;
  }
  return dataUrl;
}

export function validateShieldImageFile(file: File): Promise<ImageValidationResult> {
  return new Promise((resolve) => {
    const hasValidMime = file.type ? ALLOWED_MIME_TYPES.includes(file.type.toLowerCase()) : false;
    const hasValidExt = ALLOWED_EXTENSIONS.test(file.name);

    if (!hasValidMime && !hasValidExt) {
      resolve({
        ok: false,
        error: 'تم رفض الملف: يُسمح فقط بملفات الصور (JPG أو PNG أو WebP أو AVIF).',
      });
      return;
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      const sizeMb = (file.size / (1024 * 1024)).toFixed(1);
      resolve({
        ok: false,
        error: `تم رفض الصورة: حجم الملف (${sizeMb} MB) يتجاوز الحد الأقصى المسموح (15 MB).`,
      });
      return;
    }

    const objectUrl = URL.createObjectURL(file);
    const img = new Image();

    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      resolve({
        ok: false,
        error: 'تعذر قراءة أبعاد الصورة. تأكد إن الملف صورة سليمة غير تالفة.',
      });
    };

    img.onload = () => {
      const width = img.naturalWidth;
      const height = img.naturalHeight;
      const ratio = width / height;

      if (width <= height) {
        URL.revokeObjectURL(objectUrl);
        resolve({
          ok: false,
          error: `تم رفض الصورة: الصورة طولية أو مربعة (${width}×${height}). لازم تكون أفقية بمقاس التلفزيون (16:9).`,
        });
        return;
      }

      if (width < MIN_SHIELD_WIDTH || height < MIN_SHIELD_HEIGHT) {
        URL.revokeObjectURL(objectUrl);
        resolve({
          ok: false,
          error: `تم رفض الصورة: الدقة (${width}×${height}) ضعيفة، والحد الأدنى المطلوب لشاشة التلفزيون هو ${MIN_SHIELD_WIDTH}×${MIN_SHIELD_HEIGHT} بكسل.`,
        });
        return;
      }

      if (Math.abs(ratio - TARGET_ASPECT_RATIO) > ASPECT_RATIO_TOLERANCE) {
        URL.revokeObjectURL(objectUrl);
        resolve({
          ok: false,
          error: `تم رفض الصورة: أبعادها (${width}×${height} — نسبة ${ratio.toFixed(2)}) ما تطابق مقاس شاشة التلفزيون 16:9 (مثل 1920×1080 أو 1280×720).`,
        });
        return;
      }

      const optimizedDataUrl = compressToTvDataUrl(img, width, height);
      URL.revokeObjectURL(objectUrl);

      if (!optimizedDataUrl) {
        resolve({
          ok: false,
          error: 'تعذر معالجة الصورة داخل المتصفح. جرّب حفظها بصيغة JPG أو PNG وإعادة الرفع.',
        });
        return;
      }

      resolve({
        ok: true,
        image: {
          dataUrl: optimizedDataUrl,
          fileName: file.name,
          width,
          height,
        },
      });
    };

    img.src = objectUrl;
  });
}
