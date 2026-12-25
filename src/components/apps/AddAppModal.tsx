import React, { useEffect, useState } from 'react';
import { AlertTriangle, Check, Plus } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useGeoStore } from '../../stores/useGeoStore';
import { CATALOG_APPS } from '../../data/catalogApps';
import { AppCategory, SpaceAccentColor } from '../../types/geospace';
import { ACCENT_META, getAppIcon } from '../../lib/visuals';
import { isDuplicateAppUrl, validateHttpsUrl } from '../../lib/validation';

interface AddAppModalProps {
  open: boolean;
  spaceId: string;
  onClose: () => void;
}

const CATEGORIES: AppCategory[] = [
  'Productivity',
  'Communication',
  'Entertainment',
  'Social',
  'Gaming',
  'Privacy',
  'Custom',
];

const ACCENTS: SpaceAccentColor[] = ['blue', 'violet', 'emerald', 'amber', 'cyan', 'rose'];

export function AddAppModal({ open, spaceId, onClose }: AddAppModalProps) {
  const apps = useGeoStore((s) => s.apps);
  const addAppToSpace = useGeoStore((s) => s.addAppToSpace);
  const pushToast = useGeoStore((s) => s.pushToast);

  const [tab, setTab] = useState<'catalog' | 'custom'>('catalog');
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<AppCategory>('Custom');
  const [accentColor, setAccentColor] = useState<SpaceAccentColor>('blue');
  const [pinnedToDock, setPinnedToDock] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (open) {
      setError(null);
      setName('');
      setUrl('');
      setDescription('');
      setCategory('Custom');
      setAccentColor('blue');
      setPinnedToDock(false);
    }
  }, [open]);

  const spaceApps = apps.filter((a) => a.spaceId === spaceId);
  const existingUrls = spaceApps.map((a) => a.url);
  const urlCheck = url.trim() ? validateHttpsUrl(url) : null;
  const duplicate = urlCheck?.valid ? isDuplicateAppUrl(existingUrls, url) : false;

  const handleAddCatalog = async (catalogId: string) => {
    const cat = CATALOG_APPS.find((c) => c.id === catalogId);
    if (!cat) return;
    if (isDuplicateAppUrl(existingUrls, cat.url)) {
      pushToast({ title: `${cat.name} is already in this Space`, variant: 'warning' });
      return;
    }
    try {
      await addAppToSpace({
        spaceId,
        catalogId: cat.id,
        name: cat.name,
        url: cat.url,
        description: cat.description,
        category: cat.category,
        icon: cat.icon,
        accentColor: cat.accentColor,
        pinnedToDock: false,
      });
      pushToast({ title: `Added ${cat.name}`, variant: 'success' });
    } catch (err) {
      pushToast({
        title: 'Unable to add app',
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const handleSubmitCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!name.trim()) {
      setError('Enter an application name.');
      return;
    }
    const validation = validateHttpsUrl(url);
    if (!validation.valid || !validation.normalizedUrl) {
      setError(validation.error || 'Enter a valid HTTPS URL.');
      return;
    }
    if (duplicate) {
      setError('An application with this URL already exists in this Space.');
      return;
    }

    setBusy(true);
    try {
      await addAppToSpace({
        spaceId,
        name: name.trim(),
        url: validation.normalizedUrl,
        description: description.trim(),
        category,
        icon: 'globe',
        accentColor,
        pinnedToDock,
      });
      pushToast({ title: `Added "${name.trim()}"`, variant: 'success' });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add custom app.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add application to Space"
      description="Pick a verified HTTPS app from the catalog or add a custom HTTPS URL."
      maxWidthClass="max-w-xl"
    >
      <div className="space-y-4">
        <div className="flex items-center gap-1 p-1 rounded-lg bg-[var(--bg-secondary)] border border-[var(--border-subtle)] w-fit">
          <button
            type="button"
            onClick={() => setTab('catalog')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              tab === 'catalog'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Starter Catalog
          </button>
          <button
            type="button"
            onClick={() => setTab('custom')}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              tab === 'custom'
                ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            Custom HTTPS URL
          </button>
        </div>

        {tab === 'catalog' ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[55vh] overflow-y-auto pr-1">
            {CATALOG_APPS.map((cat) => {
              const Icon = getAppIcon(cat.icon);
              const added = isDuplicateAppUrl(existingUrls, cat.url);
              return (
                <div
                  key={cat.id}
                  className="flex items-center justify-between gap-2.5 p-3 rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-main)]"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-8 h-8 rounded-lg ${ACCENT_META[cat.accentColor].bgSoft} ${ACCENT_META[cat.accentColor].text} flex items-center justify-center shrink-0`}>
                      <Icon className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                        {cat.name}
                      </div>
                      <div className="text-[11px] text-[var(--text-muted)] truncate">
                        {cat.category}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={added}
                    onClick={() => void handleAddCatalog(cat.id)}
                    className={`px-2.5 py-1.5 rounded-lg text-[11px] font-medium shrink-0 inline-flex items-center gap-1 transition-colors ${
                      added
                        ? 'text-[var(--accent-emerald)] bg-[var(--accent-emerald)]/10 cursor-default'
                        : 'bg-[var(--bg-secondary)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] text-[var(--text-primary)]'
                    }`}
                  >
                    {added ? (
                      <>
                        <Check className="w-3 h-3" /> Added
                      </>
                    ) : (
                      <>
                        <Plus className="w-3 h-3" /> Add
                      </>
                    )}
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <form onSubmit={handleSubmitCustom} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Application name
              </label>
              <input
                type="text"
                maxLength={40}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Linear, Figma, Company Portal"
                className="w-full gs-input rounded-xl px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                HTTPS URL
              </label>
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://example.com"
                className="w-full gs-input rounded-xl px-3.5 py-2.5 text-sm font-mono"
              />
              {urlCheck && !urlCheck.valid && (
                <p className="text-xs text-[var(--accent-rose)] mt-1.5">{urlCheck.error}</p>
              )}
              {duplicate && (
                <p className="text-xs text-[var(--accent-amber)] mt-1.5">
                  This URL is already saved in this Space.
                </p>
              )}
              {urlCheck?.valid && urlCheck.warnings.length > 0 && (
                <div className="mt-2 p-2.5 rounded-lg bg-[var(--accent-amber)]/10 border border-[var(--accent-amber)]/25 text-[11px] text-[var(--text-primary)] space-y-1">
                  {urlCheck.warnings.map((w, i) => (
                    <div key={i} className="flex items-start gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 text-[var(--accent-amber)] shrink-0 mt-0.5" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Description (optional)
              </label>
              <input
                type="text"
                maxLength={160}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Short label for this bookmark"
                className="w-full gs-input rounded-xl px-3.5 py-2 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Category
                </label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as AppCategory)}
                  className="w-full gs-input rounded-xl px-3 py-2 text-sm"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Accent color
                </label>
                <div className="flex items-center gap-2 pt-1.5">
                  {ACCENTS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setAccentColor(c)}
                      title={ACCENT_META[c].label}
                      className={`w-6 h-6 rounded-full transition-transform ${
                        accentColor === c ? 'ring-2 ring-offset-2 ring-offset-[var(--bg-surface)] ring-[var(--accent-blue)] scale-110' : ''
                      }`}
                      style={{ backgroundColor: ACCENT_META[c].hex }}
                    />
                  ))}
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[var(--text-secondary)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={pinnedToDock}
                onChange={(e) => setPinnedToDock(e.target.checked)}
                className="rounded border-[var(--border-strong)] accent-[var(--accent-blue)]"
              />
              Pin this app to the Space dock
            </label>

            {error && <p className="text-xs text-[var(--accent-rose)] font-medium">{error}</p>}

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 disabled:opacity-50"
              >
                {busy ? 'Saving...' : 'Add Custom App'}
              </button>
            </div>
          </form>
        )}
      </div>
    </Modal>
  );
}
