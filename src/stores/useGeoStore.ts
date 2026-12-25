import { create } from 'zustand';
import {
  ActiveWindowState,
  ActivityLog,
  ActivityType,
  AppCategory,
  AppItem,
  AppPreferences,
  AppSlot,
  BackupMetadataRecord,
  NetworkEndpoint,
  NetworkTestResult,
  PageRoute,
  PinLockConfig,
  RegionProfile,
  Space,
  SpaceAccentColor,
  SpaceIconName,
  SpaceNote,
  SpaceStatus,
  ThemeMode,
  VPNProfile,
  VirtualGPS,
} from '../types/geospace';
import { DEFAULT_ENDPOINTS, DEFAULT_PREFERENCES, db } from '../db/database';
import { getCountryByIso } from '../data/countries';
import { getCatalogAppById } from '../data/catalogApps';
import {
  MAX_PIN_ATTEMPTS,
  PIN_LOCKOUT_MS,
  createPinLockConfig,
  generateId,
  verifyPinAgainstConfig,
} from '../lib/crypto';
import { validateHttpsUrl } from '../lib/validation';

export interface ToastMessage {
  id: string;
  title: string;
  description?: string;
  variant: 'info' | 'success' | 'warning' | 'error';
}

interface GeoStoreState {
  hydrated: boolean;
  loading: boolean;
  error: string | null;

  // Navigation & UI
  route: PageRoute;
  activeSpaceId: string | null;
  activeWindow: ActiveWindowState | null;
  globalUnlocked: boolean;
  unlockedSpaceIds: Record<string, boolean>;
  commandPaletteOpen: boolean;
  createWizardOpen: boolean;
  wizardPresetTemplateId: string | null;
  mobileDrawerOpen: boolean;
  toasts: ToastMessage[];

  // Persisted data mirrors
  spaces: Space[];
  apps: AppItem[];
  appSlots: AppSlot[];
  notes: SpaceNote[];
  activities: ActivityLog[];
  regionProfiles: RegionProfile[];
  networkEndpoints: NetworkEndpoint[];
  networkTests: NetworkTestResult[];
  vpnProfiles: VPNProfile[];
  backupMetadata: BackupMetadataRecord[];
  preferences: AppPreferences;

  // Lifecycle
  hydrate: () => Promise<void>;
  navigate: (route: PageRoute, spaceId?: string | null) => void;
  setCommandPaletteOpen: (open: boolean) => void;
  openCreateWizard: (templateId?: string | null) => void;
  closeCreateWizard: () => void;
  setMobileDrawerOpen: (open: boolean) => void;
  pushToast: (toast: Omit<ToastMessage, 'id'>) => void;
  dismissToast: (id: string) => void;

  // Activity
  logActivity: (entry: {
    spaceId: string | null;
    spaceName?: string;
    type: ActivityType;
    title: string;
    detail: string;
    severity?: ActivityLog['severity'];
  }) => Promise<void>;

  // Preferences / Theme
  updatePreferences: (patch: Partial<AppPreferences>) => Promise<void>;
  setTheme: (theme: ThemeMode) => Promise<void>;
  toggleFavoriteCountry: (isoCode: string) => Promise<void>;

  // Spaces
  createSpace: (input: {
    name: string;
    description?: string;
    icon: SpaceIconName;
    accentColor: SpaceAccentColor;
    isoCode: string;
    locale?: string;
    timeZone?: string;
    virtualGps?: VirtualGPS;
    appCatalogIds?: string[];
    templateId?: string;
    pin?: string;
  }) => Promise<Space>;
  updateSpace: (id: string, patch: Partial<Space>, logReason?: string) => Promise<void>;
  duplicateSpace: (id: string, includeNotes?: boolean) => Promise<Space | null>;
  setSpaceStatus: (id: string, status: SpaceStatus) => Promise<void>;
  resetSpace: (id: string) => Promise<void>;
  clearSpaceCache: (id: string) => Promise<void>;
  deleteSpace: (id: string) => Promise<void>;

  // Space PIN locking
  setSpacePin: (spaceId: string, pin: string) => Promise<void>;
  removeSpacePin: (spaceId: string) => Promise<void>;
  verifyAndUnlockSpace: (spaceId: string, pin: string) => Promise<{ ok: boolean; message: string }>;
  lockSpaceSession: (spaceId: string) => void;
  lockAllSpaces: () => void;

  // Global App PIN
  setGlobalPin: (pin: string) => Promise<void>;
  removeGlobalPin: () => Promise<void>;
  verifyAndUnlockGlobal: (pin: string) => Promise<{ ok: boolean; message: string }>;
  lockGlobalApp: () => void;

  // Apps
  addAppToSpace: (input: {
    spaceId: string;
    catalogId?: string;
    name: string;
    url: string;
    description?: string;
    category: AppCategory;
    icon: string;
    accentColor: SpaceAccentColor;
    pinnedToDock?: boolean;
  }) => Promise<AppItem>;
  updateApp: (appId: string, patch: Partial<AppItem>) => Promise<void>;
  removeApp: (appId: string) => Promise<void>;
  reorderApps: (spaceId: string, orderedIds: string[]) => Promise<void>;
  openAppWindow: (spaceId: string, appId: string, slotId?: string, autoEmbed?: boolean) => Promise<void>;
  openCustomUrlWindow: (spaceId: string, url: string, autoEmbed?: boolean) => Promise<void>;
  switchActiveWindowSpace: (targetSpaceId: string) => void;
  closeAppWindow: () => void;
  recordExternalLaunch: (spaceId: string, appId?: string, slotId?: string, customUrl?: string) => Promise<void>;

  // Dual App Slots
  createAppSlot: (appId: string, slotNumber: 2 | 3, label?: string) => Promise<AppSlot | null>;
  updateAppSlot: (slotId: string, patch: Partial<AppSlot>) => Promise<void>;
  resetAppSlotMetadata: (slotId: string) => Promise<void>;
  deleteAppSlot: (slotId: string) => Promise<void>;

  // Notes
  createNote: (spaceId: string, title?: string, content?: string) => Promise<SpaceNote>;
  updateNote: (noteId: string, patch: Partial<SpaceNote>) => Promise<void>;
  deleteNote: (noteId: string) => Promise<void>;

  // Region Profiles
  saveRegionProfile: (profile: Omit<RegionProfile, 'id' | 'createdAt'>) => Promise<RegionProfile>;
  deleteRegionProfile: (id: string) => Promise<void>;
  applyRegionToSpace: (spaceId: string, isoCode: string, overrides?: Partial<Pick<Space, 'locale' | 'timeZone' | 'virtualGps'>>) => Promise<void>;

