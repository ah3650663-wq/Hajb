import type { Worker } from 'tesseract.js';

let ocrWorkerPromise: Promise<Worker> | null = null;
let lastFrameSignature: Uint8Array | null = null;

async function getOcrWorker(): Promise<Worker> {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = (async () => {
      const { createWorker } = await import('tesseract.js');
      const worker = await createWorker('eng');
      return worker;
    })().catch((err) => {
      ocrWorkerPromise = null;
      throw err;
    });
  }
  return ocrWorkerPromise;
}

export function resetOcrFrameCache(): void {
  lastFrameSignature = null;
}

function buildGrayscaleSignature(canvas: HTMLCanvasElement): Uint8Array {
  const sample = document.createElement('canvas');
  sample.width = 32;
  sample.height = 12;
  const sCtx = sample.getContext('2d');
  if (!sCtx) return new Uint8Array(0);
  sCtx.drawImage(canvas, 0, 0, 32, 12);
  const data = sCtx.getImageData(0, 0, 32, 12).data;
  const sig = new Uint8Array(32 * 12);
  for (let i = 0; i < sig.length; i += 1) {
    const idx = i * 4;
    sig[i] = Math.round(data[idx] * 0.299 + data[idx + 1] * 0.587 + data[idx + 2] * 0.114);
  }
  return sig;
}

function hasFrameChanged(sig: Uint8Array, threshold = 9): boolean {
  if (!lastFrameSignature || lastFrameSignature.length !== sig.length) {
    lastFrameSignature = sig;
    return true;
  }
  let diffSum = 0;
  for (let i = 0; i < sig.length; i += 1) {
    diffSum += Math.abs(sig[i] - lastFrameSignature[i]);
  }
  const avgDiff = diffSum / Math.max(1, sig.length);
  if (avgDiff >= threshold) {
    lastFrameSignature = sig;
    return true;
  }
  return false;
}

export function cleanOcrText(raw: string): string {
  return raw
    .replace(/[\r\n]+/g, ' ')
    .replace(/[|_~`^]+/g, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

export async function recognizeSubtitleFromSource(
  source: HTMLVideoElement | HTMLCanvasElement,
  roiTopPercent: number,
  roiHeightPercent: number,
  forceRun = false
): Promise<{ text: string; skipped: boolean } | null> {
  const srcW =
    source instanceof HTMLVideoElement ? source.videoWidth : source.width;
  const srcH =
    source instanceof HTMLVideoElement ? source.videoHeight : source.height;
  if (!srcW || !srcH) return null;

  const cropY = Math.round((Math.max(0, Math.min(90, roiTopPercent)) / 100) * srcH);
  const cropH = Math.max(
    24,
    Math.round((Math.max(8, Math.min(45, roiHeightPercent)) / 100) * srcH)
  );
  const safeH = Math.min(cropH, srcH - cropY);
  if (safeH <= 0) return null;

  const cropCanvas = document.createElement('canvas');
  cropCanvas.width = Math.min(960, srcW);
  cropCanvas.height = Math.round((safeH / srcW) * cropCanvas.width);
  const ctx = cropCanvas.getContext('2d');
  if (!ctx) return null;

  ctx.drawImage(source, 0, cropY, srcW, safeH, 0, 0, cropCanvas.width, cropCanvas.height);

  // Skip OCR if subtitle region visually unchanged
  const signature = buildGrayscaleSignature(cropCanvas);
  if (!forceRun && !hasFrameChanged(signature)) {
    return { text: '', skipped: true };
  }

  // Mild high-contrast grayscale boost for cleaner game subtitle OCR
  const imgData = ctx.getImageData(0, 0, cropCanvas.width, cropCanvas.height);
  const px = imgData.data;
  for (let i = 0; i < px.length; i += 4) {
    const gray = px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114;
    const boosted = gray > 150 ? 255 : gray < 75 ? 0 : gray;
    px[i] = boosted;
    px[i + 1] = boosted;
    px[i + 2] = boosted;
  }
  ctx.putImageData(imgData, 0, 0);

  const worker = await getOcrWorker();
  const result = await worker.recognize(cropCanvas);
  const cleaned = cleanOcrText(result.data.text || '');
  return { text: cleaned, skipped: false };
}

export async function terminateOcrWorker(): Promise<void> {
  if (!ocrWorkerPromise) return;
  try {
    const worker = await ocrWorkerPromise;
    await worker.terminate();
  } catch {
    // Ignore cleanup errors
  } finally {
    ocrWorkerPromise = null;
    lastFrameSignature = null;
  }
}
