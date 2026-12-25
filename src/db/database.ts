import Dexie, { Table } from 'dexie';
import {
  ActivityLog,
  AppItem,
  AppPreferences,
  AppSlot,
  BackupMetadataRecord,
  BackupPayload,
  NetworkEndpoint,
  NetworkTestResult,
  RegionProfile,
  Space,
  SpaceNote,
  VPNProfile,
} from '../types/geospace';

export const DEFAULT_PREFERENCES: AppPreferences = {
  id: 'default',
  theme: 'dark',
  accentColor: 'blue',
  reduceMotion: false,
  compactMode: false,
  defaultCountryIso: 'IN',
  defaultIcon: 'globe',
  defaultOpenBehavior: 'window',
  profileName: 'Local Workspace',
  profileEmail: 'stored-locally',
  autoLockMinutes: 0,
  globalPin: null,
  favoriteCountries: ['IN', 'US', 'JP', 'CH'],
  sidebarCollapsed: false,
  onboardingCompleted: false,
  updatedAt: Date.now(),
};

export const DEFAULT_ENDPOINTS: NetworkEndpoint[] = [
  { id: 'ep_httpbin', label: 'httpbin.org (CORS JSON)', url: 'https://httpbin.org/get', createdAt: Date.now() },
  { id: 'ep_github', label: 'GitHub API Status', url: 'https://api.github.com/zen', createdAt: Date.now() },
  { id: 'ep_cloudflare', label: 'Cloudflare Trace', url: 'https://1.1.1.1/cdn-cgi/trace', createdAt: Date.now() },
];

export class GeoSpaceDatabase extends Dexie {
  spaces!: Table<Space, string>;
  apps!: Table<AppItem, string>;
  appSlots!: Table<AppSlot, string>;
  notes!: Table<SpaceNote, string>;
  activities!: Table<ActivityLog, string>;
  regionProfiles!: Table<RegionProfile, string>;
  networkEndpoints!: Table<NetworkEndpoint, string>;
  networkTests!: Table<NetworkTestResult, string>;
  vpnProfiles!: Table<VPNProfile, string>;
  preferences!: Table<AppPreferences, string>;
  backupMetadata!: Table<BackupMetadataRecord, string>;

  constructor() {
    super('GeoSpaceDB');

    this.version(1).stores({
      spaces: 'id, name, status, isoCode, createdAt, lastAccessedAt',
      apps: 'id, spaceId, category, name, order, isFavorite, pinnedToDock',
      appSlots: 'id, spaceId, appId, slotNumber, enabled',
      notes: 'id, spaceId, pinned, updatedAt',
      activities: 'id, spaceId, type, timestamp',
      regionProfiles: 'id, isoCode, isFavorite, createdAt',
      networkEndpoints: 'id, createdAt',
      networkTests: 'id, outcome, timestamp',
      vpnProfiles: 'id, format, createdAt',
      preferences: 'id',
      backupMetadata: 'id, createdAt',
    });
  }
}

export const db = new GeoSpaceDatabase();

export async function estimateBrowserStorage(): Promise<{
  usageBytes: number;
  quotaBytes: number;
  supported: boolean;
}> {
  if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.estimate === 'function') {
    try {
      const est = await navigator.storage.estimate();
      return {
        usageBytes: est.usage ?? 0,
        quotaBytes: est.quota ?? 0,
        supported: true,
      };
    } catch {
      return { usageBytes: 0, quotaBytes: 0, supported: false };
    }
  }
  return { usageBytes: 0, quotaBytes: 0, supported: false };
}

export function estimateJsonBytes(value: unknown): number {
  try {
    return new Blob([JSON.stringify(value)]).size;
  } catch {
    return 0;
  }
}

