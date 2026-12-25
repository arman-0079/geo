export type ThemeMode = 'dark' | 'light' | 'system';

export type SpaceStatus = 'active' | 'paused' | 'archived';

export type SpaceAccentColor = 'blue' | 'violet' | 'emerald' | 'amber' | 'cyan' | 'rose';

export type SpaceIconName =
  | 'globe'
  | 'briefcase'
  | 'gamepad'
  | 'shield'
  | 'user'
  | 'compass'
  | 'code'
  | 'music'
  | 'layers'
  | 'lock'
  | 'sparkles'
  | 'book';

export type AppCategory =
  | 'Productivity'
  | 'Communication'
  | 'Entertainment'
  | 'Social'
  | 'Gaming'
  | 'Privacy'
  | 'Custom';

export type PageRoute =
  | 'overview'
  | 'browser'
  | 'spaces'
  | 'space-detail'
  | 'apps'
  | 'region'
  | 'network'
  | 'security'
  | 'storage'
  | 'settings';

export interface VirtualGPS {
  latitude: number;
  longitude: number;
  city: string;
  label: string;
}

export interface PinLockConfig {
  enabled: boolean;
  saltHex: string;
  hashHex: string;
  iterations: number;
  failedAttempts: number;
  lockedUntil: number | null;
  updatedAt: number;
}

export interface Space {
  id: string;
  name: string;
  description: string;
  icon: SpaceIconName;
  accentColor: SpaceAccentColor;
  countryName: string;
  isoCode: string;
  flag: string;
  language: string;
  locale: string;
  timeZone: string;
  dateFormat: string;
  numberFormat: string;
  currencyCode: string;
  virtualGps: VirtualGPS;
  storageQuotaMB: number;
  cacheBytesEstimate: number;
  status: SpaceStatus;
  assignedVpnProfileId?: string | null;
  lock: PinLockConfig | null;
  templateId?: string;
  createdAt: number;
  updatedAt: number;
  lastAccessedAt: number;
}

export interface AppItem {
  id: string;
  spaceId: string;
  catalogId?: string;
  name: string;
  url: string;
  description: string;
  category: AppCategory;
  icon: string;
  accentColor: SpaceAccentColor;
  pinnedToDock: boolean;
  isFavorite: boolean;
  order: number;
  embedLikely: boolean;
  createdAt: number;
  updatedAt: number;
  lastOpenedAt: number | null;
}

