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
  const safePin = (cfg.pairingPin || '').replace(/\D/g, '').slice(0, 8);
  const safeStream = cfg.localStreamUrl || 'http://127.0.0.1:4100/stream';
  const safePsnId = (cfg.psnAccountId || '').trim();
  return `// yalla-arabi-ps-bridge.mjs — جسر Remote Play لبلايستيشن (PS5 / PS4) عبر المحرك الحر chiaki-ng
// التشغيل على كمبيوتر في نفس شبكة الواي فاي مع السوني:
//   1) ثبّت chiaki-ng: https://github.com/streetpea/chiaki-ng/releases
//   2) على السوني: الإعدادات > النظام > اللعب عن بُعد (Remote Play) > تمكين > ربط جهاز (ستحصل على PIN من 8 أرقام)
//   3) نفّذ: node yalla-arabi-ps-bridge.mjs
import dgram from 'node:dgram';
import http from 'node:http';
import { execFileSync, spawn } from 'node:child_process';

const CONSOLE_IP = ${JSON.stringify(safeIp)};
const PAIRING_PIN = ${JSON.stringify(safePin)};
const STREAM_URL = ${JSON.stringify(safeStream)};
const PSN_ID = ${JSON.stringify(safePsnId)};
const HEALTH_PORT = 4100;

function findChiakiBinary() {
  const candidates = process.platform === 'win32'
    ? ['chiaki-ng.exe', 'chiaki.exe', 'chiaki-ng', 'chiaki']
    : ['chiaki-ng', 'chiaki'];
  for (const bin of candidates) {
    try {
      const cmd = process.platform === 'win32' ? 'where' : 'which';
      const out = execFileSync(cmd, [bin], { stdio: ['ignore', 'pipe', 'ignore'] })
        .toString()
        .trim()
        .split(/\\r?\\n/)[0];
      if (out) return out;
    } catch {}
  }
  return null;
}

function startHealthServer(discoveredInfo, chiakiBin) {
  const server = http.createServer((req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.url === '/health' || req.url === '/status') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({
        ok: true,
        service: 'yalla-arabi-ps-bridge',
        consoleIp: CONSOLE_IP,
        discovered: Boolean(discoveredInfo),
        chiakiFound: Boolean(chiakiBin),
        chiakiBin: chiakiBin || null,
        streamUrl: STREAM_URL,
      }));
      return;
    }
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Yalla Arabi PlayStation Bridge is running. Open chiaki-ng and share its window inside Yalla Arabi.');
  });
  server.on('error', () => {
    console.log('   المنفذ', HEALTH_PORT, 'مشغول بالفعل — تخطي تشغيل خادم الحالة المحلي.');
  });
  server.listen(HEALTH_PORT, '127.0.0.1', () => {
    console.log(\`✓ خادم حالة الجسر يعمل على http://127.0.0.1:\${HEALTH_PORT}/health\`);
  });
}

console.log('1) جاري فحص وجود PlayStation على الشبكة المحلية (UDP 9302):', CONSOLE_IP);
const udp = dgram.createSocket('udp4');
const probe = Buffer.from('SRCH * HTTP/1.1\\r\\ndevice-discovery-protocol-version:00030010\\r\\n\\r\\n');
let discovered = null;

udp.on('message', (msg, rinfo) => {
  discovered = msg.toString().trim();
  console.log(\`✓ تم اكتشاف جهاز PlayStation على \${rinfo.address}:\${rinfo.port}\`);
  console.log(discovered.split(/\\r?\\n/).slice(0, 6).join(' | '));
});

udp.bind(() => {
  udp.setBroadcast(true);
  udp.send(probe, 9302, CONSOLE_IP);
  udp.send(probe, 9302, '255.255.255.255');

  setTimeout(() => {
    try { udp.close(); } catch {}
    if (!discovered) {
      console.log('⚠ لم يصل رد من PlayStation عبر UDP 9302.');
      console.log('  - تأكد أن السوني شغّال أو في وضع الراحة (Rest Mode) وعلى نفس شبكة الواي فاي.');
      console.log('  - تأكد من صحة IP الجهاز في إعدادات الشبكة داخل السوني.');
    }

    const chiakiBin = findChiakiBinary();
    startHealthServer(discovered, chiakiBin);

    console.log('\\n2) بيانات الربط مع chiaki-ng:');
    console.log('   Host:', CONSOLE_IP, '| Resolution:', ${JSON.stringify(cfg.resolution)}, '| FPS:', ${JSON.stringify(cfg.fps)});
    if (PSN_ID && PAIRING_PIN) {
      console.log('   أمر التسجيل لأول مرة (انسخه إذا لم تسجل الجهاز بعد):');
      console.log(\`   chiaki-ng register -h \${CONSOLE_IP} -p \${PAIRING_PIN} -a \${PSN_ID}\`);
    } else {
      console.log('   لإتمام التسجيل الأولي داخل chiaki-ng افتح التطبيق واختر جهاز السوني ثم أدخل:');
      console.log('   - PSN Account ID (Base64)');
      console.log('   - رمز الربط المكون من 8 أرقام (Remote Play -> Link Device)');
    }

    if (chiakiBin) {
      console.log('\\n3) تم العثور على:', chiakiBin, '— جاري فتح واجهة Remote Play...');
      console.log('   بعد ظهور شاشة السوني، اضغط "مشاركة شاشة PlayStation / HDMI" داخل يلا عربي واختر نافذة chiaki-ng.');
      const child = spawn(chiakiBin, [], { stdio: 'inherit', detached: true });
      child.on('error', (err) => {
        console.log('   تعذر تشغيل chiaki-ng تلقائياً:', err.message);
      });
    } else {
      console.log('\\n3) لم يتم العثور على chiaki-ng أو chiaki في النظام.');
      console.log('   ثبّته مجاناً من: https://github.com/streetpea/chiaki-ng/releases');
      console.log('   أو افتح تطبيق PS Remote Play الرسمي ثم شارك نافذته مباشرة داخل "يلا عربي".');
    }
  }, 2200);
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
