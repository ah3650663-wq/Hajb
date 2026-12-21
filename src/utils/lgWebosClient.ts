import { DiscoveredTv, LgConnectionStatus, TvDevice } from '../types';
import {
  hasActiveCastSession,
  requestRealCastSession,
  sendCastMuteCommand,
  sendCastShieldCommand,
} from './castClient';
import { apiFetch } from './apiClient';

export const LG_REGISTER_PAYLOAD = (clientKey?: string) => ({
  type: 'register',
  id: 'register_0',
  payload: {
    forcePairing: false,
    pairingType: 'PROMPT',
    'client-key': clientKey || undefined,
    manifest: {
      manifestVersion: 1,
      appVersion: '1.0.0',
      signed: {
        created: '20261216',
        appId: 'com.yallaarabi.tv',
        vendorId: 'com.yallaarabi',
        localizedAppNames: {
          '': 'Yalla Arabi',
          ar: 'يلا عربي',
        },
        localizedVendorNames: {
          '': 'Yalla Arabi',
        },
        permissions: [
          'LAUNCH',
          'CONTROL_AUDIO',
          'CONTROL_POWER',
          'CONTROL_DISPLAY',
          'READ_POWER_STATE',
        ],
        serial: '2f930e2d2cfe083771f68e4fe7bb07f9',
      },
    },
  },
});

export interface LgCommandResult {
  ok: boolean;
  message: string;
}

export interface DiscoveryResult {
  tvs: DiscoveredTv[];
  bridgeReachable: boolean;
  serverIsPrivateLan: boolean;
  lanInterfaces: string[];
}

export const PREVIEW_NEARBY_TVS: DiscoveredTv[] = [
  {
    id: 'disc-lg-living',
    name: 'تلفزيون الصالة — LG OLED C3 (تجريبي)',
    room: 'الصالة الرئيسية',
    model: 'LG webOS 23',
    platform: 'lg_webos',
    ip: '192.168.1.45',
    port: 3000,
    signalStrength: 'قوي جداً',
    supportsZeroCut: true,
    supportsOverlayImage: false,
    supportsLiveSubtitles: false,
    source: 'preview_nearby',
  },
  {
    id: 'disc-android-majlis',
    name: 'شاشة المجلس — Sony Bravia (تجريبي)',
    room: 'المجلس',
    model: 'Google TV / Android TV 12',
    platform: 'android_overlay',
    ip: '192.168.1.62',
    port: 8765,
    signalStrength: 'ممتاز',
    supportsZeroCut: true,
    supportsOverlayImage: true,
    supportsLiveSubtitles: true,
    source: 'preview_nearby',
  },
  {
    id: 'disc-cast-bedroom',
    name: 'شاشة الغرفة — Chromecast TV (تجريبي)',
    room: 'غرفة الألعاب',
    model: 'Google Cast Receiver',
    platform: 'cast',
    ip: '192.168.1.78',
    port: 8009,
    signalStrength: 'جيد',
    supportsZeroCut: false,
    supportsOverlayImage: true,
    supportsLiveSubtitles: false,
    source: 'preview_nearby',
  },
];