export async function buildBackupPayload(options: {
  includeVpnRaw: boolean;
  includePreferences: boolean;
  spaceIds?: string[];
}): Promise<BackupPayload> {
  const { includeVpnRaw, includePreferences, spaceIds } = options;
  const allSpaces = await db.spaces.toArray();
  const spaces = spaceIds
    ? allSpaces.filter((s) => spaceIds.includes(s.id))
    : allSpaces;
  const allowedSpaceIds = new Set(spaces.map((s) => s.id));

  const apps = (await db.apps.toArray()).filter((a) => allowedSpaceIds.has(a.spaceId));
  const appSlots = (await db.appSlots.toArray()).filter((sl) => allowedSpaceIds.has(sl.spaceId));
  const notes = (await db.notes.toArray()).filter((n) => allowedSpaceIds.has(n.spaceId));
  const activities = (await db.activities.toArray()).filter(
    (act) => !spaceIds || (act.spaceId && allowedSpaceIds.has(act.spaceId))
  );
  const regionProfiles = spaceIds ? [] : await db.regionProfiles.toArray();
  const networkEndpoints = spaceIds ? [] : await db.networkEndpoints.toArray();
  const rawVpn = spaceIds ? [] : await db.vpnProfiles.toArray();
  const vpnProfiles = rawVpn.map((p) =>
    includeVpnRaw ? p : { ...p, rawConfig: '' }
  );
  const preferences =
    includePreferences && !spaceIds ? (await db.preferences.get('default')) ?? DEFAULT_PREFERENCES : undefined;

  return {
    schemaVersion: 1,
    app: 'GEO SPACE',
    exportedAt: Date.now(),
    includesVpnRaw: includeVpnRaw,
    data: {
      spaces,
      apps,
      appSlots,
      notes,
      activities,
      regionProfiles,
      networkEndpoints,
      vpnProfiles,
      preferences,
    },
  };
}

export async function restoreBackupPayload(
  payload: BackupPayload,
  mode: 'merge' | 'replace'
): Promise<{
  spacesRestored: number;
  appsRestored: number;
  slotsRestored: number;
  notesRestored: number;
  vpnRestored: number;
}> {
  if (!payload || payload.app !== 'GEO SPACE' || payload.schemaVersion !== 1 || !payload.data) {
    throw new Error('Unsupported or invalid GEO SPACE backup schema.');
  }

  const d = payload.data;
  const spaces = Array.isArray(d.spaces) ? d.spaces : [];
  const apps = Array.isArray(d.apps) ? d.apps : [];
  const appSlots = Array.isArray(d.appSlots) ? d.appSlots : [];
  const notes = Array.isArray(d.notes) ? d.notes : [];
  const activities = Array.isArray(d.activities) ? d.activities : [];
  const regionProfiles = Array.isArray(d.regionProfiles) ? d.regionProfiles : [];
  const networkEndpoints = Array.isArray(d.networkEndpoints) ? d.networkEndpoints : [];
  const vpnProfiles = Array.isArray(d.vpnProfiles) ? d.vpnProfiles : [];

  await db.transaction(
    'rw',
    [
      db.spaces,
      db.apps,
      db.appSlots,
      db.notes,
      db.activities,
      db.regionProfiles,
      db.networkEndpoints,
      db.vpnProfiles,
      db.preferences,
    ],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.spaces.clear(),
          db.apps.clear(),
          db.appSlots.clear(),
          db.notes.clear(),
          db.activities.clear(),
          db.regionProfiles.clear(),
          db.networkEndpoints.clear(),
          db.vpnProfiles.clear(),
        ]);
      }

      if (spaces.length) await db.spaces.bulkPut(spaces);
      if (apps.length) await db.apps.bulkPut(apps);
      if (appSlots.length) await db.appSlots.bulkPut(appSlots);
      if (notes.length) await db.notes.bulkPut(notes);
      if (activities.length) await db.activities.bulkPut(activities);
      if (regionProfiles.length) await db.regionProfiles.bulkPut(regionProfiles);
      if (networkEndpoints.length) await db.networkEndpoints.bulkPut(networkEndpoints);
      if (vpnProfiles.length) await db.vpnProfiles.bulkPut(vpnProfiles);
      if (d.preferences && mode === 'replace') {
        await db.preferences.put({ ...DEFAULT_PREFERENCES, ...d.preferences, id: 'default' });
      }
    }
  );

  return {
    spacesRestored: spaces.length,
    appsRestored: apps.length,
    slotsRestored: appSlots.length,
    notesRestored: notes.length,
    vpnRestored: vpnProfiles.length,
  };
}
