import dgram from 'node:dgram';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import WebSocket, { WebSocketServer } from 'ws';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type ProfanityMode = 'replacement' | 'censored' | 'raw';
type DialectId = 'msa' | 'sudanese' | 'egyptian' | 'qatari' | 'saudi';
type ProfanityCategory =
  | 'sexual_explicit'
  | 'insults_profanity'
  | 'drugs_contraband'
  | 'anger_threats';
type TvPlatform = 'lg_webos' | 'android_overlay' | 'cast';

interface TranslateRequestBody {
  text?: string;
  mode?: ProfanityMode;
  dialect?: DialectId;
  customReplacements?: string[];
  customBlockedWords?: string[];
}

interface TvCommandBody {
  ip?: string;
  port?: number;
  useTls?: boolean;
  clientKey?: string;
  uri?: string;
  payload?: Record<string, unknown>;
}

interface LgDevCheckBody {
  ip?: string;
  passphrase?: string;
}

interface ServerDiscoveredTv {
  id: string;
  name: string;
  room: string;
  model: string;
  platform: TvPlatform;
  ip: string;
  port: number;
  useTls?: boolean;
  signalStrength: 'قوي جداً' | 'ممتاز' | 'جيد';
  supportsZeroCut: boolean;
  supportsOverlayImage: boolean;
  supportsLiveSubtitles: boolean;
  source: 'server_lan';
}

interface PairRoomState {
  code: string;
  tvSocket: WebSocket | null;
  phoneSocket: WebSocket | null;
  httpTvLastSeen?: number;
  httpPhoneLastSeen?: number;
  createdAt: number;
  lastActivity: number;
  subtitle: {
    speaker: string;
    rawText: string;
    filteredArabic: string;
    dialect: DialectId;
    profanityMode: ProfanityMode;
    timestamp: string;
  } | null;
  shield: {
    hidden: boolean;
    coverMode: 'black' | 'preset' | 'custom';
    coverUrl: string | null;
    audioLevel: 'normal' | 'soft' | 'muted';
  };
  config: {
    dialect: DialectId;
    profanityMode: ProfanityMode;
    gameTitle: string;
    tvStyle: {
      fontScale: 'large' | 'xlarge' | 'giant';
      position: 'bottom' | 'center' | 'top';
      bgStyle: 'transparent' | 'translucent' | 'bar' | 'chroma';
      showOriginal: boolean;
      showMeta: boolean;
    };
  };
}

const VALID_MODES = new Set<ProfanityMode>(['replacement', 'censored', 'raw']);
const VALID_DIALECTS = new Set<DialectId>(['msa', 'sudanese', 'egyptian', 'qatari', 'saudi']);
const VALID_CATEGORIES = new Set<ProfanityCategory>([
  'sexual_explicit',
  'insults_profanity',
  'drugs_contraband',
  'anger_threats',
]);

const DIALECT_INSTRUCTIONS: Record<DialectId, string> = {
  sudanese:
    'Output ONLY 100% pure Sudanese street dialect (هسي، طوالي، ساي، زول، عربية، لوري، فكك، أجدع، الشغلة، داك). Strictly NO Modern Standard Arabic (فصحى), NO Egyptian, NO Gulf, NO Levantine words. ZERO food/drink words. ZERO swearing by other than Allah.',
  msa: 'Output clear, natural Modern Standard Arabic (العربية الفصحى المبسطة) suitable for professional game subtitles. Keep it punchy and readable.',
  egyptian:
    'Output natural Egyptian street dialect (العامية المصرية: دلوقتي، يلا، عشان، ده، إيه، خلاص، يا عم). Keep it punchy for game subtitles.',
  qatari:
    'Output natural Qatari Gulf dialect (اللهجة القطرية: الحين، وايد، شفيك، هالشي، صج، يبه، خلّك). Keep it punchy for game subtitles.',
  saudi:
    'Output natural Saudi dialect (اللهجة السعودية: الحين، وش، مرة، خلاص، يا رجال، خلّك، ترى). Keep it punchy for game subtitles.',
};

const tvSockets = new Map<string, { ws: WebSocket; clientKey: string }>();
const pairRooms = new Map<string, PairRoomState>();
const socketMeta = new WeakMap<WebSocket, { code: string; role: 'tv' | 'phone' }>();

function generateRoomCode(): string {
  for (let i = 0; i < 40; i += 1) {
    const code = String(Math.floor(100000 + Math.random() * 900000));
    if (!pairRooms.has(code)) return code;
  }
  return String(Date.now()).slice(-6);
}

function sendJson(ws: WebSocket | null, payload: Record<string, unknown>) {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore transient send error
  }
}

const HTTP_PAIR_TTL_MS = 30_000;

function isTvAlive(room: PairRoomState, now = Date.now()): boolean {
  return (
    Boolean(room.tvSocket && room.tvSocket.readyState === WebSocket.OPEN) ||
    now - (room.httpTvLastSeen ?? 0) < HTTP_PAIR_TTL_MS
  );
}

function isPhoneAlive(room: PairRoomState, now = Date.now()): boolean {
  return (
    Boolean(room.phoneSocket && room.phoneSocket.readyState === WebSocket.OPEN) ||
    now - (room.httpPhoneLastSeen ?? 0) < HTTP_PAIR_TTL_MS
  );
}

function buildPairStatusPayload(room: PairRoomState) {
  const now = Date.now();
  return {
    type: 'pair:status',
    code: room.code,
    tvConnected: isTvAlive(room, now),
    phoneConnected: isPhoneAlive(room, now),
    subtitle: room.subtitle,
    shield: room.shield,
    config: room.config,
  };
}

function createPairRoom(code: string, tvSocket: WebSocket | null = null): PairRoomState {
  const room: PairRoomState = {
    code,
    tvSocket,
    phoneSocket: null,
    httpTvLastSeen: 0,
    httpPhoneLastSeen: 0,
    createdAt: Date.now(),
    lastActivity: Date.now(),
    subtitle: null,
    shield: {
      hidden: false,
      coverMode: 'black',
      coverUrl: null,
      audioLevel: 'normal',
    },
    config: {
      dialect: 'sudanese',
      profanityMode: 'replacement',
      gameTitle: 'GTA',
      tvStyle: {
        fontScale: 'xlarge',
        position: 'bottom',
        bgStyle: 'translucent',
        showOriginal: false,
        showMeta: false,
      },
    },
  };
  pairRooms.set(code, room);
  return room;
}

