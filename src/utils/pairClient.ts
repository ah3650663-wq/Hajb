import {
  DialectId,
  ProfanityFilterMode,
  SyncedShieldPayload,
  SyncedSubtitlePayload,
  TvSubtitleStyle,
} from '../types';
import { apiFetch, getApiBaseUrl } from './apiClient';

export type PairTransportMode = 'ws' | 'http' | 'local_tab' | 'offline';

export interface PairMessage {
  type: string;
  code?: string;
  tvConnected?: boolean;
  phoneConnected?: boolean;
  error?: string;
  ephemeralRelay?: boolean;
  subtitle?: SyncedSubtitlePayload | null;
  shield?: SyncedShieldPayload;
  config?: {
    dialect: DialectId;
    profanityMode: ProfanityFilterMode;
    gameTitle: string;
    tvStyle?: TvSubtitleStyle;
  };
}

export function generateSixDigitRoomCode(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const arr = new Uint32Array(1);
    crypto.getRandomValues(arr);
    return String(100000 + (arr[0] % 900000));
  }
  return String(Math.floor(100000 + Math.random() * 900000));
}

export class YallaArabiPairClient {
  private ws: WebSocket | null = null;
  private bc: BroadcastChannel | null = null;
  private bcCode: string | null = null;
  private role: 'tv' | 'phone';
  private roomCode: string | null = null;
  private shouldReconnect = false;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private httpPollTimer: number | null = null;
  private wsFailCount = 0;
  private wsEverOpened = false;
  private httpActive = false;
  private httpAvailable = true;
  private httpFailCount = 0;
  private transportMode: PairTransportMode = 'offline';
  private localPeerConnected = false;
  private onMessage: (msg: PairMessage) => void;
  private onConnectionChange: (connected: boolean) => void;
  private onTransportChange?: (mode: PairTransportMode) => void;

  constructor(
    role: 'tv' | 'phone',
    onMessage: (msg: PairMessage) => void,
    onConnectionChange: (connected: boolean) => void,
    onTransportChange?: (mode: PairTransportMode) => void
  ) {
    this.role = role;
    this.onMessage = onMessage;
    this.onConnectionChange = onConnectionChange;
    this.onTransportChange = onTransportChange;
  }

  private setTransport(mode: PairTransportMode): void {
    if (this.transportMode !== mode) {
      this.transportMode = mode;
      this.onTransportChange?.(mode);
    }
    this.onConnectionChange(mode === 'ws' || mode === 'http' || mode === 'local_tab');
  }