export interface AppSlot {
  id: string;
  spaceId: string;
  appId: string;
  slotNumber: 1 | 2 | 3;
  label: string;
  icon: string;
  enabled: boolean;
  customUrlOverride?: string;
  permissions: {
    allowEmbedAttempt: boolean;
    openInNewTabPreferred: boolean;
    confirmExternalNavigation: boolean;
  };
  notes: string;
  cacheMetadataBytes: number;
  lastOpenedAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface SpaceNote {
  id: string;
  spaceId: string;
  title: string;
  content: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

export type ActivityType =
  | 'space_created'
  | 'space_renamed'
  | 'space_updated'
  | 'space_duplicated'
  | 'space_paused'
  | 'space_resumed'
  | 'space_archived'
  | 'space_deleted'
  | 'space_locked'
  | 'space_unlocked'
  | 'space_reset'
  | 'app_added'
  | 'app_updated'
  | 'app_removed'
  | 'app_opened'
  | 'slot_created'
  | 'slot_updated'
  | 'slot_deleted'
  | 'region_changed'
  | 'backup_created'
  | 'backup_restored'
  | 'vpn_imported'
  | 'vpn_deleted'
  | 'security_updated'
  | 'storage_cleared'
  | 'note_saved';

export interface ActivityLog {
  id: string;
  spaceId: string | null;
  spaceName?: string;
  type: ActivityType;
  title: string;
  detail: string;
  severity: 'info' | 'warning' | 'security' | 'success';
  timestamp: number;
}

export interface RegionProfile {
  id: string;
  name: string;
  isoCode: string;
  countryName: string;
  flag: string;
  language: string;
  locale: string;
  timeZone: string;
  dateFormat: string;
  numberFormat: string;
  currencyCode: string;
  virtualGps: VirtualGPS;
  isFavorite: boolean;
  createdAt: number;
}

export interface WireGuardPeer {
  publicKey: string;
  hasPresharedKey: boolean;
  allowedIPs: string[];
  endpoint?: string;
  persistentKeepalive?: number;
}

export interface WireGuardSummary {
  address: string[];
  dns: string[];
  mtu?: number;
  listenPort?: number;
  hasPrivateKey: boolean;
  peers: WireGuardPeer[];
}

export interface OpenVPNSummary {
  client: boolean;
  dev?: string;
  proto?: string;
  remotes: Array<{ host: string; port?: string; proto?: string }>;
  resolvRetry?: string;
  nobind: boolean;
  persistKey: boolean;
  persistTun: boolean;
  cipher?: string;
  auth?: string;
  authUserPass: boolean;
  hasCa: boolean;
  hasCert: boolean;
  hasKey: boolean;
  hasTlsAuth: boolean;
  inlineBlocks: string[];
}

export interface VPNProfile {
  id: string;
  name: string;
  format: 'wireguard' | 'openvpn';
  fileName: string;
  regionIsoCode?: string;
  serverSummary: string;
  redactedConfig: string;
  /** Stored locally in IndexedDB so user can export back to a compatible client; never logged or displayed unmasked. */
  rawConfig: string;
  wireGuard?: WireGuardSummary;
  openVPN?: OpenVPNSummary;
  warnings: string[];
  createdAt: number;
  updatedAt: number;
}

export interface NetworkEndpoint {
  id: string;
  label: string;
  url: string;
  createdAt: number;
}

export type DiagnosticOutcome =
  | 'success'
  | 'http_error'
  | 'timeout'
  | 'cors_or_network'
  | 'aborted'
  | 'invalid_url';

export interface NetworkTestResult {
  id: string;
  endpointId?: string;
  label: string;
  url: string;
  outcome: DiagnosticOutcome;
  statusCode?: number;
  statusText?: string;
  durationMs: number;
  message: string;
  timestamp: number;
}

export interface AppPreferences {
  id: 'default';
  theme: ThemeMode;
  accentColor: SpaceAccentColor;
  reduceMotion: boolean;
  compactMode: boolean;
  defaultCountryIso: string;
  defaultIcon: SpaceIconName;
  defaultOpenBehavior: 'window' | 'new_tab';
  profileName: string;
  profileEmail: string;
  autoLockMinutes: number; // 0 = disabled
  globalPin: PinLockConfig | null;
  favoriteCountries: string[];
  sidebarCollapsed: boolean;
  onboardingCompleted: boolean;
  updatedAt: number;
}

export interface BackupMetadataRecord {
  id: string;
  fileName: string;
  encrypted: boolean;
  sizeBytes: number;
  spaceCount: number;
  appCount: number;
  includeVpnRaw: boolean;
  createdAt: number;
}

export interface BackupPayload {
  schemaVersion: 1;
  app: 'GEO SPACE';
  exportedAt: number;
  includesVpnRaw: boolean;
  data: {
    spaces: Space[];
    apps: AppItem[];
    appSlots: AppSlot[];
    notes: SpaceNote[];
    activities: ActivityLog[];
    regionProfiles: RegionProfile[];
    networkEndpoints: NetworkEndpoint[];
    vpnProfiles: VPNProfile[];
    preferences?: AppPreferences;
  };
}

export interface EncryptedBackupEnvelope {
  format: 'geo-space-encrypted-backup';
  schemaVersion: 1;
  kdf: 'PBKDF2-SHA256';
  iterations: number;
  cipher: 'AES-256-GCM';
  salt: string; // base64
  iv: string; // base64
  ciphertext: string; // base64
  exportedAt: number;
  summary: {
    spaceCount: number;
    appCount: number;
    includesVpnRaw: boolean;
  };
}

export interface CityPreset {
  name: string;
  latitude: number;
  longitude: number;
}

export interface CountryDefinition {
  name: string;
  flag: string;
  isoCode: string;
  regionGroup: 'Asia-Pacific' | 'North America' | 'Europe' | 'Latin America' | 'Middle East';
  defaultLanguage: string;
  locale: string;
  timeZones: string[];
  defaultTimeZone: string;
  dateFormat: string;
  numberFormat: string;
  currencyCode: string;
  coordinates: {
    latitude: number;
    longitude: number;
    city: string;
  };
  cities: CityPreset[];
}

export interface CatalogAppDefinition {
  id: string;
  name: string;
  url: string;
  description: string;
  category: AppCategory;
  icon: string;
  accentColor: SpaceAccentColor;
  embedLikely: boolean;
}

export interface StarterTemplate {
  id: string;
  name: string;
  description: string;
  icon: SpaceIconName;
  accentColor: SpaceAccentColor;
  countryIso: string;
  locale: string;
  appCatalogIds: string[];
}

export interface ActiveWindowState {
  spaceId: string;
  appId?: string;
  slotId?: string;
  customUrl?: string;
  autoEmbed?: boolean;
}
