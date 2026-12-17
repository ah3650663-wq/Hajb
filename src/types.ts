export type ConnectionMode = 'simulator' | 'direct_ws' | 'local_bridge';

export type TvPlatform = 'lg_webos' | 'android_overlay' | 'cast';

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
  signalStrength: 'قوي جداً' | 'ممتاز' | 'جيد';
  supportsZeroCut: boolean;
  supportsOverlayImage: boolean;
  supportsLiveSubtitles: boolean;
  source: 'lan_ssdp' | 'preview_nearby';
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
  translationSource?: 'gemini' | 'local';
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
}

export interface HajbAppState {
  devices: TvDevice[];
  activeDeviceId: string;
  history: BlackoutEvent[];
  settings: HajbSettings;
}
