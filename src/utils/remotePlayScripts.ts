import { BuiltInRemotePlayConfig, ConsolePlatform } from '../types';

export function buildPsRemoteConfigJson(cfg: BuiltInRemotePlayConfig): string {
  return JSON.stringify(
    {
      engine: 'chiaki-ng (GPLv3 open-source, free)',
      platform: 'playstation',
      consoleIp: cfg.consoleIp || '192.168.1.50',
      psnAccountIdBase64: cfg.psnAccountId || '',
      linkPin8Digits: cfg.pairingPin || '',
      video: {
        resolution: cfg.resolution,
        fps: cfg.fps,
        codec: cfg.resolution === '1080p' ? 'h265' : 'h264',
        bitrateKbps: cfg.resolution === '1080p' ? 12000 : cfg.resolution === '720p' ? 8000 : 5000,
      },
      localStreamUrl: cfg.localStreamUrl || 'http://127.0.0.1:4100/stream',
    },
    null,
    2
  );
}

export function buildPsRemoteBridgeScript(cfg: BuiltInRemotePlayConfig): string {
  const safeIp = cfg.consoleIp || '192.168.1.50';
  const safePin = cfg.pairingPin || '00000000';
  const safeStream = cfg.localStreamUrl || 'http://127.0.0.1:4100/stream';
  return `// yalla-arabi-ps-bridge.mjs — جسر Remote Play الداخلي لبلايستيشن (PS5 / PS4) بدون تطبيق سوني
// يعتمد على المحرك الحر والمفتوح المصدر chiaki-ng (مجاني 100% — GPLv3)
// التشغيل داخل نفس شبكة الواي فاي:
//   1) ثبّت chiaki-ng (https://github.com/streetpea/chiaki-ng)
//   2) نفّذ: node yalla-arabi-ps-bridge.mjs
import dgram from 'node:dgram';
import { spawn } from 'node:child_process';

const CONSOLE_IP = ${JSON.stringify(safeIp)};
const PAIRING_PIN = ${JSON.stringify(safePin)};
const STREAM_URL = ${JSON.stringify(safeStream)};
const PSN_ID = ${JSON.stringify(cfg.psnAccountId || '')};

console.log('1) جاري البحث عن جهاز PlayStation على الشبكة المحلية:', CONSOLE_IP);
const udp = dgram.createSocket('udp4');
const probe = Buffer.from('SRCH * HTTP/1.1\\r\\ndevice-discovery-protocol-version:00030010\\r\\n\\r\\n');
udp.on('message', (msg, rinfo) => {
  console.log('تم اكتشاف PlayStation من:', rinfo.address, rinfo.port);
  console.log(msg.toString().slice(0, 260));
});
udp.bind(() => {
  udp.send(probe, 9302, CONSOLE_IP, () => {
    setTimeout(() => {
      udp.close();
      console.log('2) بيانات الربط المحفوظة لـ chiaki-ng:');
      console.log('   Host:', CONSOLE_IP, '| PIN:', PAIRING_PIN, '| Resolution:', ${JSON.stringify(cfg.resolution)}, '| FPS:', ${JSON.stringify(cfg.fps)});
      console.log('   رابط البث المحلي لتطبيق يلا عربي:', STREAM_URL);
      if (!PSN_ID) {
        console.log('   ملاحظة: أضف PSN Account ID (Base64) في ملف الإعداد لإتمام التسجيل الأولي مرة واحدة.');
      }
      console.log('3) محاولة تشغيل chiaki-ng إن كان مثبتاً على النظام...');
      const child = spawn('chiaki-ng', ['stream', CONSOLE_IP], { stdio: 'inherit' });
      child.on('error', () => {
        console.log('   لم يتم العثور على أمر chiaki-ng في PATH. ثبّته ثم أعد التشغيل لإخراج البث مباشرة داخل يلا عربي.');
      });
    }, 1800);
  });
});
`;
}

export function buildXboxRemoteConfigJson(cfg: BuiltInRemotePlayConfig): string {
  return JSON.stringify(
    {
      engine: 'Greenlight / WebRTC open-source (MIT, free)',
      platform: 'xbox',
      consoleIp: cfg.consoleIp || '192.168.1.60',
      consoleLiveId: cfg.xboxConsoleId || '',
      video: {
        resolution: cfg.resolution,
        fps: cfg.fps,
        transport: 'webrtc',
      },
      localStreamUrl: cfg.localStreamUrl || 'http://127.0.0.1:4200/stream',
    },
    null,
    2
  );
}

export function buildXboxRemoteBridgeScript(cfg: BuiltInRemotePlayConfig): string {
  const safeIp = cfg.consoleIp || '192.168.1.60';
  const safeId = cfg.xboxConsoleId || 'XBOX-CONSOLE-ID';
  const safeStream = cfg.localStreamUrl || 'http://127.0.0.1:4200/stream';
  return `// yalla-arabi-xbox-bridge.mjs — جسر Xbox Remote Play الداخلي عبر WebRTC (بدون تطبيق Xbox الخارجي)
// يعتمد على المحرك الحر والمفتوح المصدر Greenlight (MIT — مجاني 100%)
// المتطلبات: Node.js + تثبيت Greenlight (https://github.com/unknownskl/greenlight)
import net from 'node:net';
import dgram from 'node:dgram';

const CONSOLE_IP = ${JSON.stringify(safeIp)};
const CONSOLE_ID = ${JSON.stringify(safeId)};
const STREAM_URL = ${JSON.stringify(safeStream)};

console.log('1) فحص وصول جهاز Xbox على الشبكة المحلية:', CONSOLE_IP, '(', CONSOLE_ID, ')');
const sock = new net.Socket();
sock.setTimeout(2000);
sock.on('connect', () => {
  console.log('   المنفذ TCP جاهز للاتصال المحلي مع Xbox.');
  sock.destroy();
});
sock.on('error', () => {
  console.log('   يعتمد Xbox Remote Play أساساً على UDP/WebRTC (المنفذ 5050).');
});
sock.connect(2869, CONSOLE_IP);

const udp = dgram.createSocket('udp4');
const ping = Buffer.from([0xdd, 0x00, 0x00, 0x0a, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00, 0x02]);
udp.send(ping, 5050, CONSOLE_IP, () => {
  setTimeout(() => {
    udp.close();
    console.log('2) الإعدادات الجاهزة لتطبيق يلا عربي (بث WebRTC مباشر):');
    console.log('   Resolution:', ${JSON.stringify(cfg.resolution)}, '| FPS:', ${JSON.stringify(cfg.fps)});
    console.log('   Stream URL:', STREAM_URL);
    console.log('3) شغّل Greenlight في وضع النافذة أو البث المحلي ثم الصق الرابط في تبويب «التعريب الحي» داخل يلا عربي.');
  }, 1500);
});
`;
}

export function getDefaultStreamUrl(platform: ConsolePlatform): string {
  return platform === 'playstation'
    ? 'http://127.0.0.1:4100/stream'
    : 'http://127.0.0.1:4200/stream';
}
