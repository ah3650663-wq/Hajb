export function buildLgAppInfoJson(receiverUrl: string): string {
  return JSON.stringify(
    {
      id: 'com.yallaarabi.tv',
      version: '1.0.0',
      vendor: 'Yalla Arabi',
      type: 'web',
      main: 'index.html',
      title: 'يلا عربي للتلفاز',
      appDescription: `Yalla Arabi TV Receiver (${receiverUrl})`,
      icon: 'icon.png',
      largeIcon: 'largeIcon.png',
      resolution: '1920x1080',
      bgColor: '#050506',
    },
    null,
    2
  );
}

export function buildLgIndexHtml(receiverUrl: string): string {
  return `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>يلا عربي للتلفاز</title>
  <meta http-equiv="refresh" content="0;url=${receiverUrl}" />
</head>
<body style="background:#050506;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0">
  <p>جاري تشغيل تطبيق يلا عربي للتلفاز...</p>
  <script>window.location.replace(${JSON.stringify(receiverUrl)});</script>
</body>
</html>`;
}

export function buildLgDeployScript(ip: string, passphrase: string, receiverUrl: string): string {
  return `// yalla-arabi-lg-deploy.mjs — أداة تثبيت تطبيق يلا عربي على شاشة LG webOS (وضع المطور)
// المتطلبات المجانية: npm install -g @webosose/ares-cli
// التشغيل: node yalla-arabi-lg-deploy.mjs
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const TV_IP = ${JSON.stringify(ip || '192.168.1.45')};
const TV_PASSPHRASE = ${JSON.stringify(passphrase || 'YOUR_PASS')};
const RECEIVER_URL = ${JSON.stringify(receiverUrl)};
const APP_DIR = path.resolve('./yalla-arabi-webos');

fs.mkdirSync(APP_DIR, { recursive: true });
fs.writeFileSync(path.join(APP_DIR, 'appinfo.json'), ${JSON.stringify(buildLgAppInfoJson(receiverUrl))});
fs.writeFileSync(path.join(APP_DIR, 'index.html'), ${JSON.stringify(buildLgIndexHtml(receiverUrl))});

console.log('1) إعداد اتصال وضع المطور مع شاشة LG:', TV_IP);
execSync(\`ares-setup-device --add lg_yalla -i "host=\${TV_IP}" -i "port=9922" -i "username=prisoner"\`, { stdio: 'inherit' });
console.log('2) جلب مفتاح SSH من التلفاز (استخدم Passphrase:', TV_PASSPHRASE, ')');
execSync('ares-novacom --device lg_yalla --getkey', { stdio: 'inherit' });
console.log('3) حزم تطبيق يلا عربي...');
execSync(\`ares-package "\${APP_DIR}"\`, { stdio: 'inherit' });
console.log('4) تثبيت التطبيق على شاشة LG وتشغيله لعرض رمز QR...');
execSync('ares-install --device lg_yalla com.yallaarabi.tv_1.0.0_all.ipk', { stdio: 'inherit' });
execSync('ares-launch --device lg_yalla com.yallaarabi.tv', { stdio: 'inherit' });
console.log('تم التثبيت بنجاح! امسح رمز QR الظاهر على شاشة التلفاز من تطبيق يلا عربي على جوالك.');
console.log('الرابط المباشر:', RECEIVER_URL);
`;
}

export function buildSamsungTizenConfigXml(receiverUrl: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<widget xmlns="http://www.w3.org/ns/widgets" xmlns:tizen="http://tizen.org/ns/widgets" id="http://yallaarabi.app/tv" version="1.0.0" viewmodes="fullscreen">
  <tizen:application id="yallaArabi.YallaArabiTV" package="yallaArabi" required_version="5.0"/>
  <content src="${receiverUrl}"/>
  <name>يلا عربي للتلفاز</name>
  <tizen:privilege name="http://tizen.org/privilege/internet"/>
  <tizen:setting screen-orientation="landscape" context-menu="enable" background-support="disable" encryption="disable" install-location="auto" hwkey-event="enable"/>
</widget>`;
}

export function downloadTextFile(filename: string, content: string, mime = 'text/plain;charset=utf-8'): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