export async function discoverNearbyTvs(
  bridgeUrl = 'http://localhost:3456',
  includeBridge = false
): Promise<DiscoveryResult> {
  const foundMap = new Map<string, DiscoveredTv>();
  let bridgeReachable = false;
  let serverIsPrivateLan = false;
  let lanInterfaces: string[] = [];

  const scanBridge = async () => {
    if (!includeBridge) return;
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 2200);
      const res = await fetch(`${bridgeUrl.replace(/\/$/, '')}/discover`, {
        method: 'GET',
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (res.ok) {
        bridgeReachable = true;
        const data = (await res.json()) as { devices?: DiscoveredTv[] };
        if (Array.isArray(data.devices)) {
          for (const tv of data.devices) {
            foundMap.set(`${tv.ip}:${tv.platform}`, { ...tv, source: 'lan_ssdp' });
          }
        }
      }
    } catch {
      // Local Wi-Fi bridge not active
    }
  };

  const scanServerLan = async () => {
    try {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 3200);
      const res = await apiFetch('/api/tv/discover', {
        method: 'GET',
        signal: controller.signal,
      });
      window.clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as {
          isPrivateNetwork?: boolean;
          localInterfaces?: string[];
          devices?: DiscoveredTv[];
        };
        serverIsPrivateLan = Boolean(data.isPrivateNetwork);
        lanInterfaces = Array.isArray(data.localInterfaces) ? data.localInterfaces : [];
        if (Array.isArray(data.devices)) {
          for (const tv of data.devices) {
            const key = `${tv.ip}:${tv.platform}`;
            if (!foundMap.has(key)) {
              foundMap.set(key, { ...tv, source: 'server_lan' });
            }
          }
        }
      }
    } catch {
      // Server LAN scan failed or offline
    }
  };

  await Promise.all([scanBridge(), scanServerLan()]);

  return {
    tvs: Array.from(foundMap.values()),
    bridgeReachable,
    serverIsPrivateLan,
    lanInterfaces,
  };
}

export async function triggerBrowserCastPicker() {
  return requestRealCastSession();
}

export class LgWebOsConnection {
  private ws: WebSocket | null = null;
  private reqCounter = 1;
  private onStatusChange: (status: LgConnectionStatus, detail?: string) => void;
  private onClientKey: (key: string) => void;

  constructor(
    onStatusChange: (status: LgConnectionStatus, detail?: string) => void,
    onClientKey: (key: string) => void
  ) {
    this.onStatusChange = onStatusChange;
    this.onClientKey = onClientKey;
  }

