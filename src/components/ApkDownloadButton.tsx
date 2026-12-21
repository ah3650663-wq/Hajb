import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiFetch } from '../utils/apiClient';
import { isNativeAndroid } from '../utils/nativeBridge';

export interface ApkStatus {
  available: boolean;
  fileName: string;
  downloadUrl: string;
  sizeBytes: number;
  embeddedIpkAvailable: boolean;
  embeddedIpkSizeBytes: number;
  probeFailed: boolean;
}

const DEFAULT_APK_STATUS: ApkStatus = {
  available: false,
  fileName: 'yalla-arabi.apk',
  downloadUrl: '/downloads/yalla-arabi.apk',
  sizeBytes: 0,
  embeddedIpkAvailable: false,
  embeddedIpkSizeBytes: 0,
  probeFailed: false,
};

let cachedStatus: ApkStatus | null = null;

export function useApkStatus() {
  const [status, setStatus] = useState<ApkStatus>(cachedStatus ?? DEFAULT_APK_STATUS);
  const [checked, setChecked] = useState(Boolean(cachedStatus));

  useEffect(() => {
    let active = true;
    if (isNativeAndroid()) {
      setChecked(true);
      return () => {
        active = false;
      };
    }

    const apkProbe = fetch('/downloads/yalla-arabi.apk', {
      method: 'HEAD',
      cache: 'no-store',
    }).catch(() => null);
    const metadata = apiFetch('/api/apk-status')
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null);

    Promise.all([apkProbe, metadata]).then(([apkResponse, data]: [
      Response | null,
      Partial<ApkStatus> | null,
    ]) => {
        if (!active) return;
        const next: ApkStatus = {
          available: Boolean(apkResponse?.ok),
          fileName: 'yalla-arabi.apk',
          downloadUrl: '/downloads/yalla-arabi.apk',
          sizeBytes: Number(apkResponse?.headers.get('content-length')) || 0,
          embeddedIpkAvailable: Boolean(data?.embeddedIpkAvailable),
          embeddedIpkSizeBytes: Number(data?.embeddedIpkSizeBytes) || 0,
          probeFailed: apkResponse === null,
        };
        cachedStatus = next;
        setStatus(next);
      })
      .finally(() => {
        if (active) setChecked(true);
      });
    return () => {
      active = false;
    };
  }, []);

  return { status, checked };
}

interface ApkDownloadButtonProps {
  variant?: 'header' | 'hero';
}

export const ApkDownloadButton: React.FC<ApkDownloadButtonProps> = ({
  variant = 'hero',
}) => {
  const { status, checked } = useApkStatus();
  if (isNativeAndroid()) return null;

  const label = 'تحميل تطبيق يلا عربي (APK)';
  const sizeLabel =
    status.available && status.sizeBytes > 0
      ? ` (${(status.sizeBytes / (1024 * 1024)).toFixed(1)} MB)`
      : '';

  const buttonClasses =
    variant === 'header'
      ? 'min-h-[40px] inline-flex items-center gap-2 px-3.5 sm:px-4 text-xs font-semibold rounded-[8px] bg-[#10B981] hover:bg-[#059669] text-[#0B0F0E] hover:text-[#FFFFFF] transition-colors cursor-pointer whitespace-nowrap shrink-0'
      : 'min-h-[46px] inline-flex items-center justify-center gap-2 px-5 text-sm font-semibold rounded-[8px] bg-[#10B981] hover:bg-[#059669] text-[#0B0F0E] hover:text-[#FFFFFF] transition-colors cursor-pointer whitespace-nowrap shrink-0';

  return (
    <div className={variant === 'header' ? 'shrink-0' : 'inline-flex flex-col items-start gap-2'}>
      <a
        href={status.downloadUrl}
        download="yalla-arabi.apk"
        className={buttonClasses}
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>
          {variant === 'header' ? 'تحميل APK' : `${label}${sizeLabel}`}
        </span>
      </a>
      {!status.available && checked && status.probeFailed && variant === 'hero' && (
        <p className="max-w-lg text-xs text-[#CBD5D2]">
          تعذر التحقق من حجم الملف حالياً؛ رابط التنزيل المباشر متاح للمحاولة.
        </p>
      )}
    </div>
  );
};