function broadcastPairStatus(room: PairRoomState) {
  const statusMsg = buildPairStatusPayload(room);
  sendJson(room.tvSocket, statusMsg);
  sendJson(room.phoneSocket, statusMsg);
}

function setupPairingWebSocketServer(server: http.Server) {
  const wss = new WebSocketServer({ server, path: '/ws/pair' });

  const cleanupTimer = setInterval(() => {
    const now = Date.now();
    for (const [code, room] of pairRooms.entries()) {
      const tvAlive = isTvAlive(room, now);
      const phoneAlive = isPhoneAlive(room, now);
      if (!tvAlive && !phoneAlive && now - room.lastActivity > 5 * 60 * 1000) {
        pairRooms.delete(code);
      }
    }
  }, 60_000);
  cleanupTimer.unref();

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(raw.toString()) as Record<string, unknown>;
      } catch {
        sendJson(ws, { type: 'pair:error', error: 'تنسيق الرسالة غير صالح.' });
        return;
      }

      const type = String(msg.type || '');

      if (type === 'ping') {
        sendJson(ws, { type: 'pong', ts: Date.now() });
        return;
      }

      if (type === 'tv:create') {
        const requestedCode =
          typeof msg.code === 'string' && /^\d{6}$/.test(msg.code) ? msg.code : null;
        let room: PairRoomState | undefined = requestedCode
          ? pairRooms.get(requestedCode)
          : undefined;

        if (!room) {
          const code = requestedCode ?? generateRoomCode();
          room = createPairRoom(code, ws);
        } else {
          room.tvSocket = ws;
          room.lastActivity = Date.now();
        }

        socketMeta.set(ws, { code: room.code, role: 'tv' });
        sendJson(ws, {
          type: 'tv:created',
          code: room.code,
          createdAt: room.createdAt,
        });
        broadcastPairStatus(room);
        return;
      }

      if (type === 'phone:join') {
        const code = typeof msg.code === 'string' ? msg.code.trim() : '';
        if (!/^\d{6}$/.test(code)) {
          sendJson(ws, { type: 'pair:error', error: 'رمز الربط لازم يكون 6 أرقام.' });
          return;
        }
        const room = pairRooms.get(code);
        if (!room) {
          sendJson(ws, {
            type: 'pair:error',
            error: 'لم يتم العثور على شاشة تلفاز بهذا الرمز. تأكد أن وضع التلفاز مفتوح على الشاشة.',
          });
          return;
        }

        room.phoneSocket = ws;
        room.lastActivity = Date.now();
        socketMeta.set(ws, { code, role: 'phone' });
        sendJson(ws, { type: 'phone:joined', code });
        broadcastPairStatus(room);
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta) {
        sendJson(ws, { type: 'pair:error', error: 'الجلسة غير مربوطة بعد.' });
        return;
      }

      const room = pairRooms.get(meta.code);
      if (!room) {
        sendJson(ws, { type: 'pair:error', error: 'انتهت صلاحية جلسة الربط.' });
        return;
      }
      room.lastActivity = Date.now();

      if (type === 'state:subtitle') {
        if (msg.subtitle === null) {
          room.subtitle = null;
          sendJson(room.tvSocket, { type: 'state:subtitle', subtitle: null });
          return;
        }
        if (msg.subtitle && typeof msg.subtitle === 'object') {
          const sub = msg.subtitle as Record<string, unknown>;
          const dialect =
            typeof sub.dialect === 'string' && VALID_DIALECTS.has(sub.dialect as DialectId)
              ? (sub.dialect as DialectId)
              : room.config.dialect;
          const profanityMode =
            typeof sub.profanityMode === 'string' &&
            VALID_MODES.has(sub.profanityMode as ProfanityMode)
              ? (sub.profanityMode as ProfanityMode)
              : room.config.profanityMode;

          room.subtitle = {
            speaker: typeof sub.speaker === 'string' ? sub.speaker.slice(0, 60) : 'حوار',
            rawText: typeof sub.rawText === 'string' ? sub.rawText.slice(0, 400) : '',
            filteredArabic:
              typeof sub.filteredArabic === 'string' ? sub.filteredArabic.slice(0, 500) : '',
            dialect,
            profanityMode,
            timestamp: typeof sub.timestamp === 'string' ? sub.timestamp.slice(0, 20) : '',
          };
          sendJson(room.tvSocket, { type: 'state:subtitle', subtitle: room.subtitle });
        }
        return;
      }

      if (type === 'state:shield' && msg.shield && typeof msg.shield === 'object') {
        const sh = msg.shield as Record<string, unknown>;
        room.shield = {
          hidden: Boolean(sh.hidden),
          coverMode:
            sh.coverMode === 'preset' || sh.coverMode === 'custom' ? sh.coverMode : 'black',
          coverUrl: typeof sh.coverUrl === 'string' ? sh.coverUrl : null,
          audioLevel:
            sh.audioLevel === 'soft' || sh.audioLevel === 'muted' ? sh.audioLevel : 'normal',
        };
        sendJson(room.tvSocket, { type: 'state:shield', shield: room.shield });
        return;
      }

      if (type === 'state:config' && msg.config && typeof msg.config === 'object') {
        const cfg = msg.config as Record<string, unknown>;
        const rawStyle = (cfg.tvStyle ?? {}) as Record<string, unknown>;
        const fontScale =
          rawStyle.fontScale === 'large' ||
          rawStyle.fontScale === 'xlarge' ||
          rawStyle.fontScale === 'giant'
            ? rawStyle.fontScale
            : room.config.tvStyle.fontScale;
        const position =
          rawStyle.position === 'bottom' ||
          rawStyle.position === 'center' ||
          rawStyle.position === 'top'
            ? rawStyle.position
            : room.config.tvStyle.position;
        const bgStyle =
          rawStyle.bgStyle === 'transparent' ||
          rawStyle.bgStyle === 'translucent' ||
          rawStyle.bgStyle === 'bar' ||
          rawStyle.bgStyle === 'chroma'
            ? rawStyle.bgStyle
            : room.config.tvStyle.bgStyle;

        room.config = {
          dialect:
            typeof cfg.dialect === 'string' && VALID_DIALECTS.has(cfg.dialect as DialectId)
              ? (cfg.dialect as DialectId)
              : room.config.dialect,
          profanityMode:
            typeof cfg.profanityMode === 'string' &&
            VALID_MODES.has(cfg.profanityMode as ProfanityMode)
              ? (cfg.profanityMode as ProfanityMode)
              : room.config.profanityMode,
          gameTitle: typeof cfg.gameTitle === 'string' ? cfg.gameTitle.slice(0, 60) : 'GTA',
          tvStyle: {
            fontScale,
            position,
            bgStyle,
            showOriginal:
              typeof rawStyle.showOriginal === 'boolean'
                ? rawStyle.showOriginal
                : room.config.tvStyle.showOriginal,
            showMeta:
              typeof rawStyle.showMeta === 'boolean'
                ? rawStyle.showMeta
                : room.config.tvStyle.showMeta,
          },
        };
        sendJson(room.tvSocket, { type: 'state:config', config: room.config });
        return;
      }

      if (type === 'pair:leave') {
        if (meta.role === 'phone' && room.phoneSocket === ws) {
          room.phoneSocket = null;
        } else if (meta.role === 'tv' && room.tvSocket === ws) {
          room.tvSocket = null;
        }
        broadcastPairStatus(room);
      }
    });

    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      if (!meta) return;
      const room = pairRooms.get(meta.code);
      if (!room) return;
      if (meta.role === 'tv' && room.tvSocket === ws) {
        room.tvSocket = null;
      } else if (meta.role === 'phone' && room.phoneSocket === ws) {
        room.phoneSocket = null;
      }
      room.lastActivity = Date.now();
      broadcastPairStatus(room);
    });
  });
}

