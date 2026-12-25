import { useMemo, useState } from 'react';
import {
  Archive,
  Copy,
  Download,
  Lock,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
} from 'lucide-react';
import { useGeoStore } from '../../stores/useGeoStore';
import { ACCENT_META, getSpaceIcon } from '../../lib/visuals';
import { LiveClock } from '../ui/LiveClock';
import { SpaceStatus } from '../../types/geospace';
import { buildBackupPayload } from '../../db/database';
import { Modal } from '../ui/Modal';

export function SpacesPage() {
  const spaces = useGeoStore((s) => s.spaces);
  const apps = useGeoStore((s) => s.apps);
  const appSlots = useGeoStore((s) => s.appSlots);
  const navigate = useGeoStore((s) => s.navigate);
  const openCreateWizard = useGeoStore((s) => s.openCreateWizard);
  const duplicateSpace = useGeoStore((s) => s.duplicateSpace);
  const setSpaceStatus = useGeoStore((s) => s.setSpaceStatus);
  const deleteSpace = useGeoStore((s) => s.deleteSpace);
  const pushToast = useGeoStore((s) => s.pushToast);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SpaceStatus>('all');
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return spaces.filter((sp) => {
      if (statusFilter !== 'all' && sp.status !== statusFilter) return false;
      if (!q) return true;
      return (
        sp.name.toLowerCase().includes(q) ||
        sp.countryName.toLowerCase().includes(q) ||
        sp.description.toLowerCase().includes(q)
      );
    });
  }, [spaces, query, statusFilter]);

  const handleExportSingle = async (spaceId: string, spaceName: string) => {
    const payload = await buildBackupPayload({
      includeVpnRaw: false,
      includePreferences: false,
      spaceIds: [spaceId],
    });
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `geospace-${spaceName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.json`;
    a.click();
    URL.revokeObjectURL(url);
    pushToast({ title: `Exported "${spaceName}"`, variant: 'success' });
  };

  const targetSpace = spaces.find((s) => s.id === deleteTargetId);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[var(--text-primary)]">
            My Spaces
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-0.5">
            {spaces.length} workspace{spaces.length === 1 ? '' : 's'} stored locally in IndexedDB.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openCreateWizard(null)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 transition-opacity whitespace-nowrap shrink-0"
        >
          <Plus className="w-3.5 h-3.5" />
          New Space
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-3">
        <div className="relative flex-1 max-w-sm">
          <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by name or country..."
            className="w-full gs-input rounded-xl pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] self-start">
          {(['all', 'active', 'paused', 'archived'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === status
                  ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {status}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="gs-surface rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-[var(--text-primary)]">
            {spaces.length === 0 ? 'You have no Spaces yet' : 'No matching Spaces'}
          </p>
          <p className="text-xs text-[var(--text-secondary)] max-w-sm mx-auto">
            {spaces.length === 0
              ? 'Create a Space to organize your apps, dual slots, notes, and regional preferences.'
              : 'Adjust your search query or status filter.'}
          </p>
          {spaces.length === 0 && (
            <button
              type="button"
              onClick={() => openCreateWizard(null)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white"
            >
              <Plus className="w-3.5 h-3.5" />
              Create Space
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((space) => {
            const Icon = getSpaceIcon(space.icon);
            const accent = ACCENT_META[space.accentColor];
            const appCount = apps.filter((a) => a.spaceId === space.id).length;
            const slotCount = appSlots.filter((sl) => sl.spaceId === space.id).length;

            return (
              <div
                key={space.id}
                className="gs-surface rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-[var(--border-strong)] transition-colors"
              >
                <button
                  type="button"
                  onClick={() => navigate('space-detail', space.id)}
                  className="text-left space-y-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-blue)] rounded-lg"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className={`w-10 h-10 rounded-xl ${accent.bgSoft} ${accent.text} flex items-center justify-center shrink-0`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="font-display text-sm font-semibold text-[var(--text-primary)] truncate">
                          {space.name}
                        </h3>
                        <p className="text-xs text-[var(--text-muted)] truncate mt-0.5">
                          {space.flag} {space.countryName} · {space.status}
                        </p>
                      </div>
                    </div>
                    {space.lock?.enabled && (
                      <Lock className="w-4 h-4 text-[var(--accent-amber)] shrink-0 mt-1" aria-label="PIN locked" />
                    )}
                  </div>
                  {space.description && (
                    <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                      {space.description}
                    </p>
                  )}
                  <div className="flex items-center justify-between text-xs text-[var(--text-secondary)] tabular-nums">
                    <span>{appCount} apps · {slotCount} slots</span>
                    <LiveClock timeZone={space.timeZone} locale={space.locale} withSeconds={false} className="text-[var(--text-primary)]" />
                  </div>
                </button>

                <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => navigate('space-detail', space.id)}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[var(--bg-secondary)] hover:bg-[var(--bg-hover)] border border-[var(--border-subtle)] text-[var(--text-primary)] transition-colors"
                  >
                    Open Space
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      title={space.status === 'active' ? 'Pause Space' : 'Resume Space'}
                      onClick={() => void setSpaceStatus(space.id, space.status === 'active' ? 'paused' : 'active')}
                      className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      {space.status === 'active' ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      title="Archive Space"
                      onClick={() => void setSpaceStatus(space.id, space.status === 'archived' ? 'active' : 'archived')}
                      className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <Archive className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Duplicate Space configuration"
                      onClick={() => void duplicateSpace(space.id, true)}
                      className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Export Space JSON"
                      onClick={() => void handleExportSingle(space.id, space.name)}
                      className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      title="Delete Space"
                      onClick={() => setDeleteTargetId(space.id)}
                      className="p-1.5 rounded-lg text-[var(--text-secondary)] hover:text-[var(--accent-rose)] hover:bg-[var(--bg-hover)]"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={Boolean(targetSpace)}
        onClose={() => setDeleteTargetId(null)}
        title={`Delete "${targetSpace?.name ?? ''}"?`}
        description="This removes the Space, its apps, dual slots, and notes from IndexedDB. Export first if you want a backup."
        maxWidthClass="max-w-sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setDeleteTargetId(null)}
              className="px-3.5 py-2 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={async () => {
                if (targetSpace) await deleteSpace(targetSpace.id);
                setDeleteTargetId(null);
              }}
              className="px-3.5 py-2 rounded-lg text-xs font-medium bg-[var(--accent-rose)] text-white hover:opacity-90"
            >
              Delete Space
            </button>
          </>
        }
      >
        <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
          External website accounts, browser cookies, and remote data are not affected.
        </p>
      </Modal>
    </div>
  );
}
