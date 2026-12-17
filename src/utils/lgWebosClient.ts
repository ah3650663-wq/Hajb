import { DiscoveredTv, LgConnectionStatus, TvDevice } from '../types';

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
        appId: 'com.hajb.emergencyremote',
        vendorId: 'com.hajb',
        localizedAppNames: {
          '': 'Hajb Remote',
          ar: 'حجب - زر الطوارئ',
        },
        localizedVendorNames: {
          '': 'Hajb',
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

export const PREVIEW_NEARBY_TVS: DiscoveredTv[] = [
  {
    id: 'disc-lg-living',
    name: 'تلفزيون الصالة — LG OLED C3',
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
    name: 'شاشة المجلس — Sony Bravia (حجب Overlay)',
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
    name: 'شاشة الغرفة — Chromecast TV',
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
  bridgeUrl = 'http://localhost:3456'
): Promise<{ tvs: DiscoveredTv[]; usedLanScan: boolean }> {
  try {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 1800);
    const res = await fetch(`${bridgeUrl.replace(/\/$/, '')}/discover`, {
      method: 'GET',
      signal: controller.signal,
    });
    window.clearTimeout(timeout);
    if (res.ok) {
      const data = (await res.json()) as { devices?: DiscoveredTv[] };
      if (Array.isArray(data.devices) && data.devices.length > 0) {
        return { tvs: data.devices, usedLanScan: true };
      }
    }
  } catch {
    // Local Wi-Fi bridge not active in cloud browser preview; return preview nearby TVs
  }

  return { tvs: PREVIEW_NEARBY_TVS, usedLanScan: false };
}

export async function triggerBrowserCastPicker(): Promise<LgCommandResult> {
  const PresReq = (
    window as unknown as {
      PresentationRequest?: new (urls: string[]) => { start: () => Promise<unknown> };
    }
  ).PresentationRequest;

  if (!PresReq) {
    return {
      ok: false,
      message:
        'متصفحك الحالي لا يدعم نافذة Cast المدمجة؛ استخدم الاكتشاف التلقائي عبر جسر الشبكة المحلية أو متصفح Chrome على أندرويد.',
    };
  }

  try {
    const request = new PresReq([window.location.href]);
    await request.start();
    return { ok: true, message: 'تم فتح نافذة اختيار شاشات Cast القريبة.' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('cancel') || msg.includes('Abort')) {
      return { ok: false, message: 'تم إلغاء اختيار شاشة Cast.' };
    }
    return {
      ok: false,
      message:
        'لم يتم العثور على مستقبل Cast متاح من المتصفح مباشرة. جرّب البحث عبر جسر الواي فاي المحلي.',
    };
  }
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
      this.onStatusChange('simulator', `متصل بالمعاينة التفاعلية: ${device.name}`);
      return;
    }

    if (device.mode === 'local_bridge') {
      this.testBridge(device);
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
          const msg = JSON.parse(event.data);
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
          'تعذر الاتصال المباشر من المتصفح — شغّل جسر الواي فاي المحلي للاكتشاف والاتصال التلقائي.'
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
        'حظر المتصفح اتصال ws:// غير المشفر — فعّل جسر الشبكة المحلية للاتصال التلقائي عبر Wi-Fi.'
      );
    }
  }

  private async testBridge(device: TvDevice) {
    this.onStatusChange('connecting', `جاري التحقق من جسر الواي فاي (${device.bridgeUrl})...`);
    try {
      const res = await fetch(`${device.bridgeUrl.replace(/\/$/, '')}/health`, {
        method: 'GET',
      });
      if (!res.ok) throw new Error('Bridge HTTP error');
      this.onStatusChange('connected', `متصل عبر جسر الواي فاي بشاشة ${device.name}`);
    } catch {
      this.onStatusChange(
        'error',
        `جسر الواي فاي غير مشغّل على ${device.bridgeUrl}. يمكنك التجربة بوضع المحاكاة أو تشغيل ملف الجسر.`
      );
    }
  }

  async sendScreenState(device: TvDevice, hideScreen: boolean): Promise<LgCommandResult> {
    const uri = hideScreen
      ? 'ssap://com.webos.service.tvpower/power/turnOffScreen'
      : 'ssap://com.webos.service.tvpower/power/turnOnScreen';

    if (device.mode === 'simulator') {
      return {
        ok: true,
        message: hideScreen ? 'تم حجب الشاشة فوراً' : 'تم إظهار الشاشة',
      };
    }

    if (device.mode === 'local_bridge') {
      try {
        const res = await fetch(`${device.bridgeUrl.replace(/\/$/, '')}/lg/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ip: device.ip,
            port: device.port,
            clientKey: device.clientKey,
            uri,
            payload: { standbyMode: 'active' },
          }),
        });
        if (!res.ok) throw new Error('Failed');
        return { ok: true, message: hideScreen ? 'تم إعتام الشاشة عبر الواي فاي' : 'تم إظهار الشاشة عبر الواي فاي' };
      } catch {
        return { ok: false, message: 'تعذر الوصول إلى جسر الواي فاي المحلي' };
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

    return { ok: false, message: 'لا يوجد اتصال نشط مع الشاشة' };
  }

  async sendMuteState(device: TvDevice, muted: boolean): Promise<LgCommandResult> {
    const uri = 'ssap://audio/setMuted';

    if (device.mode === 'simulator') {
      return { ok: true, message: muted ? 'تم كتم الصوت' : 'تمت إعادة الصوت' };
    }

    if (device.mode === 'local_bridge') {
      try {
        const res = await fetch(`${device.bridgeUrl.replace(/\/$/, '')}/lg/command`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ip: device.ip,
            port: device.port,
            clientKey: device.clientKey,
            uri,
            payload: { muted },
          }),
        });
        if (!res.ok) throw new Error('Failed');
        return { ok: true, message: muted ? 'تم كتم الصوت' : 'تمت إعادة الصوت' };
      } catch {
        return { ok: false, message: 'تعذر إرسال أمر الصوت' };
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
  return `// hajb-lg-bridge.mjs — جسر الواي فاي والاكتشاف التلقائي للشاشات القريبة (SSDP + LG webOS)
// التشغيل: npm install ws && node hajb-lg-bridge.mjs
import http from 'node:http';
import dgram from 'node:dgram';
import WebSocket from 'ws';

const PORT = 3456;
const tvSockets = new Map();

function scanNearbySsdp(timeoutMs = 1800) {
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    const found = new Map();
    const searchMsg = Buffer.from(
      'M-SEARCH * HTTP/1.1\\r\\n' +
      'HOST: 239.255.255.250:1900\\r\\n' +
      'MAN: "ssdp:discover"\\r\\n' +
      'MX: 2\\r\\n' +
      'ST: urn:lge-com:service:webos-second-screen:1\\r\\n\\r\\n'
    );

    socket.on('message', (msg, rinfo) => {
      const text = msg.toString();
      if (!found.has(rinfo.address)) {
        const serverLine = /SERVER:\\s*(.+)/i.exec(text)?.[1]?.trim() || 'Smart TV';
        const isLg = /webos|lge/i.test(text);
        found.set(rinfo.address, {
          id: \`lan-\${rinfo.address}\`,
          name: isLg ? \`شاشة LG (\${rinfo.address})\` : \`شاشة ذكية (\${rinfo.address})\`,
          room: 'الشبكة المحلية',
          model: serverLine.slice(0, 40),
          platform: isLg ? 'lg_webos' : 'cast',
          ip: rinfo.address,
          port: isLg ? 3000 : 8009,
          signalStrength: 'قوي جداً',
          supportsZeroCut: isLg,
          supportsOverlayImage: !isLg,
          supportsLiveSubtitles: !isLg,
          source: 'lan_ssdp'
        });
      }
    });

    socket.bind(() => {
      socket.setBroadcast(true);
      socket.send(searchMsg, 0, searchMsg.length, 1900, '239.255.255.250');
    });

    setTimeout(() => {
      try { socket.close(); } catch {}
      resolve(Array.from(found.values()));
    }, timeoutMs);
  });
}

function getOrConnectTv(ip, port = 3000, clientKey = '') {
  return new Promise((resolve, reject) => {
    const key = \`\${ip}:\${port}\`;
    const existing = tvSockets.get(key);
    if (existing && existing.readyState === WebSocket.OPEN) {
      return resolve(existing);
    }

    const ws = new WebSocket(\`ws://\${ip}:\${port}\`);
    ws.on('open', () => {
      ws.send(JSON.stringify({
        type: 'register',
        id: 'register_0',
        payload: {
          pairingType: 'PROMPT',
          'client-key': clientKey || undefined,
          manifest: {
            manifestVersion: 1,
            signed: {
              appId: 'com.hajb.emergencyremote',
              permissions: ['CONTROL_POWER', 'CONTROL_DISPLAY', 'CONTROL_AUDIO']
            }
          }
        }
      }));
    });

    ws.on('message', (data) => {
      const msg = JSON.parse(data.toString());
      if (msg.type === 'registered') {
        tvSockets.set(key, ws);
        resolve(ws);
      }
    });

    ws.on('error', (err) => reject(err));
  });
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, service: 'hajb-lg-bridge' }));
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
        const { ip, port, clientKey, uri, payload } = JSON.parse(body);
        const ws = await getOrConnectTv(ip, port, clientKey);
        ws.send(JSON.stringify({ type: 'request', id: \`req_\${Date.now()}\`, uri, payload }));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: String(err) }));
      }
    });
    return;
  }

  res.writeHead(404);
  res.end();
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(\`Hajb Wi-Fi Bridge & SSDP Discovery listening on http://localhost:\${PORT}\`);
});
`;
}
