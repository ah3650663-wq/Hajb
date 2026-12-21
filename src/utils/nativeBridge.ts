export type NativeControllerMode = 'direct_console' | 'android_relay';

export interface NativeInstallProgress {
  stage: string;
  stepNumber: number;
  label: string;
  state: 'PENDING' | 'RUNNING' | 'DONE' | 'ERROR';
  percent: number;
  message: string;
}

export interface NativeInstallResult {
  success: boolean;
  appId?: string;
  detail?: string;
  error?: string;
}

export interface EmbeddedIpkStatus {
  available: boolean;
  sizeBytes: number;
  error?: string;
}

export interface SignalingStatus {
  running: boolean;
  port: number;
  localIps?: string[];
  paired?: boolean;
  pairingCode?: string | null;
  streaming?: boolean;
  captureFrames?: number;
  connected?: boolean;
  peerConnectionState?: string;
  remoteGamepadConnected?: boolean;
  permissionPending?: boolean;
  error?: string;
  streamError?: string | null;
}

export interface YallaArabiNativeBridge {
  isNativeAndroid(): boolean;
  installOnLgTv(ip: string, passphrase: string): boolean;
  startSignalingServer(): boolean;
  stopSignalingServer(): boolean;
  getSignalingStatus(): string;
  startScreenStream(): boolean;
  stopScreenStream(): boolean;
  getStreamStatus(): string;
  sendSubtitle(payload: string): boolean;
  setControllerMode(mode: NativeControllerMode): boolean;
  getControllerMode(): string;
  getEmbeddedIpkStatus(): string;
  getApiBaseUrl(): string;
}

declare global {
  interface Window {
    YallaArabiNative?: YallaArabiNativeBridge;
    __yallaAndroidBack?: () => boolean;
  }
}

export function getNativeBridge(): YallaArabiNativeBridge | null {
  const bridge = typeof window === 'undefined' ? undefined : window.YallaArabiNative;
  return bridge?.isNativeAndroid() ? bridge : null;
}

export function isNativeAndroid(): boolean {
  return getNativeBridge() !== null;
}

export function parseNativeJson<T>(value: string, fallback: T): T {
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