  disconnect() {
    if (this.ws) {
      try {
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
  }

  connect(device: TvDevice) {
    this.disconnect();

    if (device.mode === 'simulator') {
      this.onStatusChange('simulator', `وضع المعاينة التفاعلية جاهز: ${device.name}`);
      return;
    }

    if (device.mode === 'cast_sdk') {
      if (hasActiveCastSession()) {
        this.onStatusChange('connected', `مرتبط عبر Google Cast مع ${device.name}`);
      } else {
        this.onStatusChange(
          'disconnected',
          `جلسة Google Cast غير نشطة لـ ${device.name} — افتح «الشاشات القريبة» واضغط «ربط عبر Cast» لإعادة التنشيط.`
        );
      }
      return;
    }

    if (device.mode === 'server_lan') {
      this.testServerLan(device);
      return;
    }

    if (device.mode === 'local_bridge') {
      this.testBridge(device);
      return;
    }

    if (window.location.protocol === 'https:' && !device.useTls) {
      this.onStatusChange(
        'error',
        'المتصفح على HTTPS يمنع الاتصال غير المشفر ws:// مباشرة؛ فعّل TLS (منفذ 3001) أو استخدم جسر الواي فاي المحلي.'
      );
      return;
    }

    const protocol = device.useTls ? 'wss' : 'ws';
    const url = `${protocol}://${device.ip}:${device.port}`;
    this.onStatusChange('connecting', `جاري الاتصال بـ ${device.name} (${url})...`);

    try {
      const socket = new WebSocket(url);
      this.ws = socket;

      socket.onopen = () => {
        this.onStatusChange('awaiting_pairing', 'بانتظار موافقة الشاشة (Prompt) على التلفزيون...');
        socket.send(JSON.stringify(LG_REGISTER_PAYLOAD(device.clientKey)));
      };

      socket.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data) as {
            type?: string;
            error?: string;
            payload?: { 'client-key'?: string };
          };
          if (msg.type === 'registered') {
            const key = msg.payload?.['client-key'];
            if (key) {
              this.onClientKey(key);
            }
            this.onStatusChange('connected', `مقترن ومتصل بشاشة ${device.name}`);
          } else if (msg.type === 'error') {
            this.onStatusChange('error', msg.error || 'تعذر إتمام الاقتران مع شاشة LG');
          }
        } catch {
          // Ignore non-JSON frames
        }
      };

      socket.onerror = () => {
        this.onStatusChange(
          'error',
          'تعذر الاتصال المباشر بالشاشة — تأكد من تفعيل LG Connect Apps في التلفزيون أو شغّل جسر الواي فاي المحلي.'
        );
      };

      socket.onclose = () => {
        if (this.ws === socket) {
          this.ws = null;
        }
      };
    } catch {
      this.onStatusChange(
        'error',
        'حظر المتصفح الاتصال المباشر بالشاشة — استخدم جسر الواي فاي المحلي (localhost:3456).'
      );
    }
  }

  private async testServerLan(device: TvDevice) {
    this.onStatusChange('connecting', `جاري اختبار الربط عبر الشبكة المحلية مع ${device.name}...`);
    try {
      const res = await apiFetch('/api/tv/command', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ip: device.ip,
          port: device.port,
          useTls: device.useTls,
          clientKey: device.clientKey,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        clientKey?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        throw new Error(data.error || 'تعذر الوصول للشاشة');
      }
      if (data.clientKey && data.clientKey !== device.clientKey) {
        this.onClientKey(data.clientKey);
      }
      this.onStatusChange('connected', `مقترن عبر الشبكة المحلية مع ${device.name}`);
    } catch (err) {
      this.onStatusChange(
        'error',
        err instanceof Error
          ? err.message
          : 'تعذر الوصول للشاشة عبر الشبكة المحلية.'
      );
    }
  }

  private async testBridge(device: TvDevice) {
    this.onStatusChange('connecting', `جاري التحقق من جسر الواي فاي (${device.bridgeUrl})...`);
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 2200);
      const res = await fetch(`${device.bridgeUrl.replace(/\/$/, '')}/health`, {
        method: 'GET',
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      if (!res.ok) throw new Error('Bridge HTTP error');
      this.onStatusChange('connected', `جسر الواي فاي جاهز ومتصل بشاشة ${device.name}`);
    } catch {
      this.onStatusChange(
        'error',
        `جسر الواي فاي غير مشغّل على ${device.bridgeUrl}. نزّل ملف yalla-arabi-lg-bridge.mjs وشغّله على جهاز في نفس الواي فاي، أو افتح /?mode=tv من متصفح شاشة LG.`
      );
    }
  }

  async sendScreenState(
    device: TvDevice,
    hideScreen: boolean,
    coverImageUrl?: string
  ): Promise<LgCommandResult> {
    if (device.mode === 'simulator') {
      return {
        ok: true,
        message: hideScreen ? 'تم حجب الشاشة فوراً (معاينة)' : 'تم إظهار الشاشة (معاينة)',
      };
    }

    if (device.mode === 'cast_sdk') {
      return sendCastShieldCommand(hideScreen, coverImageUrl);
    }

    const uri = hideScreen
      ? 'ssap://com.webos.service.tvpower/power/turnOffScreen'
      : 'ssap://com.webos.service.tvpower/power/turnOnScreen';

    if (device.mode === 'server_lan') {
      try {
        const res = await apiFetch('/api/tv/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ip: device.ip,
            port: device.port,
            useTls: device.useTls,
            clientKey: device.clientKey,
            uri,
            payload: { standbyMode: 'active' },
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          clientKey?: string;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          return { ok: false, message: data.error || 'فشل إرسال أمر الحجب للشاشة.' };
        }
        if (data.clientKey && data.clientKey !== device.clientKey) {
          this.onClientKey(data.clientKey);
        }
        return {
          ok: true,
          message: hideScreen ? 'تم إعتام الشاشة عبر الواي فاي' : 'تم إظهار الشاشة عبر الواي فاي',
        };
      } catch {
        return { ok: false, message: 'تعذر الوصول إلى خادم الشبكة المحلية.' };
      }
    }

    if (device.mode === 'local_bridge') {
      try {
        const res = await fetch(`${device.bridgeUrl.replace(/\/$/, '')}/lg/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ip: device.ip,
            port: device.port,
            useTls: device.useTls,
            clientKey: device.clientKey,
            uri,
            payload: { standbyMode: 'active' },
          }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          ok?: boolean;
          clientKey?: string;
          error?: string;
        };
        if (!res.ok || !data.ok) {
          return {
            ok: false,
            message: data.error || 'رفضت الشاشة الأمر أو لم يتم قبول الاقتران على التلفزيون.',
          };
        }
        if (data.clientKey && data.clientKey !== device.clientKey) {
          this.onClientKey(data.clientKey);
        }
        return {
          ok: true,
          message: hideScreen ? 'تم إعتام الشاشة عبر الواي فاي' : 'تم إظهار الشاشة عبر الواي فاي',
        };
      } catch {
        return { ok: false, message: 'تعذر الوصول إلى جسر الواي فاي المحلي (localhost:3456).' };
      }
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'request',
          id: `cmd_${this.reqCounter++}`,
          uri,
          payload: { standbyMode: 'active' },
        })
      );
      return {
        ok: true,
        message: hideScreen ? 'تم إرسال turnOffScreen لشاشة LG' : 'تم إرسال turnOnScreen لشاشة LG',
      };
    }

    return { ok: false, message: 'لا يوجد اتصال نشط مع الشاشة. افتح تبويب الشاشات القريبة وحدّث الربط.' };
  }

  async sendMuteState(device: TvDevice, muted: boolean): Promise<LgCommandResult> {
    if (device.mode === 'simulator') {
      return { ok: true, message: muted ? 'تم كتم الصوت' : 'تمت إعادة الصوت' };
    }

    if (device.mode === 'cast_sdk') {
      return sendCastMuteCommand(muted);
    }

    const uri = 'ssap://audio/setMuted';

    if (device.mode === 'server_lan') {
      try {
        const res = await apiFetch('/api/tv/command', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ip: device.ip,
            port: device.port,
            useTls: device.useTls,
            clientKey: device.clientKey,
            uri,
            payload: { muted },
          }),
        });
        if (!res.ok) throw new Error('Failed');
        return { ok: true, message: muted ? 'تم كتم الصوت' : 'تمت إعادة الصوت' };
      } catch {
        return { ok: false, message: 'تعذر إرسال أمر الصوت عبر الشبكة المحلية' };
      }
    }

    if (device.mode === 'local_bridge') {
      try {
        const res = await fetch(`${device.bridgeUrl.replace(/\/$/, '')}/lg/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ip: device.ip,
            port: device.port,
            useTls: device.useTls,
            clientKey: device.clientKey,
            uri,
            payload: { muted },
          }),
        });
        if (!res.ok) throw new Error('Failed');
        return { ok: true, message: muted ? 'تم كتم الصوت' : 'تمت إعادة الصوت' };
      } catch {
        return { ok: false, message: 'تعذر إرسال أمر الصوت لجسر الواي فاي' };
      }
    }

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(
        JSON.stringify({
          type: 'request',
          id: `cmd_${this.reqCounter++}`,
          uri,
          payload: { muted },
        })
      );
      return { ok: true, message: muted ? 'تم كتم الصوت عبر Wi-Fi' : 'تمت إعادة الصوت عبر Wi-Fi' };
    }

    return { ok: false, message: 'الشاشة غير متصلة' };
  }
}