function getPrivateLanInterfaces(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const list of Object.values(nets)) {
    if (!list) continue;
    for (const addr of list) {
      if (addr.family === 'IPv4' && !addr.internal) {
        if (/^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[0-1])\.)/.test(addr.address)) {
          ips.push(addr.address);
        }
      }
    }
  }
  return ips;
}

function checkTcpPort(host: string, port: number, timeoutMs = 2000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(ok);
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

function parseXmlTag(xml: string, tag: string): string {
  const m = new RegExp(`<${tag}[^>]*>([^<]+)</${tag}>`, 'i').exec(xml);
  return m?.[1]?.trim() || '';
}

async function inspectSsdpDevice(
  ip: string,
  headersText: string
): Promise<ServerDiscoveredTv | null> {
  const locationMatch = /^LOCATION:\s*(.+)$/im.exec(headersText);
  const serverMatch = /^SERVER:\s*(.+)$/im.exec(headersText);
  const stMatch = /^ST:\s*(.+)$/im.exec(headersText);

  const location = locationMatch?.[1]?.trim() || '';
  const serverHeader = serverMatch?.[1]?.trim() || '';
  const stHeader = stMatch?.[1]?.trim() || '';

  let friendlyName = '';
  let manufacturer = '';
  let modelName = '';

  if (location && /^https?:\/\//i.test(location)) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 900);
      const res = await fetch(location, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const xml = await res.text();
        friendlyName = parseXmlTag(xml, 'friendlyName');
        manufacturer = parseXmlTag(xml, 'manufacturer');
        modelName = parseXmlTag(xml, 'modelName');
      }
    } catch {
      // Ignore UPnP description fetch failures
    }
  }

  const fingerprint = `${friendlyName} ${manufacturer} ${modelName} ${serverHeader} ${stHeader}`;
  const isLg = /\b(lge|lg\s|webos)\b/i.test(fingerprint);
  const isCastOrAndroid = /\b(eureka|chromecast|google|android|bravia|sony|tcl|shield)\b/i.test(
    fingerprint
  );
  const isTvLike =
    isLg ||
    isCastOrAndroid ||
    /\b(tv|samsung|tizen|hisense|philips|media|renderer|dial)\b/i.test(fingerprint);

  if (!isTvLike) {
    return null;
  }

  const platform: TvPlatform = isLg
    ? 'lg_webos'
    : isCastOrAndroid
    ? 'cast'
    : 'android_overlay';

  return {
    id: `srv-${platform}-${ip}`,
    name: friendlyName || (isLg ? `شاشة LG (${ip})` : `شاشة ذكية (${ip})`),
    room: 'شبكة الواي فاي المحلية',
    model: modelName || manufacturer || serverHeader.slice(0, 42) || 'Smart TV',
    platform,
    ip,
    port: isLg ? 3000 : 8009,
    useTls: false,
    signalStrength: 'قوي جداً',
    supportsZeroCut: isLg,
    supportsOverlayImage: !isLg,
    supportsLiveSubtitles: !isLg,
    source: 'server_lan',
  };
}

function scanLanSsdp(timeoutMs = 2000): Promise<ServerDiscoveredTv[]> {
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    const responses = new Map<string, string>();
    const targets = [
      'urn:lge-com:service:webos-second-screen:1',
      'urn:dial-multiscreen-org:service:dial:1',
      'ssdp:all',
    ];

    socket.on('error', () => {
      try {
        socket.close();
      } catch {
        // Ignore close error
      }
      resolve([]);
    });

    socket.on('message', (msg, rinfo) => {
      const text = msg.toString();
      const prev = responses.get(rinfo.address) || '';
      responses.set(rinfo.address, `${prev}\n${text}`);
    });

    socket.bind(() => {
      try {
        socket.setBroadcast(true);
        for (const st of targets) {
          const pkt = Buffer.from(
            'M-SEARCH * HTTP/1.1\r\n' +
              'HOST: 239.255.255.250:1900\r\n' +
              'MAN: "ssdp:discover"\r\n' +
              'MX: 2\r\n' +
              `ST: ${st}\r\n\r\n`
          );
          socket.send(pkt, 0, pkt.length, 1900, '239.255.255.250');
        }
      } catch {
        // Ignore multicast send error in restricted environments
      }
    });

    setTimeout(async () => {
      try {
        socket.close();
      } catch {
        // Ignore close error
      }
      const inspections = await Promise.all(
        Array.from(responses.entries()).map(([ip, raw]) => inspectSsdpDevice(ip, raw))
      );
      resolve(inspections.filter((d): d is ServerDiscoveredTv => d !== null));
    }, timeoutMs);
  });
}