  private getWsUrl(): string {
    const apiBase = getApiBaseUrl();
    if (apiBase) {
      const base = new URL(apiBase);
      base.protocol = base.protocol === 'https:' ? 'wss:' : 'ws:';
      base.pathname = '/ws/pair';
      return base.toString();
    }
    if (window.YallaArabiNative?.isNativeAndroid()) return '';
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws/pair`;
  }

  private setupBroadcastChannel(code: string): void {
    if (typeof BroadcastChannel === 'undefined') return;
    if (this.bc && this.bcCode === code) return;

    this.closeBroadcastChannel();
    try {
      const channel = new BroadcastChannel(`yalla-arabi-pair-${code}`);
      this.bc = channel;
      this.bcCode = code;

      channel.onmessage = (event) => {
        const msg = event.data as (PairMessage & { _from?: 'tv' | 'phone' }) | null;
        if (!msg || typeof msg !== 'object') return;
        if (msg._from === this.role) return;

        if (this.role === 'tv') {
          if (msg.type === 'phone:join' && msg.code === this.roomCode) {
            this.localPeerConnected = true;
            this.broadcastLocal({
              type: 'phone:joined',
              code: this.roomCode,
              tvConnected: true,
              phoneConnected: true,
            });
            this.onMessage({
              type: 'pair:status',
              code: this.roomCode,
              tvConnected: true,
              phoneConnected: true,
            });
          } else if (msg.type === 'pair:leave') {
            this.localPeerConnected = false;
            this.onMessage({
              type: 'pair:status',
              code: this.roomCode ?? undefined,
              tvConnected: true,
              phoneConnected: false,
            });
          } else if (
            msg.type === 'state:subtitle' ||
            msg.type === 'state:shield' ||
            msg.type === 'state:config'
          ) {
            this.localPeerConnected = true;
            this.onMessage(msg);
          } else if (msg.type === 'tv:ping') {
            this.broadcastLocal({
              type: 'pair:status',
              code: this.roomCode ?? undefined,
              tvConnected: true,
              phoneConnected: this.localPeerConnected,
            });
          }
        } else {
          // phone role
          if (msg.type === 'phone:joined' && msg.code === this.roomCode) {
            this.localPeerConnected = true;
            this.onMessage({
              type: 'phone:joined',
              code: msg.code,
              tvConnected: true,
              phoneConnected: true,
            });
          } else if (msg.type === 'pair:status' && msg.code === this.roomCode) {
            if (msg.tvConnected) {
              this.localPeerConnected = true;
            }
            this.onMessage(msg);
          } else if (msg.type === 'tv:closing') {
            this.localPeerConnected = false;
            this.onMessage({
              type: 'pair:status',
              code: this.roomCode ?? undefined,
              tvConnected: false,
              phoneConnected: false,
            });
          }
        }
      };

      if (this.role === 'tv') {
        this.broadcastLocal({
          type: 'pair:status',
          code,
          tvConnected: true,
          phoneConnected: this.localPeerConnected,
        });
      }
    } catch {
      // BroadcastChannel unavailable in restricted contexts
    }
  }

  private closeBroadcastChannel(): void {
    if (this.bc) {
      try {
        if (this.role === 'tv' && this.roomCode) {
          this.bc.postMessage({ type: 'tv:closing', code: this.roomCode, _from: 'tv' });
        }
        this.bc.close();
      } catch {
        // Ignore close errors
      }
      this.bc = null;
      this.bcCode = null;
    }
  }

  private broadcastLocal(payload: Record<string, unknown>): void {
    if (!this.bc) return;
    try {
      this.bc.postMessage({ ...payload, _from: this.role });
    } catch {
      // Ignore postMessage errors
    }
  }

  connect(code?: string): void {
    this.shouldReconnect = true;
    if (code) {
      const cleaned = code.trim().replace(/\D/g, '').slice(0, 6);
      if (cleaned.length === 6) {
        this.roomCode = cleaned;
      }
    }

    if (this.roomCode) {
      this.setupBroadcastChannel(this.roomCode);
      if (this.role === 'phone') {
        this.broadcastLocal({ type: 'phone:join', code: this.roomCode });
      }
      if (this.transportMode === 'offline') {
        this.setTransport('local_tab');
      }
    }

    this.clearReconnectAndPingTimers();

    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
      if (this.roomCode && this.ws.readyState === WebSocket.OPEN) {
        if (this.role === 'phone') {
          this.sendWs({ type: 'phone:join', code: this.roomCode });
        } else {
          this.sendWs({ type: 'tv:create', code: this.roomCode });
        }
      }
      return;
    }

    try {
      const wsUrl = this.getWsUrl();
      if (!wsUrl) {
        if (this.roomCode) this.startHttpFallback();
        else this.setTransport('offline');
        return;
      }
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      let openedThisAttempt = false;

      ws.onopen = () => {
        openedThisAttempt = true;
        this.wsEverOpened = true;
        this.wsFailCount = 0;
        this.stopHttpPolling();
        this.setTransport('ws');

        if (this.role === 'tv') {
          this.sendWs({
            type: 'tv:create',
            code: this.roomCode || undefined,
          });
        } else if (this.roomCode) {
          this.sendWs({ type: 'phone:join', code: this.roomCode });
        }

        this.pingTimer = window.setInterval(() => {
          this.sendWs({ type: 'ping' });
        }, 20_000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as PairMessage;
          if (msg.type === 'tv:created' && msg.code) {
            this.roomCode = msg.code;
            this.setupBroadcastChannel(msg.code);
          } else if (msg.type === 'phone:joined' && msg.code) {
            this.roomCode = msg.code;
            this.setupBroadcastChannel(msg.code);
          } else if (msg.type === 'pair:error' && this.localPeerConnected) {
            // Suppress server "room not found" error when same-browser tab is already paired via BroadcastChannel
            return;
          }
          this.onMessage(msg);
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        this.clearReconnectAndPingTimers();
        if (this.ws === ws) {
          this.ws = null;
        }
        if (!openedThisAttempt) {
          this.wsFailCount += 1;
        }

        if (!this.shouldReconnect) return;

        // If WS failed to open (typical on Vercel serverless), switch cleanly to HTTP + BroadcastChannel
        if (this.wsFailCount >= 2 || (!this.wsEverOpened && this.wsFailCount >= 1)) {
          if (this.roomCode) {
            this.startHttpFallback();
          } else {
            this.setTransport('local_tab');
          }
          this.reconnectTimer = window.setTimeout(() => {
            if (this.shouldReconnect) {
              this.connect();
            }
          }, 30_000);
        } else {
          if (this.roomCode) {
            this.setTransport(this.httpActive ? 'http' : 'local_tab');
          } else {
            this.setTransport('offline');
          }
          this.reconnectTimer = window.setTimeout(() => {
            if (this.shouldReconnect) {
              this.connect();
            }
          }, 2500);
        }
      };

      ws.onerror = () => {
        // Handled cleanly in onclose
      };
    } catch {
      this.wsFailCount += 1;
      if (this.roomCode) {
        this.startHttpFallback();
      } else {
        this.setTransport('offline');
      }
    }
  }

  private async postHttpPair(payload: Record<string, unknown>): Promise<PairMessage | null> {
    if (!this.httpAvailable) return null;
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 3500);
      const res = await apiFetch('/api/pair', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      window.clearTimeout(timer);

      if (res.status === 404 || res.status === 405) {
        this.httpAvailable = false;
        this.stopHttpPolling();
        if (this.roomCode) {
          this.setTransport('local_tab');
        }
        return null;
      }

      const data = (await res.json().catch(() => null)) as PairMessage | null;
      if (data) {
        this.httpFailCount = 0;
        if (this.transportMode !== 'ws') {
          this.setTransport('http');
        }
        return data;
      }
      return null;
    } catch {
      this.httpFailCount += 1;
      if (this.httpFailCount >= 3 && this.roomCode && this.transportMode !== 'ws') {
        this.setTransport('local_tab');
      }
      return null;
    }
  }

  private async pollHttpPair(): Promise<void> {
    if (!this.shouldReconnect || !this.roomCode || !this.httpAvailable) return;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.stopHttpPolling();
      return;
    }

    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 3500);
      const res = await apiFetch(
        `/api/pair?code=${encodeURIComponent(this.roomCode)}&role=${this.role}`,
        { signal: controller.signal }
      );
      window.clearTimeout(timer);

      if (res.status === 404 || res.status === 405) {
        this.httpAvailable = false;
        this.stopHttpPolling();
        this.setTransport('local_tab');
        return;
      }

      if (!res.ok) return;
      const msg = (await res.json().catch(() => null)) as PairMessage | null;
      if (!msg) return;

      this.httpFailCount = 0;
      if (this.transportMode !== 'ws') {
        this.setTransport('http');
      }
      if (msg.type === 'pair:status') {
        if (this.localPeerConnected) {
          this.onMessage({
            ...msg,
            tvConnected: this.role === 'phone' ? true : msg.tvConnected,
            phoneConnected: this.role === 'tv' ? true : msg.phoneConnected,
          });
        } else {
          this.onMessage(msg);
        }
      }
    } catch {
      this.httpFailCount += 1;
      if (this.httpFailCount >= 3 && this.transportMode !== 'ws') {
        this.setTransport('local_tab');
      }
    }
  }

  private startHttpFallback(): void {
    if (!this.roomCode || !this.httpAvailable) {
      this.setTransport(this.roomCode ? 'local_tab' : 'offline');
      return;
    }
    if (this.httpActive) return;

    this.httpActive = true;
    const initAction = this.role === 'tv' ? 'tv:create' : 'phone:join';
    void this.postHttpPair({ action: initAction, code: this.roomCode }).then((msg) => {
      if (!msg || !this.shouldReconnect) return;
      if (msg.type === 'pair:error' && this.localPeerConnected) return;
      this.onMessage(msg);
    });

    this.httpPollTimer = window.setInterval(() => {
      void this.pollHttpPair();
    }, 2000);
  }

  private stopHttpPolling(): void {
    this.httpActive = false;
    if (this.httpPollTimer !== null) {
      window.clearInterval(this.httpPollTimer);
      this.httpPollTimer = null;
    }
  }

  private sendWs(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  send(payload: Record<string, unknown>): boolean {
    const type = String(payload.type || '');
    const sentWs = this.sendWs(payload);

    // Mirror state & join/leave messages over BroadcastChannel for instant same-browser pairing
    if (
      this.roomCode &&
      (type === 'state:subtitle' ||
        type === 'state:shield' ||
        type === 'state:config' ||
        type === 'phone:join' ||
        type === 'pair:leave')
    ) {
      this.broadcastLocal(payload);
    }

    if (!sentWs && this.roomCode && this.httpAvailable) {
      if (
        type === 'state:subtitle' ||
        type === 'state:shield' ||
        type === 'state:config' ||
        type === 'pair:leave' ||
        type === 'phone:join' ||
        type === 'tv:create'
      ) {
        void this.postHttpPair({
          action: type,
          code: this.roomCode,
          role: this.role,
          ...payload,
        });
      }
    }

    return sentWs || Boolean(this.bc) || this.httpActive;
  }

  setRoomCode(code: string): void {
    const cleaned = code.trim().replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) return;
    this.roomCode = cleaned;
    this.localPeerConnected = false;
    this.setupBroadcastChannel(cleaned);

    if (this.role === 'tv') {
      if (!this.sendWs({ type: 'tv:create', code: cleaned })) {
        if (this.httpAvailable) {
          this.stopHttpPolling();
          this.startHttpFallback();
        } else {
          this.setTransport('local_tab');
        }
      }
    } else {
      this.joinRoom(cleaned);
    }
  }

  joinRoom(code: string): void {
    const cleaned = code.trim().replace(/\D/g, '').slice(0, 6);
    if (cleaned.length !== 6) return;
    this.roomCode = cleaned;
    this.localPeerConnected = false;
    this.setupBroadcastChannel(cleaned);
    this.broadcastLocal({ type: 'phone:join', code: cleaned });

    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.sendWs({ type: 'phone:join', code: cleaned });
    } else {
      if (this.httpAvailable) {
        this.stopHttpPolling();
        this.startHttpFallback();
      } else {
        this.setTransport('local_tab');
      }
      this.connect(cleaned);
    }
  }

  leaveRoom(): void {
    this.send({ type: 'pair:leave' });
    this.stopHttpPolling();
    this.closeBroadcastChannel();
    this.localPeerConnected = false;
    this.roomCode = null;
  }

  sendSubtitle(subtitle: SyncedSubtitlePayload | null): void {
    this.send({ type: 'state:subtitle', subtitle });
  }

  sendShield(shield: SyncedShieldPayload): void {
    this.send({ type: 'state:shield', shield });
  }

  sendConfig(config: {
    dialect: DialectId;
    profanityMode: ProfanityFilterMode;
    gameTitle: string;
    tvStyle?: TvSubtitleStyle;
  }): void {
    this.send({ type: 'state:config', config });
  }

  private clearReconnectAndPingTimers(): void {
    if (this.reconnectTimer !== null) {
      window.clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  disconnect(): void {
    this.shouldReconnect = false;
    this.clearReconnectAndPingTimers();
    this.stopHttpPolling();
    this.closeBroadcastChannel();
    if (this.ws) {
      const ws = this.ws;
      this.ws = null;
      ws.onmessage = null;
      ws.onerror = null;
      ws.onclose = null;
      if (ws.readyState === WebSocket.CONNECTING) {
        ws.onopen = () => {
          try {
            ws.close(1000, 'Client disconnected');
          } catch {
            // Ignore close errors
          }
        };
      } else if (ws.readyState === WebSocket.OPEN) {
        ws.onopen = null;
        try {
          ws.close(1000, 'Client disconnected');
        } catch {
          // Ignore close errors
        }
      }
    }
  }
}
