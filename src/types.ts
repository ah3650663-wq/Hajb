export type ConnectionMode =
  | 'simulator'
  | 'direct_ws'
  | 'server_lan'
  | 'local_bridge'
  | 'cast_sdk';

export type TvPlatform = 'lg_webos' | 'android_overlay' | 'cast';

export type TvOsInstallTarget = 'android_tv' | 'lg_webos' | 'samsung_tizen' | 'browser';

export type ConsolePlatform = 'playstation' | 'xbox';

export type DialectId = 'msa' | 'sudanese' | 'egyptian' | 'qatari' | 'saudi';

export type CaptureSourceMode = 'demo' | 'screen' | 'camera' | 'bridge';

export type GameGlossaryId = 'gta' | 'rdr2' | 'tlou' | 'cyberpunk' | 'custom';

export type LgConnectionStatus =
  | 'simulator'
  | 'disconnected'
  | 'connecting'
  | 'awaiting_pairing'
  | 'connected'
  | 'error';

export type MediaSceneMode = 'ps5_gta' | 'ps5_action';

export type ShieldCoverMode = 'black' | 'preset' | 'custom';

export type ProfanityFilterMode = 'replacement' | 'censored' | 'raw';

export type ProfanityCategory =
  | 'sexual_explicit'
  | 'insults_profanity'
  | 'drugs_contraband'
  | 'anger_threats';

export type SessionProfile = 'majlis' | 'kids';

export type ShieldScenarioId = 'guests' | 'athan' | 'call';

export type EmergencyAudioBehavior = 'keep' | 'soft_fade' | 'mute';

export type ControllerShieldCombo = 'l3_r3' | 'select_start' | 'l1_r1' | 'none';

export interface CustomShieldImage {
  dataUrl: string;
  fileName: string;
  width: number;
  height: number;
}

export interface TvDevice {
  id: string;
  name: string;
  room: string;
  model: string;
  platform: TvPlatform;
  ip: string;
  port: number;
  useTls: boolean;
  clientKey: string;
  mode: ConnectionMode;
  bridgeUrl: string;
  supportsZeroCut: boolean;
  supportsOverlayImage: boolean;
  supportsLiveSubtitles: boolean;
}

export interface DiscoveredTv {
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
  source: 'lan_ssdp' | 'server_lan' | 'cast_sdk' | 'preview_nearby';
}

export interface BlackoutEvent {
  id: string;
  tvName: string;
  triggerType: 'manual' | 'timed';
  plannedSeconds: number | null;
  startedAt: string;
  durationSeconds: number;
  wasMuted: boolean;
  coverMode: ShieldCoverMode;
  sceneMode: MediaSceneMode;
}

export interface SubtitleLine {
  id: string;
  speaker: string;
  rawText: string;
  filteredArabic: string;
  replacedCount: number;
  detectedCategories: ProfanityCategory[];
  timestamp: string;
  dialect?: DialectId;
  translationSource?: 'ai' | 'gemini' | 'free_neural' | 'local' | 'ocr_local' | 'cache';
}

export interface RemotePlayChecklist {
  appInstalled: boolean;
  remoteEnabledOnConsole: boolean;
  controllerPairedBluetooth: boolean;
  subtitlesEnabledInGame: boolean;
}

export interface BuiltInRemotePlayConfig {
  consoleIp: string;
  pairingPin: string;
  psnAccountId: string;
  xboxConsoleId: string;
  resolution: '1080p' | '720p' | '540p';
  fps: 60 | 30;
  localStreamUrl: string;
  isPaired?: boolean;
  pairedAt?: string | null;
  consoleName?: string;
}

export interface CustomGlossaryEntry {
  term: string;
  translation: string;
}

export interface PairedTvState {
  connected: boolean;
  roomCode: string | null;
  tvConnected: boolean;
  phoneConnected: boolean;
  error: string | null;
}

export interface SyncedSubtitlePayload {
  speaker: string;
  rawText: string;
  filteredArabic: string;
  dialect: DialectId;
  profanityMode: ProfanityFilterMode;
  timestamp: string;
}

export interface SyncedShieldPayload {
  hidden: boolean;
  coverMode: ShieldCoverMode;
  coverUrl: string | null;
  audioLevel: 'normal' | 'soft' | 'muted';
}

export type TvSubtitleFontScale = 'large' | 'xlarge' | 'giant';
export type TvSubtitlePosition = 'bottom' | 'center' | 'top';
export type TvSubtitleBgStyle = 'transparent' | 'translucent' | 'bar' | 'chroma';

export interface TvSubtitleStyle {
  fontScale: TvSubtitleFontScale;
  position: TvSubtitlePosition;
  bgStyle: TvSubtitleBgStyle;
  showOriginal: boolean;
  showMeta: boolean;
}

export interface HajbSettings {
  timedPresets: number[];
  sessionProfile: SessionProfile;
  emergencyAudioBehavior: EmergencyAudioBehavior;
  hapticFeedback: boolean;
  keyboardShortcut: boolean;
  showTvOverlayHint: boolean;
  coverMode: ShieldCoverMode;
  selectedPresetId: string;
  customCoverImage: CustomShieldImage | null;
  subtitlesEnabled: boolean;
  aiLiveTranslationEnabled: boolean;
  profanityMode: ProfanityFilterMode;
  customFunnyWords: string[];
  customBlockedWords: string[];
  // Yalla Arabi localization & console fields
  activeDialect: DialectId;
  installedPacks: DialectId[];
  activeConsole: ConsolePlatform;
  remotePlaySetup: Record<ConsolePlatform, RemotePlayChecklist>;
  remotePlayConfig: Record<ConsolePlatform, BuiltInRemotePlayConfig>;
  tvSubtitleStyle: TvSubtitleStyle;
  controllerShieldCombo: ControllerShieldCombo;
  activeGameGlossary: GameGlossaryId;
  customGlossary: CustomGlossaryEntry[];
  roiTopPercent: number;
  roiHeightPercent: number;
  ocrIntervalMs: number;
}

export interface HajbAppState {
  devices: TvDevice[];
  activeDeviceId: string;
  history: BlackoutEvent[];
  settings: HajbSettings;
}