function connectLgWebOsSocket(
  ip: string,
  port: number,
  useTls: boolean,
  clientKey: string
): Promise<{ ws: WebSocket; clientKey: string }> {
  const key = `${useTls ? 'wss' : 'ws'}://${ip}:${port}`;
  const existing = tvSockets.get(key);
  if (existing && existing.ws.readyState === WebSocket.OPEN) {
    return Promise.resolve(existing);
  }

  return new Promise((resolve, reject) => {
    const protocol = useTls ? 'wss' : 'ws';
    const ws = new WebSocket(`${protocol}://${ip}:${port}`, {
      rejectUnauthorized: false,
    });

    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
        reject(new Error('انتهت مهلة الاتصال أو موافقة الشاشة على التلفزيون.'));
      }
    }, 6500);

    ws.on('open', () => {
      ws.send(
        JSON.stringify({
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
                created: '20261219',
                appId: 'com.yallaarabi.tv',
                vendorId: 'com.yallaarabi',
                localizedAppNames: {
                  '': 'Yalla Arabi',
                  ar: 'يلا عربي - تعريب وحجب',
                },
                localizedVendorNames: { '': 'Yalla Arabi' },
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
        })
      );
    });

    ws.on('message', (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          error?: string;
          payload?: { 'client-key'?: string };
        };
        if (msg.type === 'registered' && !settled) {
          settled = true;
          clearTimeout(timer);
          const issuedKey = msg.payload?.['client-key'] || clientKey;
          const entry = { ws, clientKey: issuedKey };
          tvSockets.set(key, entry);
          resolve(entry);
        } else if (msg.type === 'error' && !settled) {
          settled = true;
          clearTimeout(timer);
          try {
            ws.close();
          } catch {
            // Ignore close error
          }
          reject(new Error(msg.error || 'رفض التلفزيون طلب الاقتران.'));
        }
      } catch {
        // Ignore malformed frame
      }
    });

    ws.on('close', () => {
      tvSockets.delete(key);
    });

    ws.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(err);
      }
    });
  });
}

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function buildSystemInstruction(
  mode: ProfanityMode,
  dialect: DialectId,
  customReplacements: string[],
  customBlockedWords: string[]
): string {
  const dialectRule = DIALECT_INSTRUCTIONS[dialect] ?? DIALECT_INSTRUCTIONS.sudanese;
  const modeGuidance =
    mode === 'replacement'
      ? `MODE: "replacement" (البديل - الكلمات البديلة).
Replace ANY sexual/explicit terms, swearing, insults, drugs/alcohol/contraband references, or aggressive threats with clean, funny everyday expressions matching the target dialect.${
          customReplacements.length > 0
            ? ` Prefer incorporating these user-supplied replacements where natural: ${customReplacements.slice(0, 12).join(' | ')}.`
            : ''
        }`
      : mode === 'censored'
      ? `MODE: "censored" (المشفّر).
Mask EVERY sexual term, curse word, insult, drug/contraband reference, or threat strictly with "****".`
      : `MODE: "raw" (العادي بدون تنقيح).
Translate the sentence faithfully without replacing or censoring words. Set replacedCount to 0 and detectedCategories to [].`;

  const blockedHint =
    mode !== 'raw' && customBlockedWords.length > 0
      ? `\nAlso treat these custom words as blocked profanity/insults: ${customBlockedWords.slice(0, 20).join(', ')}.`
      : '';

  return `You are a live dialogue translator for video games (like GTA, RDR2, The Last of Us, Cyberpunk).

DIALECT RULE:
${dialectRule}

FORMAT RULE:
Keep the translation concise (1-2 punchy subtitle lines max) suitable for a living-room TV subtitle bar.
${modeGuidance}${blockedHint}`;
}

