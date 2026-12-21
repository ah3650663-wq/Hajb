import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleApiCors } from '../lib/apiCors';

type ProfanityMode = 'replacement' | 'censored' | 'raw';
type DialectId = 'msa' | 'sudanese' | 'egyptian' | 'qatari' | 'saudi';

interface ServerlessRoom {
  code: string;
  createdAt: number;
  lastActivity: number;
  tvLastSeen: number;
  phoneLastSeen: number;
  subtitle: Record<string, unknown> | null;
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
const rooms = new Map<string, ServerlessRoom>();
const HEARTBEAT_TTL_MS = 30_000;

function pruneRooms() {
  const now = Date.now();
  for (const [code, room] of rooms.entries()) {
    if (now - room.lastActivity > 10 * 60 * 1000) {
      rooms.delete(code);
    }
  }
}

function getOrCreateRoom(code: string): ServerlessRoom {
  let room = rooms.get(code);
  if (!room) {
    room = {
      code,
      createdAt: Date.now(),
      lastActivity: Date.now(),
      tvLastSeen: 0,
      phoneLastSeen: 0,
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
    rooms.set(code, room);
  }
  return room;
}

function formatStatus(room: ServerlessRoom) {
  const now = Date.now();
  return {
    type: 'pair:status',
    code: room.code,
    tvConnected: now - room.tvLastSeen < HEARTBEAT_TTL_MS,
    phoneConnected: now - room.phoneLastSeen < HEARTBEAT_TTL_MS,
    ephemeralRelay: true,
    subtitle: room.subtitle,
    shield: room.shield,
    config: room.config,
  };
}

async function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  if ('body' in req && req.body && typeof req.body === 'object') {
    return req.body as Record<string, unknown>;
  }
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  }
  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function sendJson(res: ServerResponse, status: number, payload: Record<string, unknown>) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  if (handleApiCors(req, res)) return;
  pruneRooms();

  if (req.method === 'GET') {
    const url = new URL(req.url || '/api/pair', 'http://localhost');
    const code = (url.searchParams.get('code') || '').trim();
    const role = url.searchParams.get('role');
    if (!/^\d{6}$/.test(code)) {
      sendJson(res, 400, { type: 'pair:error', error: 'رمز الربط لازم يكون 6 أرقام.' });
      return;
    }
    const room = getOrCreateRoom(code);
    const now = Date.now();
    if (role === 'tv') room.tvLastSeen = now;
    if (role === 'phone') room.phoneLastSeen = now;
    room.lastActivity = now;
    sendJson(res, 200, formatStatus(room));
    return;
  }

  if (req.method !== 'POST') {
    sendJson(res, 405, { type: 'pair:error', error: 'Method not allowed' });
    return;
  }

  const body = await readJsonBody(req);
  const action = String(body.action || body.type || '');
  const code = typeof body.code === 'string' ? body.code.trim() : '';
  const role = body.role === 'tv' || body.role === 'phone' ? body.role : null;

  if (!/^\d{6}$/.test(code)) {
    sendJson(res, 400, { type: 'pair:error', error: 'رمز الربط لازم يكون 6 أرقام.' });
    return;
  }

  const room = getOrCreateRoom(code);
  const now = Date.now();
  room.lastActivity = now;

  if (action === 'tv:create') {
    room.tvLastSeen = now;
    sendJson(res, 200, {
      ...formatStatus(room),
      type: 'tv:created',
    });
    return;
  }

  if (action === 'phone:join') {
    room.phoneLastSeen = now;
    sendJson(res, 200, {
      ...formatStatus(room),
      type: 'phone:joined',
    });
    return;
  }

  if (action === 'pair:leave') {
    if (role === 'phone') room.phoneLastSeen = 0;
    if (role === 'tv') room.tvLastSeen = 0;
    sendJson(res, 200, formatStatus(room));
    return;
  }

  if (role === 'phone') room.phoneLastSeen = now;
  if (role === 'tv') room.tvLastSeen = now;

  if (action === 'state:subtitle') {
    if (body.subtitle === null) {
      room.subtitle = null;
    } else if (body.subtitle && typeof body.subtitle === 'object') {
      const sub = body.subtitle as Record<string, unknown>;
      room.subtitle = {
        speaker: typeof sub.speaker === 'string' ? sub.speaker.slice(0, 60) : 'حوار',
        rawText: typeof sub.rawText === 'string' ? sub.rawText.slice(0, 400) : '',
        filteredArabic:
          typeof sub.filteredArabic === 'string' ? sub.filteredArabic.slice(0, 500) : '',
        dialect:
          typeof sub.dialect === 'string' && VALID_DIALECTS.has(sub.dialect as DialectId)
            ? sub.dialect
            : room.config.dialect,
        profanityMode:
          typeof sub.profanityMode === 'string' &&
          VALID_MODES.has(sub.profanityMode as ProfanityMode)
            ? sub.profanityMode
            : room.config.profanityMode,
        timestamp: typeof sub.timestamp === 'string' ? sub.timestamp.slice(0, 20) : '',
      };
    }
    sendJson(res, 200, formatStatus(room));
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
    sendJson(res, 200, formatStatus(room));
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
    sendJson(res, 200, formatStatus(room));
    return;
  }

  sendJson(res, 200, formatStatus(room));
}