export function generateLocalBridgeScript(): string {
  return `// yalla-arabi-lg-bridge.mjs — جسر الواي فاي والاكتشاف التلقائي لشاشات LG webOS (SSDP + ws://3000 / wss://3001)
// المتطلبات على نفس شبكة الواي فاي مع شاشة LG:
//   1) npm install ws
//   2) node yalla-arabi-lg-bridge.mjs
// ملاحظة لشاشات LG webOS 22/23/24:
//   فعّل "LG Connect Apps" من: الإعدادات > عام > الأجهزة > الأجهزة الخارجية > إعدادات الاتصال بالتلفاز
import http from 'node:http';
import dgram from 'node:dgram';

let WebSocket;
try {
  ({ default: WebSocket } = await import('ws'));
} catch {
  console.error('❌ حزمة ws غير مثبتة. نفّذ الأمر التالي أولاً في نفس المجلد:');
  console.error('   npm install ws');
  process.exit(1);
}

const PORT = 3456;
const tvSockets = new Map();

function parseTag(xml, tag) {
  const m = new RegExp(\`<\${tag}[^>]*>([^<]+)</\${tag}>\`, 'i').exec(xml);
  return m?.[1]?.trim() || '';
}

async function inspectDevice(ip, rawHeaders) {
  const location = /^LOCATION:\\s*(.+)$/im.exec(rawHeaders)?.[1]?.trim() || '';
  const serverLine = /^SERVER:\\s*(.+)$/im.exec(rawHeaders)?.[1]?.trim() || '';
  const stLine = /^ST:\\s*(.+)$/im.exec(rawHeaders)?.[1]?.trim() || '';

  let friendlyName = '';
  let manufacturer = '';
  let modelName = '';

  if (location && /^https?:\\/\\//i.test(location)) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 900);
      const res = await fetch(location, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const xml = await res.text();
        friendlyName = parseTag(xml, 'friendlyName');
        manufacturer = parseTag(xml, 'manufacturer');
        modelName = parseTag(xml, 'modelName');
      }
    } catch {}
  }

  const fingerprint = \`\${friendlyName} \${manufacturer} \${modelName} \${serverLine} \${stLine}\`;
  const isLg = /\\b(lge|lg\\s|webos)\\b/i.test(fingerprint);
  const isCast = /\\b(eureka|chromecast|google|android|bravia|sony|tcl|shield)\\b/i.test(fingerprint);
  const isTv = isLg || isCast || /\\b(tv|samsung|tizen|hisense|philips|media|renderer|dial)\\b/i.test(fingerprint);

  if (!isTv) return null;

  const platform = isLg ? 'lg_webos' : isCast ? 'cast' : 'android_overlay';
  return {
    id: \`lan-\${platform}-\${ip}\`,
    name: friendlyName || (isLg ? \`شاشة LG (\${ip})\` : \`شاشة ذكية (\${ip})\`),
    room: 'الشبكة المحلية',
    model: modelName || manufacturer || serverLine.slice(0, 40) || 'Smart TV',
    platform,
    ip,
    port: isLg ? 3000 : 8009,
    useTls: false,
    signalStrength: 'قوي جداً',
    supportsZeroCut: isLg,
    supportsOverlayImage: !isLg,
    supportsLiveSubtitles: !isLg,
    source: 'lan_ssdp'
  };
}

function scanNearbySsdp(timeoutMs = 2500) {
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    const foundRaw = new Map();
    const targets = [
      'urn:lge-com:service:webos-second-screen:1',
      'urn:dial-multiscreen-org:service:dial:1',
      'ssdp:all'
    ];

    socket.on('message', (msg, rinfo) => {
      const prev = foundRaw.get(rinfo.address) || '';
      foundRaw.set(rinfo.address, \`\${prev}\\n\${msg.toString()}\`);
    });

    socket.bind(() => {
      socket.setBroadcast(true);
      for (const st of targets) {
        const searchMsg = Buffer.from(
          'M-SEARCH * HTTP/1.1\\r\\n' +
          'HOST: 239.255.255.250:1900\\r\\n' +
          'MAN: "ssdp:discover"\\r\\n' +
          'MX: 2\\r\\n' +
          \`ST: \${st}\\r\\n\\r\\n\`
        );
        socket.send(searchMsg, 0, searchMsg.length, 1900, '239.255.255.250');
      }
    });

    setTimeout(async () => {
      try { socket.close(); } catch {}
      const list = await Promise.all(
        Array.from(foundRaw.entries()).map(([ip, raw]) => inspectDevice(ip, raw))
      );
      resolve(list.filter(Boolean));
    }, timeoutMs);
  });
}

function openTvSocket(ip, port = 3000, useTls = false, clientKey = '') {
  const key = \`\${useTls ? 'wss' : 'ws'}://\${ip}:\${port}\`;
  const existing = tvSockets.get(key);
  if (existing && existing.ws.readyState === WebSocket.OPEN) {
    return Promise.resolve(existing);
  }

  return new Promise((resolve, reject) => {
    const ws = new WebSocket(key, { rejectUnauthorized: false });
    let done = false;
    const timer = setTimeout(() => {
      if (!done) {
        done = true;
        try { ws.close(); } catch {}
        reject(new Error('انتهت مهلة موافقة شاشة LG — اضغط "نعم/Accept" على التلفاز وتأكد من تفعيل LG Connect Apps.'));
      }
    }, 10000);

    ws.on('open', () => {
      console.log('✓ تم الاتصال المبدئي مع:', key, '— راقب رسالة الاقتران على شاشة LG');
      ws.send(JSON.stringify({
        type: 'register',
        id: 'register_0',
        payload: {
          forcePairing: false,
          pairingType: 'PROMPT',
          'client-key': clientKey || undefined,
          manifest: {
            manifestVersion: 1,
            appVersion: '1.0.0',
            signed: {
              created: '20261216',
              appId: 'com.yallaarabi.tv',
              vendorId: 'com.yallaarabi',
              localizedAppNames: { '': 'Yalla Arabi', ar: 'يلا عربي' },
              localizedVendorNames: { '': 'Yalla Arabi' },
              permissions: [
                'LAUNCH',
                'CONTROL_AUDIO',
                'CONTROL_POWER',
                'CONTROL_DISPLAY',
                'READ_POWER_STATE'
              ],
              serial: '2f930e2d2cfe083771f68e4fe7bb07f9'
            }
          }
        }
      }));
    });

    ws.on('message', (data) => {
      try {
        const msg = JSON.parse(data.toString());
        if (msg.type === 'registered' && !done) {
          done = true;
          clearTimeout(timer);
          const issuedKey = msg.payload?.['client-key'] || clientKey;
          const entry = { ws, clientKey: issuedKey };
          tvSockets.set(key, entry);
          console.log('✓ تم الاقتران بنجاح مع شاشة LG:', ip);
          resolve(entry);
        } else if (msg.type === 'error' && !done) {
          done = true;
          clearTimeout(timer);
          try { ws.close(); } catch {}
          reject(new Error(msg.error || 'رفضت شاشة LG طلب الاقتران'));
        }
      } catch {}
    });

    ws.on('close', () => tvSockets.delete(key));
    ws.on('error', (err) => {
      if (!done) {
        done = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

async function getOrConnectTv(ip, port = 3000, useTls = false, clientKey = '') {
  try {
    return await openTvSocket(ip, port, useTls, clientKey);
  } catch (err) {
    if (!useTls && port === 3000) {
      console.log('↪ تعذر منفذ 3000 غير المشفر، جاري تجربة wss://3001 لشاشات LG webOS الحديثة...');
      return await openTvSocket(ip, 3001, true, clientKey);
    }
    throw err;
  }
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  if (req.url === '/health' || req.url === '/status') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(
      JSON.stringify({
        ok: true,
        service: 'yalla-arabi-lg-bridge',
        activeConnections: Array.from(tvSockets.keys()),
      })
    );
  }

  if (req.url === '/discover') {
    const devices = await scanNearbySsdp();
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, devices }));
  }

  if (req.url === '/lg/command' && req.method === 'POST') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', async () => {
      try {
        const { ip, port, useTls, clientKey, uri, payload } = JSON.parse(body);
        if (!ip) throw new Error('يرجى تحديد عنوان IP الخاص بشاشة LG.');
        const conn = await getOrConnectTv(ip, port, Boolean(useTls), clientKey);
        if (uri) {
          conn.ws.send(JSON.stringify({ type: 'request', id: \`req_\${Date.now()}\`, uri, payload }));
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, clientKey: conn.clientKey }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            ok: false,
            error: err instanceof Error ? err.message : String(err),
          })
        );
      }
    });
    return;
  }

  res.writeHead(404);
  res.end();
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(\`✓ Yalla Arabi LG Bridge & SSDP Discovery listening on http://localhost:\${PORT}\`);
  console.log('  - تأكد أن هذا الجهاز وشاشة LG على نفس شبكة الواي فاي.');
  console.log('  - فعّل "LG Connect Apps" من إعدادات شاشة LG.');
});
`;
}