  // VPN Profiles
  importVpnProfile: (profile: Omit<VPNProfile, 'id' | 'createdAt' | 'updatedAt'>) => Promise<VPNProfile>;
  updateVpnProfile: (id: string, patch: Partial<Pick<VPNProfile, 'name' | 'regionIsoCode'>>) => Promise<void>;
  assignVpnToSpace: (spaceId: string, vpnProfileId: string | null) => Promise<void>;
  deleteVpnProfile: (id: string) => Promise<void>;

  // Network Endpoints & Diagnostics
  addNetworkEndpoint: (label: string, url: string) => Promise<NetworkEndpoint>;
  deleteNetworkEndpoint: (id: string) => Promise<void>;
  saveNetworkTestResult: (result: NetworkTestResult) => Promise<void>;
  clearNetworkTestHistory: () => Promise<void>;

  // Backups & Storage
  recordBackupMetadata: (meta: Omit<BackupMetadataRecord, 'id' | 'createdAt'>) => Promise<void>;
  clearActivityLogs: (spaceId?: string) => Promise<void>;
  wipeAllData: () => Promise<void>;
  reloadFromDb: () => Promise<void>;
}

const LOCAL_PREF_KEY = 'geospace_theme_hint';

function applyThemeToDocument(theme: ThemeMode, reduceMotion: boolean) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const prefersDark =
    typeof window !== 'undefined' &&
    window.matchMedia &&
    window.matchMedia('(prefers-color-scheme: dark)').matches;
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', isDark);
  root.classList.toggle('reduce-motion', reduceMotion);
  try {
    localStorage.setItem(LOCAL_PREF_KEY, theme);
  } catch {
    // ignore storage errors
  }
}

