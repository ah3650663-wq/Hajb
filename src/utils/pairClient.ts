import {
  DialectId,
  ProfanityFilterMode,
  SyncedShieldPayload,
  SyncedSubtitlePayload,
  TvSubtitleStyle,
} from '../types';

export interface PairMessage {
  type: string;
  code?: string;
  tvConnected?: boolean;
  phoneConnected?: boolean;
  error?: string;
  subtitle?: SyncedSubtitlePayload | null;
  shield?: SyncedShieldPayload;
  config?: {
    dialect: DialectId;
    profanityMode: ProfanityFilterMode;
    gameTitle: string;
    tvStyle?: TvSubtitleStyle;
  };
}

export class YallaArabiPairClient {
  private ws: WebSocket | null = null;
  private role: 'tv' | 'phone';
  private roomCode: string | null = null;
  private shouldReconnect = false;
  private reconnectTimer: number | null = null;
  private pingTimer: number | null = null;
  private onMessage: (msg: PairMessage) => void;
  private onConnectionChange: (connected: boolean) => void;

  constructor(
    role: 'tv' | 'phone',
    onMessage: (msg: PairMessage) => void,
    onConnectionChange: (connected: boolean) => void
  ) {
    this.role = role;
    this.onMessage = onMessage;
    this.onConnectionChange = onConnectionChange;
  }

  private getWsUrl(): string {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws/pair`;
  }

  connect(code?: string): void {
    this.shouldReconnect = true;
    if (code) this.roomCode = code;
    this.clearTimers();

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      if (code && this.ws.readyState === WebSocket.OPEN && this.role === 'phone') {
        this.send({ type: 'phone:join', code });
      }
      return;
    }

    try {
      const ws = new WebSocket(this.getWsUrl());
      this.ws = ws;

      ws.onopen = () => {
        this.onConnectionChange(true);
        if (this.role === 'tv') {
          this.send({
            type: 'tv:create',
            code: this.roomCode || undefined,
          });
        } else if (this.roomCode) {
          this.send({ type: 'phone:join', code: this.roomCode });
        }

        this.pingTimer = window.setInterval(() => {
          this.send({ type: 'ping' });
        }, 20_000);
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data)) as PairMessage;
          if (msg.type === 'tv:created' && msg.code) {
            this.roomCode = msg.code;
          } else if (msg.type === 'phone:joined' && msg.code) {
            this.roomCode = msg.code;
          }
          this.onMessage(msg);
        } catch {
          // Ignore malformed message
        }
      };

      ws.onclose = () => {
        this.onConnectionChange(false);
        this.clearTimers();
        if (this.ws === ws) {
          this.ws = null;
        }
        if (this.shouldReconnect) {
          this.reconnectTimer = window.setTimeout(() => {
            this.connect();
          }, 2500);
        }
      };

      ws.onerror = () => {
        this.onConnectionChange(false);
      };
    } catch {
      this.onConnectionChange(false);
    }
  }

  send(payload: Record<string, unknown>): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return false;
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  joinRoom(code: string): void {
    const cleaned = code.trim().replace(/\D/g, '').slice(0, 6);
    this.roomCode = cleaned;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.send({ type: 'phone:join', code: cleaned });
    } else {
      this.connect(cleaned);
    }
  }

  leaveRoom(): void {
    this.send({ type: 'pair:leave' });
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

  private clearTimers(): void {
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
    this.clearTimers();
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
