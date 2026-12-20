import JSZip from 'jszip';

export interface LgWebosBundleInfo {
  fileName: string;
  sizeBytes: number;
}

const LG_FILES = [
  { path: '/lg-webos-app/appinfo.json', zipName: 'lg-webos-app/appinfo.json' },
  { path: '/lg-webos-app/index.html', zipName: 'lg-webos-app/index.html' },
  { path: '/lg-webos-app/styles.css', zipName: 'lg-webos-app/styles.css' },
  { path: '/lg-webos-app/app.js', zipName: 'lg-webos-app/app.js' },
  { path: '/lg-webos-app/qrcode-lib.js', zipName: 'lg-webos-app/qrcode-lib.js' },
  { path: '/lg-webos-app/icon.png', zipName: 'lg-webos-app/icon.png', binary: true },
  { path: '/lg-webos-app/largeIcon.png', zipName: 'lg-webos-app/largeIcon.png', binary: true },
  { path: '/lg-webos-app/deploy-lg.sh', zipName: 'lg-webos-app/deploy-lg.sh' },
  { path: '/lg-webos-app/README-AR.md', zipName: 'lg-webos-app/README-AR.md' },
];

export async function downloadLgWebosProjectZip(): Promise<LgWebosBundleInfo> {
  const zip = new JSZip();

  for (const file of LG_FILES) {
    try {
      const res = await fetch(file.path);
      if (!res.ok) continue;
      if (file.binary) {
        zip.file(file.zipName, await res.blob());
      } else {
        zip.file(file.zipName, await res.text());
      }
    } catch {
      // Skip unavailable file if running from static build without copying lg-webos-app
    }
  }

  // Fallback embedded minimal manifest & README so zip is never empty
  if (!zip.file('lg-webos-app/appinfo.json')) {
    zip.file(
      'lg-webos-app/appinfo.json',
      JSON.stringify(
        {
          id: 'com.yallaarabi.tv',
          version: '1.0.0',
          vendor: 'Yalla Arabi',
          type: 'web',
          main: 'index.html',
          title: 'يلا عربي',
          icon: 'icon.png',
          largeIcon: 'largeIcon.png',
          bgColor: '#0B0F0E',
          resolution: '1920x1080',
        },
        null,
        2
      )
    );
  }

  const blob = await zip.generateAsync({ type: 'blob' });
  const fileName = 'yalla-arabi-lg-webos.zip';
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);

  return { fileName, sizeBytes: blob.size };
}
