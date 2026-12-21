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
}

const DEFAULT_APK_STATUS: ApkStatus = {
  available: false,
  fileName: 'yalla-arabi.apk',
  downloadUrl: '/downloads/yalla-arabi.apk',
  sizeBytes: 0,
  embeddedIpkAvailable: false,
  embeddedIpkSizeBytes: 0,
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

    apiFetch('/api/apk-status')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Partial<ApkStatus> | null) => {
        if (!active || !data) return;
        const next: ApkStatus = {
          available: Boolean(data.available),
          fileName: data.fileName || 'yalla-arabi.apk',
          downloadUrl: data.downloadUrl || '/downloads/yalla-arabi.apk',
          sizeBytes: Number(data.sizeBytes) || 0,
          embeddedIpkAvailable: Boolean(data.embeddedIpkAvailable),
          embeddedIpkSizeBytes: Number(data.embeddedIpkSizeBytes) || 0,
        };
        cachedStatus = next;
        setStatus(next);
      })
      .catch(() => {
        // Keep honest default: available = false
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
  onMissingBuild?: () => void;
}

export const ApkDownloadButton: React.FC<ApkDownloadButtonProps> = ({
  variant = 'hero',
  onMissingBuild,
}) => {
  const { status } = useApkStatus();
  const [notice, setNotice] = useState(false);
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

  if (status.available) {
    return (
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
    );
  }

  return (
    <div className={variant === 'header' ? 'relative shrink-0' : 'inline-flex flex-col items-start gap-2'}>
      <button
        type="button"
        onClick={() => {
          setNotice((prev) => !prev);
          onMissingBuild?.();
        }}
        className={buttonClasses}
      >
        <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{variant === 'header' ? 'تحميل APK' : label}</span>
      </button>

      {notice && variant === 'hero' && (
        <p className="max-w-lg text-xs text-[#CBD5D2] bg-[#121917] border border-[#CBD5D2]/20 rounded-[8px] px-3 py-2 leading-relaxed">
          ملف <bdi dir="ltr" className="ltr-isolate font-mono text-[#FFFFFF]">yalla-arabi.apk</bdi> غير مولَّد داخل هذه البيئة السحابية لعدم توفر Android SDK/Gradle هنا. شغّل مسار البناء <bdi dir="ltr" className="ltr-isolate font-mono text-[#FFFFFF]">.github/workflows/build-apk.yml</bdi> لإنتاج APK الحقيقي مع <bdi dir="ltr" className="ltr-isolate font-mono text-[#FFFFFF]">yalla_arabi_tv.ipk</bdi> المدمج داخله وتوفيره مباشرة على <bdi dir="ltr" className="ltr-isolate font-mono text-[#FFFFFF]">/downloads/yalla-arabi.apk</bdi>.
        </p>
      )}
    </div>
  );
};