export const useGeoStore = create<GeoStoreState>((set, get) => ({
  hydrated: false,
  loading: true,
  error: null,

  route: 'overview',
  activeSpaceId: null,
  activeWindow: null,
  globalUnlocked: true,
  unlockedSpaceIds: {},
  commandPaletteOpen: false,
  createWizardOpen: false,
  wizardPresetTemplateId: null,
  mobileDrawerOpen: false,
  toasts: [],

  spaces: [],
  apps: [],
  appSlots: [],
  notes: [],
  activities: [],
  regionProfiles: [],
  networkEndpoints: [],
  networkTests: [],
  vpnProfiles: [],
  backupMetadata: [],
  preferences: DEFAULT_PREFERENCES,

  hydrate: async () => {
    try {
      set({ loading: true, error: null });
      let prefs = await db.preferences.get('default');
      if (!prefs) {
        prefs = { ...DEFAULT_PREFERENCES, updatedAt: Date.now() };
        await db.preferences.put(prefs);
      }

      const existingEndpoints = await db.networkEndpoints.count();
      if (existingEndpoints === 0) {
        await db.networkEndpoints.bulkPut(DEFAULT_ENDPOINTS);
      }

      await get().reloadFromDb();
      applyThemeToDocument(prefs.theme, prefs.reduceMotion);

      set({
        hydrated: true,
        loading: false,
        globalUnlocked: !(prefs.globalPin && prefs.globalPin.enabled),
      });
    } catch (err) {
      set({
        hydrated: true,
        loading: false,
        error: err instanceof Error ? err.message : 'Failed to initialize IndexedDB storage.',
      });
    }
  },

  reloadFromDb: async () => {
    const [
      spaces,
      apps,
      appSlots,
      notes,
      activities,
      regionProfiles,
      networkEndpoints,
      networkTests,
      vpnProfiles,
      backupMetadata,
      prefs,
    ] = await Promise.all([
      db.spaces.orderBy('lastAccessedAt').reverse().toArray(),
      db.apps.orderBy('order').toArray(),
      db.appSlots.toArray(),
      db.notes.orderBy('updatedAt').reverse().toArray(),
      db.activities.orderBy('timestamp').reverse().limit(250).toArray(),
      db.regionProfiles.orderBy('createdAt').reverse().toArray(),
      db.networkEndpoints.orderBy('createdAt').toArray(),
      db.networkTests.orderBy('timestamp').reverse().limit(50).toArray(),
      db.vpnProfiles.orderBy('createdAt').reverse().toArray(),
      db.backupMetadata.orderBy('createdAt').reverse().limit(30).toArray(),
      db.preferences.get('default'),
    ]);

    const preferences = prefs ?? DEFAULT_PREFERENCES;
    applyThemeToDocument(preferences.theme, preferences.reduceMotion);

    set({
      spaces,
      apps,
      appSlots,
      notes,
      activities,
      regionProfiles,
      networkEndpoints,
      networkTests,
      vpnProfiles,
      backupMetadata,
      preferences,
    });
  },

  navigate: (route, spaceId) => {
    set((state) => ({
      route,
      activeSpaceId: spaceId !== undefined ? spaceId : state.activeSpaceId,
      mobileDrawerOpen: false,
    }));
    if (route === 'space-detail' && spaceId) {
      const space = get().spaces.find((s) => s.id === spaceId);
      if (space) {
        const now = Date.now();
        void db.spaces.update(spaceId, { lastAccessedAt: now }).then(() => {
          set((s) => ({
            spaces: s.spaces.map((sp) => (sp.id === spaceId ? { ...sp, lastAccessedAt: now } : sp)),
          }));
        });
      }
    }
  },

  setCommandPaletteOpen: (open) => set({ commandPaletteOpen: open }),
  openCreateWizard: (templateId = null) =>
    set({ createWizardOpen: true, wizardPresetTemplateId: templateId }),
  closeCreateWizard: () =>
    set({ createWizardOpen: false, wizardPresetTemplateId: null }),
  setMobileDrawerOpen: (open) => set({ mobileDrawerOpen: open }),

  pushToast: (toast) => {
    const id = generateId('toast');
    set((s) => ({ toasts: [...s.toasts.slice(-3), { ...toast, id }] }));
    setTimeout(() => {
      get().dismissToast(id);
    }, 4200);
  },

  dismissToast: (id) =>
    set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),

  logActivity: async (entry) => {
    const record: ActivityLog = {
      id: generateId('act'),
      spaceId: entry.spaceId,
      spaceName: entry.spaceName,
      type: entry.type,
      title: entry.title,
      detail: entry.detail,
      severity: entry.severity ?? 'info',
      timestamp: Date.now(),
    };
    await db.activities.put(record);
    set((s) => ({ activities: [record, ...s.activities].slice(0, 250) }));
  },

  updatePreferences: async (patch) => {
    const current = get().preferences;
    const next: AppPreferences = {
      ...current,
      ...patch,
      id: 'default',
      updatedAt: Date.now(),
    };
    await db.preferences.put(next);
    applyThemeToDocument(next.theme, next.reduceMotion);
    set({ preferences: next });
  },

  setTheme: async (theme) => {
    await get().updatePreferences({ theme });
  },

  toggleFavoriteCountry: async (isoCode) => {
    const current = get().preferences.favoriteCountries;
    const upper = isoCode.toUpperCase();
    const exists = current.includes(upper);
    const next = exists ? current.filter((c) => c !== upper) : [...current, upper];
    await get().updatePreferences({ favoriteCountries: next });
  },

  createSpace: async (input) => {
    const now = Date.now();
    const country = getCountryByIso(input.isoCode);
    const spaceId = generateId('spc');
    const lockConfig: PinLockConfig | null =
      input.pin && /^\d{4,8}$/.test(input.pin)
        ? await createPinLockConfig(input.pin)
        : null;

    const space: Space = {
      id: spaceId,
      name: input.name.trim() || 'Untitled Space',
      description: (input.description ?? '').trim(),
      icon: input.icon,
      accentColor: input.accentColor,
      countryName: country.name,
      isoCode: country.isoCode,
      flag: country.flag,
      language: country.defaultLanguage,
      locale: input.locale || country.locale,
      timeZone: input.timeZone || country.defaultTimeZone,
      dateFormat: country.dateFormat,
      numberFormat: country.numberFormat,
      currencyCode: country.currencyCode,
      virtualGps: input.virtualGps ?? {
        latitude: country.coordinates.latitude,
        longitude: country.coordinates.longitude,
        city: country.coordinates.city,
        label: `${country.coordinates.city}, ${country.name}`,
      },
      storageQuotaMB: 50,
      cacheBytesEstimate: 0,
      status: 'active',
      lock: lockConfig,
      templateId: input.templateId,
      createdAt: now,
      updatedAt: now,
      lastAccessedAt: now,
    };

    const appItems: AppItem[] = [];
    const appSlots: AppSlot[] = [];

    (input.appCatalogIds ?? []).forEach((catalogId, idx) => {
      const cat = getCatalogAppById(catalogId);
      if (!cat) return;
      const appId = generateId('app');
      appItems.push({
        id: appId,
        spaceId,
        catalogId: cat.id,
        name: cat.name,
        url: cat.url,
        description: cat.description,
        category: cat.category,
        icon: cat.icon,
        accentColor: cat.accentColor,
        pinnedToDock: idx < 4,
        isFavorite: idx === 0,
        order: idx,
        embedLikely: cat.embedLikely,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: null,
      });
      appSlots.push({
        id: generateId('slt'),
        spaceId,
        appId,
        slotNumber: 1,
        label: 'Primary',
        icon: cat.icon,
        enabled: true,
        permissions: {
          allowEmbedAttempt: false,
          openInNewTabPreferred: true,
          confirmExternalNavigation: false,
        },
        notes: '',
        cacheMetadataBytes: 0,
        lastOpenedAt: null,
        createdAt: now,
        updatedAt: now,
      });
    });

    await db.transaction('rw', [db.spaces, db.apps, db.appSlots], async () => {
      await db.spaces.put(space);
      if (appItems.length) await db.apps.bulkPut(appItems);
      if (appSlots.length) await db.appSlots.bulkPut(appSlots);
    });

    set((s) => ({
      spaces: [space, ...s.spaces],
      apps: [...s.apps, ...appItems],
      appSlots: [...s.appSlots, ...appSlots],
      unlockedSpaceIds: lockConfig
        ? { ...s.unlockedSpaceIds, [spaceId]: true }
        : s.unlockedSpaceIds,
    }));

    if (!get().preferences.onboardingCompleted) {
      await get().updatePreferences({ onboardingCompleted: true });
    }

    await get().logActivity({
      spaceId,
      spaceName: space.name,
      type: 'space_created',
      title: `Created space "${space.name}"`,
      detail: `${space.countryName} · ${appItems.length} starter apps${lockConfig ? ' · PIN enabled' : ''}`,
      severity: 'success',
    });

    get().pushToast({
      title: `Space "${space.name}" created`,
      description: `${space.flag} ${space.countryName} with ${appItems.length} apps`,
      variant: 'success',
    });

    return space;
  },

  updateSpace: async (id, patch, logReason) => {
    const existing = get().spaces.find((s) => s.id === id);
    if (!existing) return;
    const updated: Space = { ...existing, ...patch, updatedAt: Date.now() };
    await db.spaces.put(updated);
    set((s) => ({ spaces: s.spaces.map((sp) => (sp.id === id ? updated : sp)) }));

    if (patch.name && patch.name !== existing.name) {
      await get().logActivity({
        spaceId: id,
        spaceName: updated.name,
        type: 'space_renamed',
        title: `Renamed space to "${updated.name}"`,
        detail: `Previously "${existing.name}"`,
      });
    } else if (logReason) {
      await get().logActivity({
        spaceId: id,
        spaceName: updated.name,
        type: 'space_updated',
        title: `Updated "${updated.name}"`,
        detail: logReason,
      });
    }
  },

  duplicateSpace: async (id, includeNotes = true) => {
    const source = get().spaces.find((s) => s.id === id);
    if (!source) return null;
    const now = Date.now();
    const newSpaceId = generateId('spc');

    const clonedSpace: Space = {
      ...structuredClone(source),
      id: newSpaceId,
      name: `${source.name} Copy`,
      lock: source.lock ? structuredClone(source.lock) : null,
      createdAt: now,
      updatedAt: now,
      lastAccessedAt: now,
    };

    const sourceApps = get().apps.filter((a) => a.spaceId === id);
    const appIdMap = new Map<string, string>();
    const clonedApps: AppItem[] = sourceApps.map((app) => {
      const newAppId = generateId('app');
      appIdMap.set(app.id, newAppId);
      return {
        ...structuredClone(app),
        id: newAppId,
        spaceId: newSpaceId,
        createdAt: now,
        updatedAt: now,
        lastOpenedAt: null,
      };
    });

    const sourceSlots = get().appSlots.filter((sl) => sl.spaceId === id);
    const clonedSlots: AppSlot[] = sourceSlots
      .map((slot): AppSlot | null => {
        const mappedAppId = appIdMap.get(slot.appId);
        if (!mappedAppId) return null;
        return {
          ...structuredClone(slot),
          id: generateId('slt'),
          spaceId: newSpaceId,
          appId: mappedAppId,
          lastOpenedAt: null,
          createdAt: now,
          updatedAt: now,
        };
      })
      .filter((x): x is AppSlot => x !== null);

    const clonedNotes: SpaceNote[] = includeNotes
      ? get()
          .notes.filter((n) => n.spaceId === id)
          .map((note) => ({
            ...structuredClone(note),
            id: generateId('nte'),
            spaceId: newSpaceId,
            createdAt: now,
            updatedAt: now,
          }))
      : [];

    await db.transaction('rw', [db.spaces, db.apps, db.appSlots, db.notes], async () => {
      await db.spaces.put(clonedSpace);
      if (clonedApps.length) await db.apps.bulkPut(clonedApps);
      if (clonedSlots.length) await db.appSlots.bulkPut(clonedSlots);
      if (clonedNotes.length) await db.notes.bulkPut(clonedNotes);
    });

    set((s) => ({
      spaces: [clonedSpace, ...s.spaces],
      apps: [...s.apps, ...clonedApps],
      appSlots: [...s.appSlots, ...clonedSlots],
      notes: [...clonedNotes, ...s.notes],
    }));

    await get().logActivity({
      spaceId: newSpaceId,
      spaceName: clonedSpace.name,
      type: 'space_duplicated',
      title: `Duplicated "${source.name}"`,
      detail: `Created independent copy with ${clonedApps.length} apps and ${clonedSlots.length} slots (third-party sessions are not cloned).`,
      severity: 'info',
    });

    get().pushToast({
      title: `Duplicated "${source.name}"`,
      description: 'Independent configuration created. Website logins are not cloned.',
      variant: 'success',
    });

    return clonedSpace;
  },

  setSpaceStatus: async (id, status) => {
    const existing = get().spaces.find((s) => s.id === id);
    if (!existing) return;
    await get().updateSpace(id, { status });
    const type: ActivityType =
      status === 'paused' ? 'space_paused' : status === 'archived' ? 'space_archived' : 'space_resumed';
    await get().logActivity({
      spaceId: id,
      spaceName: existing.name,
      type,
      title: `${status === 'active' ? 'Resumed' : status === 'paused' ? 'Paused' : 'Archived'} "${existing.name}"`,
      detail: `Space status changed to ${status}.`,
    });
  },

  resetSpace: async (id) => {
    const existing = get().spaces.find((s) => s.id === id);
    if (!existing) return;
    const country = getCountryByIso(existing.isoCode);
    const now = Date.now();
    await db.transaction('rw', [db.apps, db.appSlots, db.notes, db.spaces], async () => {
      await db.apps.where('spaceId').equals(id).delete();
      await db.appSlots.where('spaceId').equals(id).delete();
      await db.notes.where('spaceId').equals(id).delete();
      await db.spaces.update(id, {
        cacheBytesEstimate: 0,
        virtualGps: {
          latitude: country.coordinates.latitude,
          longitude: country.coordinates.longitude,
          city: country.coordinates.city,
          label: `${country.coordinates.city}, ${country.name}`,
        },
        updatedAt: now,
      });
    });

    set((s) => ({
      apps: s.apps.filter((a) => a.spaceId !== id),
      appSlots: s.appSlots.filter((sl) => sl.spaceId !== id),
      notes: s.notes.filter((n) => n.spaceId !== id),
      activeWindow: s.activeWindow?.spaceId === id ? null : s.activeWindow,
      spaces: s.spaces.map((sp) =>
        sp.id === id
          ? {
              ...sp,
              cacheBytesEstimate: 0,
              virtualGps: {
                latitude: country.coordinates.latitude,
                longitude: country.coordinates.longitude,
                city: country.coordinates.city,
                label: `${country.coordinates.city}, ${country.name}`,
              },
              updatedAt: now,
            }
          : sp
      ),
    }));

    await get().logActivity({
      spaceId: id,
      spaceName: existing.name,
      type: 'space_reset',
      title: `Reset "${existing.name}"`,
      detail: 'Cleared apps, slots, notes, and reset virtual GPS to country default.',
      severity: 'warning',
    });

    get().pushToast({ title: `"${existing.name}" reset`, variant: 'info' });
  },

  clearSpaceCache: async (id) => {
    const existing = get().spaces.find((s) => s.id === id);
    if (!existing) return;
    const now = Date.now();
    await db.transaction('rw', [db.spaces, db.appSlots], async () => {
      await db.spaces.update(id, { cacheBytesEstimate: 0, updatedAt: now });
      await db.appSlots.where('spaceId').equals(id).modify({ cacheMetadataBytes: 0, updatedAt: now });
    });

    set((s) => ({
      spaces: s.spaces.map((sp) => (sp.id === id ? { ...sp, cacheBytesEstimate: 0, updatedAt: now } : sp)),
      appSlots: s.appSlots.map((sl) =>
        sl.spaceId === id ? { ...sl, cacheMetadataBytes: 0, updatedAt: now } : sl
      ),
    }));

    await get().logActivity({
      spaceId: id,
      spaceName: existing.name,
      type: 'storage_cleared',
      title: `Cleared metadata cache for "${existing.name}"`,
      detail: 'GEO SPACE local slot metadata cleared. External website cookies remain managed by your browser.',
    });

    get().pushToast({
      title: 'Space metadata cleared',
      description: 'External website cookies and caches cannot be cleared by web apps.',
      variant: 'info',
    });
  },

  deleteSpace: async (id) => {
    const existing = get().spaces.find((s) => s.id === id);
    if (!existing) return;
    await db.transaction('rw', [db.spaces, db.apps, db.appSlots, db.notes], async () => {
      await db.spaces.delete(id);
      await db.apps.where('spaceId').equals(id).delete();
      await db.appSlots.where('spaceId').equals(id).delete();
      await db.notes.where('spaceId').equals(id).delete();
    });

    set((s) => {
      const nextUnlocked = { ...s.unlockedSpaceIds };
      delete nextUnlocked[id];
      return {
        spaces: s.spaces.filter((sp) => sp.id !== id),
        apps: s.apps.filter((a) => a.spaceId !== id),
        appSlots: s.appSlots.filter((sl) => sl.spaceId !== id),
        notes: s.notes.filter((n) => n.spaceId !== id),
        unlockedSpaceIds: nextUnlocked,
        activeSpaceId: s.activeSpaceId === id ? null : s.activeSpaceId,
        activeWindow: s.activeWindow?.spaceId === id ? null : s.activeWindow,
        route: s.route === 'space-detail' && s.activeSpaceId === id ? 'spaces' : s.route,
      };
    });

    await get().logActivity({
      spaceId: null,
      spaceName: existing.name,
      type: 'space_deleted',
      title: `Deleted space "${existing.name}"`,
      detail: 'Removed Space, apps, dual slots, and notes from IndexedDB.',
      severity: 'warning',
    });

    get().pushToast({ title: `Deleted "${existing.name}"`, variant: 'info' });
  },

  setSpacePin: async (spaceId, pin) => {
    const space = get().spaces.find((s) => s.id === spaceId);
    if (!space) return;
    const lock = await createPinLockConfig(pin);
    await get().updateSpace(spaceId, { lock });
    set((s) => ({ unlockedSpaceIds: { ...s.unlockedSpaceIds, [spaceId]: false } }));
    await get().logActivity({
      spaceId,
      spaceName: space.name,
      type: 'space_locked',
      title: `Enabled PIN lock for "${space.name}"`,
      detail: `PBKDF2-SHA256 (${lock.iterations.toLocaleString()} iterations) with unique random salt.`,
      severity: 'security',
    });
    get().pushToast({ title: `PIN lock enabled for "${space.name}"`, variant: 'success' });
  },

  removeSpacePin: async (spaceId) => {
    const space = get().spaces.find((s) => s.id === spaceId);
    if (!space) return;
    await get().updateSpace(spaceId, { lock: null });
    await get().logActivity({
      spaceId,
      spaceName: space.name,
      type: 'security_updated',
      title: `Removed PIN lock from "${space.name}"`,
      detail: 'Space can now be opened without entering a PIN.',
      severity: 'warning',
    });
    get().pushToast({ title: `PIN lock removed from "${space.name}"`, variant: 'info' });
  },

  verifyAndUnlockSpace: async (spaceId, pin) => {
    const space = get().spaces.find((s) => s.id === spaceId);
    if (!space || !space.lock?.enabled) return { ok: true, message: 'Space is not locked.' };

    const result = await verifyPinAgainstConfig(pin, space.lock);
    if (result.ok) {
      const updatedLock: PinLockConfig = { ...space.lock, failedAttempts: 0, lockedUntil: null };
      await get().updateSpace(spaceId, { lock: updatedLock });
      set((s) => ({ unlockedSpaceIds: { ...s.unlockedSpaceIds, [spaceId]: true } }));
      await get().logActivity({
        spaceId,
        spaceName: space.name,
        type: 'space_unlocked',
        title: `Unlocked "${space.name}"`,
        detail: 'PIN verified locally using PBKDF2-SHA256.',
        severity: 'security',
      });
      return { ok: true, message: 'Space unlocked.' };
    }

    if (result.reason === 'locked_out') {
      const secs = Math.ceil((result.remainingMs ?? 0) / 1000);
      return { ok: false, message: `Too many failed attempts. Try again in ${secs}s.` };
    }

    const attempts = space.lock.failedAttempts + 1;
    const lockedUntil = attempts >= MAX_PIN_ATTEMPTS ? Date.now() + PIN_LOCKOUT_MS : null;
    await get().updateSpace(spaceId, {
      lock: { ...space.lock, failedAttempts: attempts >= MAX_PIN_ATTEMPTS ? 0 : attempts, lockedUntil },
    });

    if (lockedUntil) {
      return { ok: false, message: `Too many failed attempts. Locked for 60 seconds.` };
    }
    return {
      ok: false,
      message: `Incorrect PIN. ${MAX_PIN_ATTEMPTS - attempts} attempt(s) remaining.`,
    };
  },

  lockSpaceSession: (spaceId) => {
    set((s) => ({
      unlockedSpaceIds: { ...s.unlockedSpaceIds, [spaceId]: false },
      activeWindow: s.activeWindow?.spaceId === spaceId ? null : s.activeWindow,
    }));
  },

  lockAllSpaces: () => {
    const hasGlobal = Boolean(get().preferences.globalPin?.enabled);
    set({
      unlockedSpaceIds: {},
      activeWindow: null,
      globalUnlocked: !hasGlobal,
    });
    void get().logActivity({
      spaceId: null,
      type: 'space_locked',
      title: 'Locked all protected Spaces',
      detail: 'Cleared active unlock sessions in memory.',
      severity: 'security',
    });
    get().pushToast({ title: 'All protected Spaces locked', variant: 'info' });
  },

  setGlobalPin: async (pin) => {
    const globalPin = await createPinLockConfig(pin);
    await get().updatePreferences({ globalPin });
    set({ globalUnlocked: true });
    await get().logActivity({
      spaceId: null,
      type: 'security_updated',
      title: 'Enabled application PIN lock',
      detail: 'PBKDF2-SHA256 derived hash stored locally in IndexedDB.',
      severity: 'security',
    });
    get().pushToast({ title: 'Application PIN enabled', variant: 'success' });
  },

  removeGlobalPin: async () => {
    await get().updatePreferences({ globalPin: null });
    set({ globalUnlocked: true });
    await get().logActivity({
      spaceId: null,
      type: 'security_updated',
      title: 'Removed application PIN lock',
      detail: 'Global lock disabled.',
      severity: 'warning',
    });
    get().pushToast({ title: 'Application PIN removed', variant: 'info' });
  },

  verifyAndUnlockGlobal: async (pin) => {
    const pinCfg = get().preferences.globalPin;
    if (!pinCfg || !pinCfg.enabled) return { ok: true, message: 'No global PIN set.' };

    const result = await verifyPinAgainstConfig(pin, pinCfg);
    if (result.ok) {
      await get().updatePreferences({
        globalPin: { ...pinCfg, failedAttempts: 0, lockedUntil: null },
      });
      set({ globalUnlocked: true });
      return { ok: true, message: 'Unlocked.' };
    }
    if (result.reason === 'locked_out') {
      const secs = Math.ceil((result.remainingMs ?? 0) / 1000);
      return { ok: false, message: `Too many failed attempts. Wait ${secs}s.` };
    }
    const attempts = pinCfg.failedAttempts + 1;
    const lockedUntil = attempts >= MAX_PIN_ATTEMPTS ? Date.now() + PIN_LOCKOUT_MS : null;
    await get().updatePreferences({
      globalPin: {
        ...pinCfg,
        failedAttempts: attempts >= MAX_PIN_ATTEMPTS ? 0 : attempts,
        lockedUntil,
      },
    });
    return {
      ok: false,
      message: lockedUntil
        ? 'Too many failed attempts. Locked for 60 seconds.'
        : `Incorrect PIN. ${MAX_PIN_ATTEMPTS - attempts} attempt(s) left.`,
    };
  },

  lockGlobalApp: () => {
    if (get().preferences.globalPin?.enabled) {
      set({ globalUnlocked: false, activeWindow: null });
    }
  },

  addAppToSpace: async (input) => {
    const validation = validateHttpsUrl(input.url);
    if (!validation.valid || !validation.normalizedUrl) {
      throw new Error(validation.error || 'Invalid HTTPS URL.');
    }
    const space = get().spaces.find((s) => s.id === input.spaceId);
    const spaceApps = get().apps.filter((a) => a.spaceId === input.spaceId);
    const now = Date.now();
    const appId = generateId('app');

    const newApp: AppItem = {
      id: appId,
      spaceId: input.spaceId,
      catalogId: input.catalogId,
      name: input.name.trim(),
      url: validation.normalizedUrl,
      description: (input.description ?? '').trim(),
      category: input.category,
      icon: input.icon || 'globe',
      accentColor: input.accentColor,
      pinnedToDock: Boolean(input.pinnedToDock),
      isFavorite: false,
      order: spaceApps.length,
      embedLikely: false,
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: null,
    };

    const primarySlot: AppSlot = {
      id: generateId('slt'),
      spaceId: input.spaceId,
      appId,
      slotNumber: 1,
      label: 'Primary',
      icon: newApp.icon,
      enabled: true,
      permissions: {
        allowEmbedAttempt: false,
        openInNewTabPreferred: true,
        confirmExternalNavigation: false,
      },
      notes: '',
      cacheMetadataBytes: 0,
      lastOpenedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await db.transaction('rw', [db.apps, db.appSlots], async () => {
      await db.apps.put(newApp);
      await db.appSlots.put(primarySlot);
    });

    set((s) => ({ apps: [...s.apps, newApp], appSlots: [...s.appSlots, primarySlot] }));

    await get().logActivity({
      spaceId: input.spaceId,
      spaceName: space?.name,
      type: 'app_added',
      title: `Added "${newApp.name}"`,
      detail: `${newApp.category} · ${newApp.url}`,
      severity: 'success',
    });

    return newApp;
  },

  updateApp: async (appId, patch) => {
    const existing = get().apps.find((a) => a.id === appId);
    if (!existing) return;
    if (patch.url) {
      const check = validateHttpsUrl(patch.url);
      if (!check.valid || !check.normalizedUrl) {
        throw new Error(check.error || 'Invalid HTTPS URL.');
      }
      patch = { ...patch, url: check.normalizedUrl };
    }
    const updated: AppItem = { ...existing, ...patch, updatedAt: Date.now() };
    await db.apps.put(updated);
    set((s) => ({ apps: s.apps.map((a) => (a.id === appId ? updated : a)) }));
  },

  removeApp: async (appId) => {
    const existing = get().apps.find((a) => a.id === appId);
    if (!existing) return;
    const space = get().spaces.find((s) => s.id === existing.spaceId);
    await db.transaction('rw', [db.apps, db.appSlots], async () => {
      await db.apps.delete(appId);
      await db.appSlots.where('appId').equals(appId).delete();
    });

    set((s) => ({
      apps: s.apps.filter((a) => a.id !== appId),
      appSlots: s.appSlots.filter((sl) => sl.appId !== appId),
      activeWindow: s.activeWindow?.appId === appId ? null : s.activeWindow,
    }));

    await get().logActivity({
      spaceId: existing.spaceId,
      spaceName: space?.name,
      type: 'app_removed',
      title: `Removed "${existing.name}"`,
      detail: 'Deleted app configuration and its associated slots.',
    });
  },

  reorderApps: async (spaceId, orderedIds) => {
    const now = Date.now();
    const updates = orderedIds.map((id, idx) => ({ id, order: idx, updatedAt: now }));
    await db.transaction('rw', db.apps, async () => {
      for (const u of updates) {
        await db.apps.update(u.id, { order: u.order, updatedAt: u.updatedAt });
      }
    });
    const orderMap = new Map(orderedIds.map((id, idx) => [id, idx]));
    set((s) => ({
      apps: s.apps
        .map((a) => (a.spaceId === spaceId && orderMap.has(a.id) ? { ...a, order: orderMap.get(a.id)! } : a))
        .sort((a, b) => a.order - b.order),
    }));
  },

  openAppWindow: async (spaceId, appId, slotId, autoEmbed = false) => {
    const app = get().apps.find((a) => a.id === appId && a.spaceId === spaceId);
    if (!app) return;
    const slots = get().appSlots.filter((sl) => sl.appId === appId).sort((a, b) => a.slotNumber - b.slotNumber);
    const chosenSlot = (slotId ? slots.find((sl) => sl.id === slotId) : slots.find((sl) => sl.enabled)) ?? slots[0];
    if (!chosenSlot) return;

    const now = Date.now();
    await db.transaction('rw', [db.apps, db.appSlots, db.spaces], async () => {
      await db.apps.update(appId, { lastOpenedAt: now });
      await db.appSlots.update(chosenSlot.id, {
        lastOpenedAt: now,
        cacheMetadataBytes: chosenSlot.cacheMetadataBytes + 512,
      });
      await db.spaces.update(spaceId, { lastAccessedAt: now });
    });

    set((s) => ({
      activeWindow: { spaceId, appId, slotId: chosenSlot.id, autoEmbed },
      apps: s.apps.map((a) => (a.id === appId ? { ...a, lastOpenedAt: now } : a)),
      appSlots: s.appSlots.map((sl) =>
        sl.id === chosenSlot.id
          ? { ...sl, lastOpenedAt: now, cacheMetadataBytes: sl.cacheMetadataBytes + 512 }
          : sl
      ),
    }));

    const space = get().spaces.find((s) => s.id === spaceId);
    await get().logActivity({
      spaceId,
      spaceName: space?.name,
      type: 'app_opened',
      title: `Opened "${app.name}" (${chosenSlot.label})`,
      detail: `Focused window in "${space?.name ?? 'Space'}"`,
    });
  },

  openCustomUrlWindow: async (spaceId, url, autoEmbed = false) => {
    const check = validateHttpsUrl(url);
    if (!check.valid || !check.normalizedUrl) {
      throw new Error(check.error || 'Enter a valid HTTPS URL.');
    }
    const space = get().spaces.find((s) => s.id === spaceId);
    if (!space) return;
    const now = Date.now();
    await db.spaces.update(spaceId, { lastAccessedAt: now });
    set({
      activeWindow: { spaceId, customUrl: check.normalizedUrl, autoEmbed },
    });
    await get().logActivity({
      spaceId,
      spaceName: space.name,
      type: 'app_opened',
      title: `Opened website in "${space.name}"`,
      detail: `${check.normalizedUrl} (${space.flag} ${space.countryName})`,
    });
  },

  switchActiveWindowSpace: (targetSpaceId) => {
    const current = get().activeWindow;
    if (!current) return;
    const targetSpace = get().spaces.find((s) => s.id === targetSpaceId);
    if (!targetSpace) return;
    const currentUrl =
      current.customUrl ||
      (current.slotId ? get().appSlots.find((sl) => sl.id === current.slotId)?.customUrlOverride : undefined) ||
      (current.appId ? get().apps.find((a) => a.id === current.appId)?.url : undefined);
    if (!currentUrl) return;
    set({
      activeWindow: {
        spaceId: targetSpaceId,
        customUrl: currentUrl,
        autoEmbed: current.autoEmbed,
      },
    });
    void get().logActivity({
      spaceId: targetSpaceId,
      spaceName: targetSpace.name,
      type: 'region_changed',
      title: `Switched active window to "${targetSpace.name}"`,
      detail: `${targetSpace.flag} ${targetSpace.countryName} · ${currentUrl}`,
    });
  },

  closeAppWindow: () => set({ activeWindow: null }),

  recordExternalLaunch: async (spaceId, appId, slotId, customUrl) => {
    const now = Date.now();
    const app = appId ? get().apps.find((a) => a.id === appId) : undefined;
    const slot = slotId ? get().appSlots.find((sl) => sl.id === slotId) : undefined;
    if (appId) await db.apps.update(appId, { lastOpenedAt: now });
    if (slot) await db.appSlots.update(slot.id, { lastOpenedAt: now });
    set((s) => ({
      apps: appId ? s.apps.map((a) => (a.id === appId ? { ...a, lastOpenedAt: now } : a)) : s.apps,
      appSlots: slot
        ? s.appSlots.map((sl) => (sl.id === slot.id ? { ...sl, lastOpenedAt: now } : sl))
        : s.appSlots,
    }));
    const space = get().spaces.find((s) => s.id === spaceId);
    await get().logActivity({
      spaceId,
      spaceName: space?.name,
      type: 'app_opened',
      title: `Launched "${app?.name ?? customUrl ?? 'Website'}" externally`,
      detail: slot ? `Slot: ${slot.label}` : `Opened from ${space?.flag ?? ''} ${space?.countryName ?? 'Space'}`,
    });
  },

  createAppSlot: async (appId, slotNumber, label) => {
    const app = get().apps.find((a) => a.id === appId);
    if (!app) return null;
    const existing = get().appSlots.find((sl) => sl.appId === appId && sl.slotNumber === slotNumber);
    if (existing) {
      get().pushToast({ title: `Slot #${slotNumber} already exists`, variant: 'warning' });
      return existing;
    }

    const now = Date.now();
    const slot: AppSlot = {
      id: generateId('slt'),
      spaceId: app.spaceId,
      appId,
      slotNumber,
      label: (label || `Dual #${slotNumber}`).trim(),
      icon: app.icon,
      enabled: true,
      permissions: {
        allowEmbedAttempt: false,
        openInNewTabPreferred: true,
        confirmExternalNavigation: false,
      },
      notes: '',
      cacheMetadataBytes: 0,
      lastOpenedAt: null,
      createdAt: now,
      updatedAt: now,
    };

    await db.appSlots.put(slot);
    set((s) => ({ appSlots: [...s.appSlots, slot] }));

    const space = get().spaces.find((s) => s.id === app.spaceId);
    await get().logActivity({
      spaceId: app.spaceId,
      spaceName: space?.name,
      type: 'slot_created',
      title: `Cloned slot "${slot.label}" for ${app.name}`,
      detail: 'Metadata slot isolated locally. Third-party browser cookies remain shared per origin.',
      severity: 'info',
    });

    get().pushToast({
      title: `Created "${slot.label}"`,
      description: 'Slot metadata is isolated; remote cookies share your browser profile.',
      variant: 'success',
    });
    return slot;
  },

  updateAppSlot: async (slotId, patch) => {
    const existing = get().appSlots.find((sl) => sl.id === slotId);
    if (!existing) return;
    if (patch.customUrlOverride) {
      const check = validateHttpsUrl(patch.customUrlOverride);
      if (!check.valid || !check.normalizedUrl) {
        throw new Error(check.error || 'Override URL must be valid HTTPS.');
      }
      patch = { ...patch, customUrlOverride: check.normalizedUrl };
    }
    const updated: AppSlot = { ...existing, ...patch, updatedAt: Date.now() };
    await db.appSlots.put(updated);
    set((s) => ({ appSlots: s.appSlots.map((sl) => (sl.id === slotId ? updated : sl)) }));
  },

  resetAppSlotMetadata: async (slotId) => {
    const existing = get().appSlots.find((sl) => sl.id === slotId);
    if (!existing) return;
    await get().updateAppSlot(slotId, {
      notes: '',
      cacheMetadataBytes: 0,
      lastOpenedAt: null,
      customUrlOverride: undefined,
    });
    get().pushToast({ title: `Reset metadata for "${existing.label}"`, variant: 'info' });
  },

  deleteAppSlot: async (slotId) => {
    const existing = get().appSlots.find((sl) => sl.id === slotId);
    if (!existing) return;
    if (existing.slotNumber === 1) {
      get().pushToast({ title: 'Primary slot cannot be deleted', variant: 'warning' });
      return;
    }
    await db.appSlots.delete(slotId);
    set((s) => ({
      appSlots: s.appSlots.filter((sl) => sl.id !== slotId),
      activeWindow: s.activeWindow?.slotId === slotId ? null : s.activeWindow,
    }));
    const app = get().apps.find((a) => a.id === existing.appId);
    await get().logActivity({
      spaceId: existing.spaceId,
      type: 'slot_deleted',
      title: `Deleted clone slot "${existing.label}"`,
      detail: app ? `Removed from ${app.name}` : 'Slot removed',
    });
  },

  createNote: async (spaceId, title = 'Untitled Note', content = '') => {
    const now = Date.now();
    const note: SpaceNote = {
      id: generateId('nte'),
      spaceId,
      title,
      content,
      pinned: false,
      createdAt: now,
      updatedAt: now,
    };
    await db.notes.put(note);
    set((s) => ({ notes: [note, ...s.notes] }));
    return note;
  },

  updateNote: async (noteId, patch) => {
    const existing = get().notes.find((n) => n.id === noteId);
    if (!existing) return;
    const updated: SpaceNote = { ...existing, ...patch, updatedAt: Date.now() };
    await db.notes.put(updated);
    set((s) => ({
      notes: s.notes
        .map((n) => (n.id === noteId ? updated : n))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt),
    }));
  },

  deleteNote: async (noteId) => {
    await db.notes.delete(noteId);
    set((s) => ({ notes: s.notes.filter((n) => n.id !== noteId) }));
  },

  saveRegionProfile: async (profile) => {
    const rec: RegionProfile = {
      ...profile,
      id: generateId('reg'),
      createdAt: Date.now(),
    };
    await db.regionProfiles.put(rec);
    set((s) => ({ regionProfiles: [rec, ...s.regionProfiles] }));
    get().pushToast({ title: `Saved region profile "${rec.name}"`, variant: 'success' });
    return rec;
  },

  deleteRegionProfile: async (id) => {
    await db.regionProfiles.delete(id);
    set((s) => ({ regionProfiles: s.regionProfiles.filter((r) => r.id !== id) }));
  },

  applyRegionToSpace: async (spaceId, isoCode, overrides) => {
    const space = get().spaces.find((s) => s.id === spaceId);
    if (!space) return;
    const country = getCountryByIso(isoCode);
    await get().updateSpace(spaceId, {
      countryName: country.name,
      isoCode: country.isoCode,
      flag: country.flag,
      language: country.defaultLanguage,
      locale: overrides?.locale ?? country.locale,
      timeZone: overrides?.timeZone ?? country.defaultTimeZone,
      dateFormat: country.dateFormat,
      numberFormat: country.numberFormat,
      currencyCode: country.currencyCode,
      virtualGps: overrides?.virtualGps ?? {
        latitude: country.coordinates.latitude,
        longitude: country.coordinates.longitude,
        city: country.coordinates.city,
        label: `${country.coordinates.city}, ${country.name}`,
      },
    });
    await get().logActivity({
      spaceId,
      spaceName: space.name,
      type: 'region_changed',
      title: `Region updated to ${country.name}`,
      detail: `${overrides?.timeZone ?? country.defaultTimeZone} · ${overrides?.locale ?? country.locale} (GEO SPACE environment only)`,
    });
    get().pushToast({
      title: `Applied ${country.flag} ${country.name}`,
      description: 'Updated Space locale, clock, and virtual GPS profile.',
      variant: 'success',
    });
  },

  importVpnProfile: async (profile) => {
    const now = Date.now();
    const record: VPNProfile = {
      ...profile,
      id: generateId('vpn'),
      createdAt: now,
      updatedAt: now,
    };
    await db.vpnProfiles.put(record);
    set((s) => ({ vpnProfiles: [record, ...s.vpnProfiles] }));
    await get().logActivity({
      spaceId: null,
      type: 'vpn_imported',
      title: `Imported ${record.format === 'wireguard' ? 'WireGuard' : 'OpenVPN'} profile`,
      detail: `${record.name} · Secrets masked locally (never uploaded).`,
      severity: 'security',
    });
    get().pushToast({
      title: `Imported "${record.name}"`,
      description: 'Parsed locally. Private keys are masked and never uploaded.',
      variant: 'success',
    });
    return record;
  },

  updateVpnProfile: async (id, patch) => {
    const existing = get().vpnProfiles.find((p) => p.id === id);
    if (!existing) return;
    const updated: VPNProfile = { ...existing, ...patch, updatedAt: Date.now() };
    await db.vpnProfiles.put(updated);
    set((s) => ({ vpnProfiles: s.vpnProfiles.map((p) => (p.id === id ? updated : p)) }));
  },

  assignVpnToSpace: async (spaceId, vpnProfileId) => {
    const space = get().spaces.find((s) => s.id === spaceId);
    if (!space) return;
    const vpn = vpnProfileId ? get().vpnProfiles.find((p) => p.id === vpnProfileId) : undefined;
    await get().updateSpace(spaceId, { assignedVpnProfileId: vpnProfileId });
    await get().logActivity({
      spaceId,
      spaceName: space.name,
      type: 'security_updated',
      title: vpn ? `Assigned VPN profile "${vpn.name}"` : `Cleared assigned VPN profile`,
      detail: vpn
        ? `Linked ${vpn.format === 'wireguard' ? 'WireGuard' : 'OpenVPN'} config to "${space.name}" (connect via native VPN client).`
        : `No VPN profile assigned to "${space.name}".`,
      severity: 'security',
    });
    get().pushToast({
      title: vpn ? `Linked "${vpn.name}" to ${space.name}` : 'VPN profile unlinked',
      description: vpn ? 'Use Export for client to connect in your native VPN app.' : undefined,
      variant: 'success',
    });
  },

  deleteVpnProfile: async (id) => {
    const existing = get().vpnProfiles.find((p) => p.id === id);
    const affectedSpaces = get().spaces.filter((sp) => sp.assignedVpnProfileId === id);
    await db.transaction('rw', [db.vpnProfiles, db.spaces], async () => {
      await db.vpnProfiles.delete(id);
      for (const sp of affectedSpaces) {
        await db.spaces.update(sp.id, { assignedVpnProfileId: null, updatedAt: Date.now() });
      }
    });
    set((s) => ({
      vpnProfiles: s.vpnProfiles.filter((p) => p.id !== id),
      spaces: s.spaces.map((sp) =>
        sp.assignedVpnProfileId === id ? { ...sp, assignedVpnProfileId: null } : sp
      ),
    }));
    if (existing) {
      await get().logActivity({
        spaceId: null,
        type: 'vpn_deleted',
        title: `Deleted VPN profile "${existing.name}"`,
        detail: `Removed ${existing.format} config from IndexedDB.`,
        severity: 'warning',
      });
    }
  },

  addNetworkEndpoint: async (label, url) => {
    const check = validateHttpsUrl(url);
    if (!check.valid || !check.normalizedUrl) {
      throw new Error(check.error || 'Only valid HTTPS URLs are allowed.');
    }
    const ep: NetworkEndpoint = {
      id: generateId('ep'),
      label: label.trim() || check.normalizedUrl,
      url: check.normalizedUrl,
      createdAt: Date.now(),
    };
    await db.networkEndpoints.put(ep);
    set((s) => ({ networkEndpoints: [...s.networkEndpoints, ep] }));
    return ep;
  },

  deleteNetworkEndpoint: async (id) => {
    await db.networkEndpoints.delete(id);
    set((s) => ({ networkEndpoints: s.networkEndpoints.filter((e) => e.id !== id) }));
  },

  saveNetworkTestResult: async (result) => {
    await db.networkTests.put(result);
    set((s) => ({ networkTests: [result, ...s.networkTests].slice(0, 50) }));
  },

  clearNetworkTestHistory: async () => {
    await db.networkTests.clear();
    set({ networkTests: [] });
  },

  recordBackupMetadata: async (meta) => {
    const rec: BackupMetadataRecord = {
      ...meta,
      id: generateId('bkp'),
      createdAt: Date.now(),
    };
    await db.backupMetadata.put(rec);
    set((s) => ({ backupMetadata: [rec, ...s.backupMetadata].slice(0, 30) }));
    await get().logActivity({
      spaceId: null,
      type: 'backup_created',
      title: meta.encrypted ? 'Created encrypted backup' : 'Created JSON backup',
      detail: `${meta.spaceCount} spaces · ${meta.appCount} apps · ${meta.encrypted ? 'AES-256-GCM' : 'Plain JSON'}`,
      severity: meta.encrypted ? 'security' : 'info',
    });
  },

  clearActivityLogs: async (spaceId) => {
    if (spaceId) {
      await db.activities.where('spaceId').equals(spaceId).delete();
      set((s) => ({ activities: s.activities.filter((a) => a.spaceId !== spaceId) }));
    } else {
      await db.activities.clear();
      set({ activities: [] });
    }
    get().pushToast({ title: 'Activity logs cleared', variant: 'info' });
  },

  wipeAllData: async () => {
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
        db.networkTests,
        db.vpnProfiles,
        db.backupMetadata,
        db.preferences,
      ],
      async () => {
        await Promise.all([
          db.spaces.clear(),
          db.apps.clear(),
          db.appSlots.clear(),
          db.notes.clear(),
          db.activities.clear(),
          db.regionProfiles.clear(),
          db.networkEndpoints.clear(),
          db.networkTests.clear(),
          db.vpnProfiles.clear(),
          db.backupMetadata.clear(),
          db.preferences.put({ ...DEFAULT_PREFERENCES, updatedAt: Date.now() }),
        ]);
        await db.networkEndpoints.bulkPut(DEFAULT_ENDPOINTS);
      }
    );
    await get().reloadFromDb();
    set({
      route: 'overview',
      activeSpaceId: null,
      activeWindow: null,
      unlockedSpaceIds: {},
      globalUnlocked: true,
    });
    get().pushToast({ title: 'All local GEO SPACE data cleared', variant: 'info' });
  },
}));