async function callGeminiWithRetry(
  ai: GoogleGenAI,
  text: string,
  systemInstruction: string
) {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: `Translate this game dialogue line:\n"${text}"`,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low' },
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              translatedArabic: {
                type: 'string',
                description: 'Concise subtitle translation in the requested Arabic dialect.',
              },
              replacedCount: {
                type: 'integer',
                description: 'Count of replaced or censored expressions (0 for raw mode).',
              },
              detectedCategories: {
                type: 'array',
                items: {
                  type: 'string',
                  enum: [
                    'sexual_explicit',
                    'insults_profanity',
                    'drugs_contraband',
                    'anger_threats',
                  ],
                },
                description: 'Detected profanity or sensitive categories.',
              },
            },
            required: ['translatedArabic', 'replacedCount', 'detectedCategories'],
          },
        },
      });
    } catch (err) {
      lastError = err;
      const msg = err instanceof Error ? err.message : String(err);
      const transient = /429|500|502|503|504|RESOURCE_EXHAUSTED|UNAVAILABLE/i.test(msg);
      if (!transient || attempt === 2) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, 400 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'yalla-arabi',
      wsSupported: true,
      groqConfigured: Boolean(process.env.GROQ_API_KEY?.trim()),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      primaryProvider: process.env.GROQ_API_KEY?.trim()
        ? 'groq'
        : process.env.GEMINI_API_KEY?.trim()
        ? 'gemini'
        : 'none',
      model: process.env.GROQ_API_KEY?.trim()
        ? 'llama-3.3-70b-versatile'
        : 'gemini-4-hydrogen',
      lanInterfaces: getPrivateLanInterfaces(),
      activePairRooms: pairRooms.size,
    });
  });

  // Real APK & IPK artifact status check (never pretends a binary exists if missing)
  const apkFilePath = path.resolve(__dirname, 'public', 'downloads', 'yalla-arabi.apk');
  const embeddedIpkPath = path.resolve(
    __dirname,
    'android-app',
    'app',
    'src',
    'main',
    'assets',
    'yalla_arabi_tv.ipk'
  );

  app.get('/api/apk-status', (_req: Request, res: Response) => {
    const apkExists = fs.existsSync(apkFilePath);
    const apkSizeBytes = apkExists ? fs.statSync(apkFilePath).size : 0;
    const ipkExists = fs.existsSync(embeddedIpkPath);
    const ipkSizeBytes = ipkExists ? fs.statSync(embeddedIpkPath).size : 0;
    res.json({
      available: apkExists && apkSizeBytes > 0,
      fileName: 'yalla-arabi.apk',
      downloadUrl: '/downloads/yalla-arabi.apk',
      sizeBytes: apkSizeBytes,
      embeddedIpkAvailable: ipkExists && ipkSizeBytes > 0,
      embeddedIpkSizeBytes: ipkSizeBytes,
    });
  });

  app.get('/downloads/yalla-arabi.apk', (_req: Request, res: Response) => {
    if (!fs.existsSync(apkFilePath) || fs.statSync(apkFilePath).size === 0) {
      res.status(404).json({
        error:
          'ملف yalla-arabi.apk لم يُبنَ بعد داخل هذه البيئة السحابية (أدوات Android SDK/Gradle غير مثبتة هنا). شغّل مسار GitHub Actions (.github/workflows/build-apk.yml) لتوليد APK الحقيقي مع yalla_arabi_tv.ipk المدمج داخله.',
        workflowPath: '.github/workflows/build-apk.yml',
      });
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="yalla-arabi.apk"');
    res.sendFile(apkFilePath);
  });

  app.use('/lg-webos-app', express.static(path.resolve(__dirname, 'lg-webos-app')));

  app.get('/api/pair', (req: Request, res: Response) => {
    const code = typeof req.query.code === 'string' ? req.query.code.trim() : '';
    const role = req.query.role === 'tv' || req.query.role === 'phone' ? req.query.role : null;
    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ type: 'pair:error', error: 'رمز الربط لازم يكون 6 أرقام.' });
      return;
    }
    const room = pairRooms.get(code) ?? createPairRoom(code);
    const now = Date.now();
    if (role === 'tv') room.httpTvLastSeen = now;
    if (role === 'phone') room.httpPhoneLastSeen = now;
    room.lastActivity = now;
    res.setHeader('Cache-Control', 'no-store');
    res.json(buildPairStatusPayload(room));
  });

  app.post('/api/pair', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const action = String(body.action || body.type || '');
    const code = typeof body.code === 'string' ? body.code.trim() : '';
    const role = body.role === 'tv' || body.role === 'phone' ? body.role : null;

    if (!/^\d{6}$/.test(code)) {
      res.status(400).json({ type: 'pair:error', error: 'رمز الربط لازم يكون 6 أرقام.' });
      return;
    }

    const room = pairRooms.get(code) ?? createPairRoom(code);
    const now = Date.now();
    room.lastActivity = now;

    if (action === 'tv:create') {
      room.httpTvLastSeen = now;
      broadcastPairStatus(room);
      res.json({ ...buildPairStatusPayload(room), type: 'tv:created' });
      return;
    }

    if (action === 'phone:join') {
      room.httpPhoneLastSeen = now;
      broadcastPairStatus(room);
      res.json({ ...buildPairStatusPayload(room), type: 'phone:joined' });
      return;
    }

    if (action === 'pair:leave') {
      if (role === 'phone') room.httpPhoneLastSeen = 0;
      if (role === 'tv') room.httpTvLastSeen = 0;
      broadcastPairStatus(room);
      res.json(buildPairStatusPayload(room));
      return;
    }

    if (role === 'phone') room.httpPhoneLastSeen = now;
    if (role === 'tv') room.httpTvLastSeen = now;

    if (action === 'state:subtitle') {
      if (body.subtitle === null) {
        room.subtitle = null;
        sendJson(room.tvSocket, { type: 'state:subtitle', subtitle: null });
      } else if (body.subtitle && typeof body.subtitle === 'object') {
        const sub = body.subtitle as Record<string, unknown>;
        room.subtitle = {
          speaker: typeof sub.speaker === 'string' ? sub.speaker.slice(0, 60) : 'حوار',
          rawText: typeof sub.rawText === 'string' ? sub.rawText.slice(0, 400) : '',
          filteredArabic:
            typeof sub.filteredArabic === 'string' ? sub.filteredArabic.slice(0, 500) : '',
          dialect:
            typeof sub.dialect === 'string' && VALID_DIALECTS.has(sub.dialect as DialectId)
              ? (sub.dialect as DialectId)
              : room.config.dialect,
          profanityMode:
            typeof sub.profanityMode === 'string' &&
            VALID_MODES.has(sub.profanityMode as ProfanityMode)
              ? (sub.profanityMode as ProfanityMode)
              : room.config.profanityMode,
          timestamp: typeof sub.timestamp === 'string' ? sub.timestamp.slice(0, 20) : '',
        };
        sendJson(room.tvSocket, { type: 'state:subtitle', subtitle: room.subtitle });
      }
      res.json(buildPairStatusPayload(room));
      return;
    }

    if (action === 'state:shield' && body.shield && typeof body.shield === 'object') {
      const sh = body.shield as Record<string, unknown>;
      const rawCover = typeof sh.coverUrl === 'string' ? sh.coverUrl.slice(0, 1200) : null;
      const safeCover =
        rawCover && (rawCover.startsWith('/') || /^https?:\/\//i.test(rawCover))
          ? rawCover
          : null;
      room.shield = {
        hidden: Boolean(sh.hidden),
        coverMode:
          sh.coverMode === 'preset' || sh.coverMode === 'custom' ? sh.coverMode : 'black',
        coverUrl: safeCover,
        audioLevel:
          sh.audioLevel === 'soft' || sh.audioLevel === 'muted' ? sh.audioLevel : 'normal',
      };
      sendJson(room.tvSocket, { type: 'state:shield', shield: room.shield });
      res.json(buildPairStatusPayload(room));
      return;
    }

    if (action === 'state:config' && body.config && typeof body.config === 'object') {
      const cfg = body.config as Record<string, unknown>;
      const rawStyle = (cfg.tvStyle ?? {}) as Record<string, unknown>;
      room.config = {
        dialect:
          typeof cfg.dialect === 'string' && VALID_DIALECTS.has(cfg.dialect as DialectId)
            ? (cfg.dialect as DialectId)
            : room.config.dialect,
        profanityMode:
          typeof cfg.profanityMode === 'string' &&
          VALID_MODES.has(cfg.profanityMode as ProfanityMode)
            ? (cfg.profanityMode as ProfanityMode)
            : room.config.profanityMode,
        gameTitle: typeof cfg.gameTitle === 'string' ? cfg.gameTitle.slice(0, 60) : 'GTA',
        tvStyle: {
          fontScale:
            rawStyle.fontScale === 'large' ||
            rawStyle.fontScale === 'xlarge' ||
            rawStyle.fontScale === 'giant'
              ? rawStyle.fontScale
              : room.config.tvStyle.fontScale,
          position:
            rawStyle.position === 'bottom' ||
            rawStyle.position === 'center' ||
            rawStyle.position === 'top'
              ? rawStyle.position
              : room.config.tvStyle.position,
          bgStyle:
            rawStyle.bgStyle === 'transparent' ||
            rawStyle.bgStyle === 'translucent' ||
            rawStyle.bgStyle === 'bar' ||
            rawStyle.bgStyle === 'chroma'
              ? rawStyle.bgStyle
              : room.config.tvStyle.bgStyle,
          showOriginal:
            typeof rawStyle.showOriginal === 'boolean'
              ? rawStyle.showOriginal
              : room.config.tvStyle.showOriginal,
          showMeta:
            typeof rawStyle.showMeta === 'boolean'
              ? rawStyle.showMeta
              : room.config.tvStyle.showMeta,
        },
      };
      sendJson(room.tvSocket, { type: 'state:config', config: room.config });
      res.json(buildPairStatusPayload(room));
      return;
    }

    res.json(buildPairStatusPayload(room));
  });

  app.get('/api/tv/discover', async (_req: Request, res: Response) => {
    const localInterfaces = getPrivateLanInterfaces();
    const isPrivateNetwork = localInterfaces.length > 0;
    const devices = isPrivateNetwork ? await scanLanSsdp(2000) : [];
    res.json({
      ok: true,
      isPrivateNetwork,
      localInterfaces,
      devices,
    });
  });

  app.post('/api/tv/lg-dev-check', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as LgDevCheckBody;
    const ip = typeof body.ip === 'string' ? body.ip.trim() : '';
    const passphrase = typeof body.passphrase === 'string' ? body.passphrase.trim() : '';

    if (!ip || !/^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
      res.status(400).json({ ok: false, error: 'أدخل عنوان IP محلي صحيح لشاشة LG (مثال: 192.168.1.45).' });
      return;
    }
    if (!passphrase || passphrase.length < 4) {
      res.status(400).json({ ok: false, error: 'أدخل كلمة المرور (Passphrase) الظاهرة في تطبيق Developer Mode على شاشة LG.' });
      return;
    }

    const localInterfaces = getPrivateLanInterfaces();
    if (localInterfaces.length === 0) {
      res.json({
        ok: true,
        reachable: false,
        isCloudServer: true,
        message:
          'تم التحقق من بيانات شاشة LG. لأن هذا الخادم سحابي لا يمكنه الوصول لعنوان 192.168.x.x مباشرة؛ نزّل أداة التثبيت المحلية (yalla-arabi-lg-deploy.mjs) وشغّلها على جهاز في نفس شبكة الواي فاي لتثبيت التطبيق على التلفاز، ثم افتحه لعرض رمز QR.',
      });
      return;
    }

    const sshOpen = await checkTcpPort(ip, 9922, 2200);
    res.json({
      ok: true,
      reachable: sshOpen,
      isCloudServer: false,
      message: sshOpen
        ? `تم الوصول إلى وضع المطور على شاشة LG (${ip}:9922) بنجاح. شغّل سكربت التثبيت لإرسال التطبيق مباشرة.`
        : `تعذر الوصول للمنفذ 9922 على ${ip}. تأكد أن Developer Mode وKey Server مفعّلان على الشاشة وعلى نفس شبكة الواي فاي.`,
    });
  });

  app.post('/api/console/probe', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as {
      platform?: string;
      ip?: string;
      pin?: string;
    };
    const platform = body.platform === 'xbox' ? 'xbox' : 'playstation';
    const ip = typeof body.ip === 'string' ? body.ip.trim() : '';
    const pin = typeof body.pin === 'string' ? body.pin.trim() : '';

    if (!ip || !/^(?:\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
      res.status(400).json({
        ok: false,
        error: 'أدخل عنوان IP محلي صحيح لجهاز الألعاب (مثال: 192.168.1.50).',
      });
      return;
    }

    if (platform === 'playstation' && pin && !/^\d{8}$/.test(pin)) {
      res.status(400).json({
        ok: false,
        error: 'رمز ربط PlayStation (PIN) يجب أن يتكون من 8 أرقام بالضبط.',
      });
      return;
    }

    const localInterfaces = getPrivateLanInterfaces();
    if (localInterfaces.length === 0) {
      res.json({
        ok: true,
        reachable: false,
        isCloudServer: true,
        engine: platform === 'playstation' ? 'chiaki-ng (GPLv3)' : 'Greenlight WebRTC (MIT)',
        message:
          platform === 'playstation'
            ? `تم التحقق من بيانات PlayStation (${ip}). لأن المعاينة تعمل على خادم سحابي لا يمكن إرسال حزم UDP مباشرة إلى 192.168.x.x؛ نزّل الجسر المحلي المجاني (yalla-arabi-ps-bridge.mjs) وشغّله داخل نفس شبكة الواي فاي ليدخل البث مباشرة داخل «يلا عربي» بدون تطبيق سوني.`
            : `تم التحقق من بيانات Xbox (${ip}). لأن المعاينة تعمل على خادم سحابي لا يمكن الوصول مباشرة إلى 192.168.x.x؛ نزّل الجسر المحلي المجاني (yalla-arabi-xbox-bridge.mjs) وشغّله داخل نفس شبكة الواي فاي ليدخل بث WebRTC مباشرة داخل «يلا عربي» بدون تطبيق Xbox الخارجي.`,
      });
      return;
    }

    // Real UDP discovery probe when server runs on the user's private LAN
    const probeConsoleUdp = (): Promise<{ reachable: boolean; detail: string }> =>
      new Promise((resolve) => {
        const socket = dgram.createSocket('udp4');
        let settled = false;
        const finish = (reachable: boolean, detail: string) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          try {
            socket.close();
          } catch {
            // Ignore close errors
          }
          resolve({ reachable, detail });
        };

        const timer = setTimeout(() => {
          finish(
            false,
            platform === 'playstation'
              ? `لم يرد جهاز PlayStation على ${ip}:9302. تأكد من تفعيل Remote Play ووضع الاستعداد أو تشغيل الجهاز.`
              : `لم يرد جهاز Xbox على ${ip}:5050. تأكد من تفعيل Remote features على نفس شبكة الواي فاي.`
          );
        }, 2000);

        socket.on('message', (msg) => {
          const text = msg.toString('utf8').slice(0, 120);
          finish(
            true,
            platform === 'playstation'
              ? `تم اكتشاف PlayStation على ${ip} (${text.includes('200') ? 'جاهز للربط' : 'رد UDP نشط'}).`
              : `تم استلام رد من جهاز Xbox على ${ip}:5050.`
          );
        });

        socket.on('error', () => {
          finish(false, `تعذر إرسال فحص UDP إلى ${ip}.`);
        });

        const port = platform === 'playstation' ? 9302 : 5050;
        const packet =
          platform === 'playstation'
            ? Buffer.from('SRCH * HTTP/1.1\r\ndevice-discovery-protocol-version:00030010\r\n\r\n')
            : Buffer.from([0xdd, 0x00, 0x00, 0x0a, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x04, 0x00, 0x00, 0x00, 0x02]);

        socket.send(packet, port, ip, (err) => {
          if (err) {
            finish(false, `تعذر الوصول إلى ${ip}:${port}.`);
          }
        });
      });

    const result = await probeConsoleUdp();
    res.json({
      ok: true,
      reachable: result.reachable,
      isCloudServer: false,
      engine: platform === 'playstation' ? 'chiaki-ng (GPLv3)' : 'Greenlight WebRTC (MIT)',
      message: result.detail,
    });
  });

  app.post('/api/tv/command', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as TvCommandBody;
    const ip = typeof body.ip === 'string' ? body.ip.trim() : '';
    const port = typeof body.port === 'number' ? body.port : 3000;
    const useTls = Boolean(body.useTls);
    const clientKey = typeof body.clientKey === 'string' ? body.clientKey : '';
    const uri = typeof body.uri === 'string' ? body.uri.trim() : '';
    const payload = body.payload ?? {};

    if (!ip || !/^(?:[a-zA-Z0-9-]{1,63}\.)*[a-zA-Z0-9-]{1,63}$/.test(ip)) {
      res.status(400).json({ ok: false, error: 'عنوان IP أو اسم المضيف للشاشة غير صالح.' });
      return;
    }

    if (!Number.isInteger(port) || port < 1 || port > 65535) {
      res.status(400).json({ ok: false, error: 'رقم المنفذ يجب أن يكون بين 1 و 65535.' });
      return;
    }

    try {
      let conn: { ws: WebSocket; clientKey: string };
      try {
        conn = await connectLgWebOsSocket(ip, port, useTls, clientKey);
      } catch (firstErr) {
        if (!useTls && port === 3000) {
          conn = await connectLgWebOsSocket(ip, 3001, true, clientKey);
        } else {
          throw firstErr;
        }
      }

      if (uri) {
        if (conn.ws.readyState !== WebSocket.OPEN) {
          throw new Error('انقطع الاتصال مع التلفزيون قبل إرسال الأمر.');
        }
        conn.ws.send(
          JSON.stringify({
            type: 'request',
            id: `srv_${Date.now()}`,
            uri,
            payload,
          })
        );
      }

      res.json({
        ok: true,
        clientKey: conn.clientKey,
        message: uri ? 'تم إرسال الأمر للشاشة عبر الشبكة المحلية.' : 'تم الربط مع الشاشة بنجاح.',
      });
    } catch (err) {
      res.status(502).json({
        ok: false,
        error:
          err instanceof Error
            ? err.message
            : 'تعذر الوصول للشاشة على الشبكة المحلية. تأكد أن الخادم والشاشة على نفس الواي فاي.',
      });
    }
  });

  const freeTranslateCache = new Map<string, string>();

  app.post('/api/translate/free', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { text?: string };
    const text = typeof body.text === 'string' ? body.text.trim() : '';

    if (!text) {
      res.status(400).json({ ok: false, error: 'يرجى إدخال نص للترجمة.' });
      return;
    }
    if (text.length > 500) {
      res.status(400).json({ ok: false, error: 'النص أطول من الحد المسموح (500 حرف).' });
      return;
    }

    const cacheKey = text.toLowerCase();
    const cached = freeTranslateCache.get(cacheKey);
    if (cached) {
      res.json({
        ok: true,
        translatedArabic: cached,
        source: 'free_cache',
        engine: 'MyMemory Neural MT (Free Cache)',
      });
      return;
    }

    try {
      const apiUrl = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(
        text
      )}&langpair=en|ar`;
      const upstream = await fetch(apiUrl, {
        signal: AbortSignal.timeout(4500),
        headers: { Accept: 'application/json' },
      });

      if (!upstream.ok) {
        res.status(502).json({
          ok: false,
          error: 'خدمة الترجمة العصبية المجانية غير متاحة لحظياً.',
        });
        return;
      }

      const data = (await upstream.json()) as {
        responseStatus?: number;
        responseData?: { translatedText?: string };
      };
      const translatedArabic =
        typeof data?.responseData?.translatedText === 'string'
          ? data.responseData.translatedText.trim()
          : '';

      if (!translatedArabic || /MYMEMORY WARNING/i.test(translatedArabic)) {
        res.status(429).json({
          ok: false,
          error: 'تم بلوغ الحد اليومي المؤقت للترجمة المجانية — تم التحويل للقاموس المحلي.',
        });
        return;
      }

      if (freeTranslateCache.size >= 500) {
        const oldestKey = freeTranslateCache.keys().next().value;
        if (oldestKey) freeTranslateCache.delete(oldestKey);
      }
      freeTranslateCache.set(cacheKey, translatedArabic);

      res.json({
        ok: true,
        translatedArabic,
        source: 'free_neural',
        engine: 'MyMemory Neural MT (Free)',
      });
    } catch {
      res.status(502).json({
        ok: false,
        error: 'تعذر الوصول لمحرك الترجمة العصبية المجاني حالياً.',
      });
    }
  });

  async function callGroqTranslate(
    text: string,
    systemInstruction: string
  ): Promise<{
    translatedArabic: string;
    replacedCount: number;
    detectedCategories: ProfanityCategory[];
    model: string;
  }> {
    const groqKey = process.env.GROQ_API_KEY?.trim();
    if (!groqKey) {
      throw new Error('GROQ_MISSING');
    }

    const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      signal: AbortSignal.timeout(7000),
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${groqKey}`,
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        temperature: 0.2,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemInstruction },
          { role: 'user', content: text },
        ],
      }),
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      throw new Error(`GROQ_HTTP_${upstream.status}:${errText.slice(0, 120)}`);
    }

    const data = (await upstream.json()) as {
      model?: string;
      choices?: { message?: { content?: string } }[];
    };
    const rawContent = data?.choices?.[0]?.message?.content?.trim() || '{}';
    const parsed = JSON.parse(rawContent) as {
      translatedArabic?: string;
      replacedCount?: number;
      detectedCategories?: string[];
    };
    const translatedArabic =
      typeof parsed.translatedArabic === 'string' && parsed.translatedArabic.trim()
        ? parsed.translatedArabic.trim()
        : '';
    if (!translatedArabic) {
      throw new Error('GROQ_EMPTY_RESPONSE');
    }
    const detectedCategories = Array.isArray(parsed.detectedCategories)
      ? parsed.detectedCategories.filter((c): c is ProfanityCategory =>
          VALID_CATEGORIES.has(c as ProfanityCategory)
        )
      : [];
    const replacedCount =
      typeof parsed.replacedCount === 'number' && parsed.replacedCount >= 0
        ? Math.round(parsed.replacedCount)
        : detectedCategories.length;

    return {
      translatedArabic,
      replacedCount,
      detectedCategories,
      model: data.model || 'llama-3.3-70b-versatile',
    };
  }

  app.post('/api/translate', async (req: Request, res: Response) => {
    const body = (req.body ?? {}) as TranslateRequestBody;
    const text = typeof body.text === 'string' ? body.text.trim() : '';
    const mode: ProfanityMode =
      body.mode && VALID_MODES.has(body.mode) ? body.mode : 'replacement';
    const dialect: DialectId =
      body.dialect && VALID_DIALECTS.has(body.dialect) ? body.dialect : 'sudanese';

    if (!text) {
      res.status(400).json({ error: 'يرجى إدخال نص الحوار للترجمة.' });
      return;
    }

    if (text.length > 500) {
      res.status(400).json({ error: 'النص طويل جداً؛ الحد الأقصى 500 حرف للسطر الواحد.' });
      return;
    }

    const customReplacements = Array.isArray(body.customReplacements)
      ? body.customReplacements.filter(
          (w): w is string => typeof w === 'string' && w.trim().length > 0
        )
      : [];
    const customBlockedWords = Array.isArray(body.customBlockedWords)
      ? body.customBlockedWords.filter(
          (w): w is string => typeof w === 'string' && w.trim().length > 0
        )
      : [];

    const systemInstruction = buildSystemInstruction(
      mode,
      dialect,
      customReplacements,
      customBlockedWords
    );

    const hasGroq = Boolean(process.env.GROQ_API_KEY?.trim());
    const ai = getGeminiClient();

    if (!hasGroq && !ai) {
      res.status(503).json({
        error:
          'لم يتم ضبط GROQ_API_KEY أو GEMINI_API_KEY في بيئة الخادم بعد.',
      });
      return;
    }

    let groqFallbackReason: string | null = null;

    // 1) Primary Provider: Groq
    if (hasGroq) {
      try {
        const result = await callGroqTranslate(text, systemInstruction);
        res.json({
          translatedArabic: result.translatedArabic,
          replacedCount: mode === 'raw' ? 0 : result.replacedCount,
          detectedCategories: mode === 'raw' ? [] : result.detectedCategories,
          dialect,
          provider: 'groq',
          fallbackUsed: false,
          model: result.model,
        });
        return;
      } catch (err) {
        groqFallbackReason = err instanceof Error ? err.message : 'GROQ_ERROR';
      }
    }

    // 2) Fallback Provider: Gemini
    if (!ai) {
      const is429 = Boolean(groqFallbackReason && /429/.test(groqFallbackReason));
      res.status(is429 ? 429 : 502).json({
        error: is429
          ? 'تم تجاوز حد طلبات Groq مؤقتاً ولم يتم ضبط GEMINI_API_KEY كبديل احتياطي.'
          : 'تعذر الاتصال بخدمة Groq ولم يتم ضبط GEMINI_API_KEY كبديل احتياطي.',
      });
      return;
    }

    try {
      const interaction = await callGeminiWithRetry(ai, text, systemInstruction);
      const rawJson = interaction.output_text?.trim() || '{}';
      const parsed = JSON.parse(rawJson) as {
        translatedArabic?: string;
        replacedCount?: number;
        detectedCategories?: string[];
      };

      const translatedArabic =
        typeof parsed.translatedArabic === 'string' && parsed.translatedArabic.trim()
          ? parsed.translatedArabic.trim()
          : '';

      if (!translatedArabic) {
        res.status(502).json({ error: 'لم يُرجع الخادم ترجمة صالحة لهذه الجملة.' });
        return;
      }

      const detectedCategories =
        mode === 'raw' || !Array.isArray(parsed.detectedCategories)
          ? []
          : parsed.detectedCategories.filter((c): c is ProfanityCategory =>
              VALID_CATEGORIES.has(c as ProfanityCategory)
            );

      const replacedCount =
        mode === 'raw'
          ? 0
          : typeof parsed.replacedCount === 'number' && parsed.replacedCount >= 0
          ? Math.round(parsed.replacedCount)
          : detectedCategories.length;

      res.json({
        translatedArabic,
        replacedCount,
        detectedCategories,
        dialect,
        provider: 'gemini',
        fallbackUsed: Boolean(groqFallbackReason),
        model: 'gemini-4-hydrogen',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(msg)) {
        res.status(403).json({
          error: 'تعذر التحقق من صلاحية مفتاح Gemini الاحتياطي على الخادم.',
        });
        return;
      }
      if (/RESOURCE_EXHAUSTED|429/i.test(msg)) {
        res.status(429).json({
          error: 'تم تجاوز حد الطلبات اللحظي، جرّب مجدداً بعد ثوانٍ.',
        });
        return;
      }
      res.status(502).json({
        error: 'تعذر الاتصال بخدمة الترجمة حالياً.',
      });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ ok: false, error: 'المسار غير موجود.' });
  });

  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (req.path.startsWith('/api/')) {
      const msg = err instanceof Error ? err.message : 'طلب غير صالح.';
      res.status(400).json({ ok: false, error: msg });
      return;
    }
    next(err);
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false, ws: false },
      appType: 'spa',
    });
    // Prevent Vite's injected /@vite/client from opening a blocked HMR WebSocket (port 24678)
    // while preserving updateStyle/removeStyle/createHotContext for CSS & modules.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Cache-Control', 'no-store');
      res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
  } else {
    style.textContent = content;
  }
  sheetsMap.set(id, style);
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}
export function injectQuery(url) { return url; }
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export class ErrorOverlay extends HTMLElement {}
`);
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (
        req.method !== 'GET' ||
        req.path.startsWith('/api/') ||
        req.path.startsWith('/downloads/')
      ) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);
  setupPairingWebSocketServer(httpServer);

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Yalla Arabi server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Yalla Arabi server:', err);
  process.exit(1);
});
