import { useEffect, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { useGeoStore } from '../../stores/useGeoStore';
import { COUNTRIES, getCountryByIso } from '../../data/countries';
import { CATALOG_APPS } from '../../data/catalogApps';
import { STARTER_TEMPLATES } from '../../data/starterTemplates';
import { SpaceAccentColor, SpaceIconName } from '../../types/geospace';
import { ACCENT_META, SPACE_ICONS, getAppIcon } from '../../lib/visuals';

const ACCENT_LIST: SpaceAccentColor[] = ['blue', 'violet', 'emerald', 'amber', 'cyan', 'rose'];
const ICON_KEYS = Object.keys(SPACE_ICONS) as SpaceIconName[];

const STEP_TITLES = [
  'Identity',
  'Template',
  'Region',
  'Apps',
  'Security',
];

export function SpaceCreationWizard() {
  const open = useGeoStore((s) => s.createWizardOpen);
  const presetTemplateId = useGeoStore((s) => s.wizardPresetTemplateId);
  const close = useGeoStore((s) => s.closeCreateWizard);
  const createSpace = useGeoStore((s) => s.createSpace);
  const navigate = useGeoStore((s) => s.navigate);
  const defaultCountryIso = useGeoStore((s) => s.preferences.defaultCountryIso);

  const [step, setStep] = useState(0);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [icon, setIcon] = useState<SpaceIconName>('globe');
  const [accentColor, setAccentColor] = useState<SpaceAccentColor>('blue');
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [isoCode, setIsoCode] = useState(defaultCountryIso || 'IN');
  const [locale, setLocale] = useState('en-IN');
  const [timeZone, setTimeZone] = useState('Asia/Kolkata');
  const [selectedApps, setSelectedApps] = useState<string[]>(['gmail', 'youtube']);
  const [pin, setPin] = useState('');
  const [pinConfirm, setPinConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setStep(0);
    setError(null);
    setPin('');
    setPinConfirm('');
    setSubmitting(false);

    if (presetTemplateId) {
      const tpl = STARTER_TEMPLATES.find((t) => t.id === presetTemplateId);
      if (tpl) {
        const c = getCountryByIso(tpl.countryIso);
        setName(tpl.name);
        setDescription(tpl.description);
        setIcon(tpl.icon);
        setAccentColor(tpl.accentColor);
        setTemplateId(tpl.id);
        setIsoCode(c.isoCode);
        setLocale(tpl.locale);
        setTimeZone(c.defaultTimeZone);
        setSelectedApps([...tpl.appCatalogIds]);
        return;
      }
    }

    const c = getCountryByIso(defaultCountryIso || 'IN');
    setName('');
    setDescription('');
    setIcon('globe');
    setAccentColor('blue');
    setTemplateId(null);
    setIsoCode(c.isoCode);
    setLocale(c.locale);
    setTimeZone(c.defaultTimeZone);
    setSelectedApps(['gmail', 'youtube']);
  }, [open, presetTemplateId, defaultCountryIso]);

  const applyTemplate = (tplId: string) => {
    const tpl = STARTER_TEMPLATES.find((t) => t.id === tplId);
    if (!tpl) return;
    const c = getCountryByIso(tpl.countryIso);
    setTemplateId(tpl.id);
    if (!name.trim()) setName(tpl.name);
    if (!description.trim()) setDescription(tpl.description);
    setIcon(tpl.icon);
    setAccentColor(tpl.accentColor);
    setIsoCode(c.isoCode);
    setLocale(tpl.locale);
    setTimeZone(c.defaultTimeZone);
    setSelectedApps([...tpl.appCatalogIds]);
  };

  const handleCountryChange = (newIso: string) => {
    const c = getCountryByIso(newIso);
    setIsoCode(c.isoCode);
    setLocale(c.locale);
    setTimeZone(c.defaultTimeZone);
  };

  const toggleApp = (appId: string) => {
    setSelectedApps((prev) =>
      prev.includes(appId) ? prev.filter((id) => id !== appId) : [...prev, appId]
    );
  };

  const handleNext = () => {
    setError(null);
    if (step === 0 && !name.trim()) {
      setError('Enter a name for your Space.');
      return;
    }
    setStep((s) => Math.min(s + 1, STEP_TITLES.length - 1));
  };

  const handleCreate = async () => {
    setError(null);
    if (!name.trim()) {
      setStep(0);
      setError('Enter a name for your Space.');
      return;
    }
    if (pin && (!/^\d{4,8}$/.test(pin) || pin !== pinConfirm)) {
      setError('Optional PIN must be 4–8 matching digits.');
      return;
    }
    setSubmitting(true);
    try {
      const created = await createSpace({
        name: name.trim(),
        description,
        icon,
        accentColor,
        isoCode,
        locale,
        timeZone,
        appCatalogIds: selectedApps,
        templateId: templateId ?? undefined,
        pin: pin || undefined,
      });
      close();
      navigate('space-detail', created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create Space.');
    } finally {
      setSubmitting(false);
    }
  };

  const country = getCountryByIso(isoCode);

  return (
    <Modal
      open={open}
      onClose={close}
      title="Create Space"
      description={`Step ${step + 1} of ${STEP_TITLES.length} · ${STEP_TITLES[step]}`}
      maxWidthClass="max-w-xl"
      footer={
        <div className="w-full flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => (step === 0 ? close() : setStep((s) => s - 1))}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-hover)] transition-colors"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            {step === 0 ? 'Cancel' : 'Back'}
          </button>
          <div className="flex items-center gap-2">
            {step < STEP_TITLES.length - 1 ? (
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-1 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 transition-opacity"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            ) : (
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleCreate()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-medium bg-[var(--accent-blue)] text-white hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                <Check className="w-3.5 h-3.5" />
                {submitting ? 'Creating...' : 'Create Space'}
              </button>
            )}
          </div>
        </div>
      }
    >
      {/* Stepper indicator */}
      <div className="grid grid-cols-5 gap-1.5 mb-5">
        {STEP_TITLES.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => idx <= step && setStep(idx)}
            className={`text-left space-y-1.5 ${idx <= step ? 'cursor-pointer' : 'cursor-default opacity-50'}`}
          >
            <div
              className={`h-1 rounded-full transition-colors ${
                idx <= step ? 'bg-[var(--accent-blue)]' : 'bg-[var(--border-subtle)]'
              }`}
            />
            <span className="block text-[10px] text-[var(--text-secondary)] truncate">{label}</span>
          </button>
        ))}
      </div>

      {step === 0 && (
        <div className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Space name
            </label>
            <input
              type="text"
              autoFocus
              maxLength={48}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Client Research, Personal, Gaming"
              className="w-full gs-input rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Description (optional)
            </label>
            <input
              type="text"
              maxLength={180}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short note about what lives inside this Space"
              className="w-full gs-input rounded-xl px-3.5 py-2.5 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
              Accent color
            </label>
            <div className="flex flex-wrap gap-2">
              {ACCENT_LIST.map((c) => {
                const meta = ACCENT_META[c];
                const active = accentColor === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setAccentColor(c)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium border flex items-center gap-2 transition-colors ${
                      active
                        ? 'border-[var(--accent-blue)] bg-[var(--bg-active)] text-[var(--text-primary)]'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: meta.hex }} />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-2">
              Icon
            </label>
            <div className="grid grid-cols-6 gap-2">
              {ICON_KEYS.map((key) => {
                const { Icon, label } = SPACE_ICONS[key];
                const active = icon === key;
                return (
                  <button
                    key={key}
                    type="button"
                    title={label}
                    onClick={() => setIcon(key)}
                    className={`p-2.5 rounded-xl border flex flex-col items-center gap-1 transition-colors ${
                      active
                        ? `${ACCENT_META[accentColor].bgSoft} ${ACCENT_META[accentColor].text} ${ACCENT_META[accentColor].border}`
                        : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-3">
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Optionally apply a starter template to prefill region, locale, and starter applications. You can skip this step and keep your own choices.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {STARTER_TEMPLATES.map((tpl) => {
              const active = templateId === tpl.id;
              const tplCountry = getCountryByIso(tpl.countryIso);
              const Icon = SPACE_ICONS[tpl.icon].Icon;
              return (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => applyTemplate(tpl.id)}
                  className={`text-left p-4 rounded-xl border transition-colors ${
                    active
                      ? 'border-[var(--accent-blue)] bg-[var(--bg-active)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2">
                    <Icon className={`w-4 h-4 ${ACCENT_META[tpl.accentColor].text}`} />
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {tplCountry.flag} {tplCountry.isoCode}
                    </span>
                  </div>
                  <div className="text-sm font-semibold text-[var(--text-primary)]">{tpl.name}</div>
                  <div className="text-[11px] text-[var(--text-secondary)] mt-1 leading-relaxed">
                    {tpl.description}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <p className="text-xs text-[var(--text-secondary)] leading-relaxed">
            Sets GEO SPACE&apos;s own clocks, date/number formatting, and virtual GPS default. Does not modify external IP addresses or browser identity.
          </p>
          <div>
            <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
              Country
            </label>
            <select
              value={isoCode}
              onChange={(e) => handleCountryChange(e.target.value)}
              className="w-full gs-input rounded-xl px-3.5 py-2.5 text-sm"
            >
              {COUNTRIES.map((c) => (
                <option key={c.isoCode} value={c.isoCode}>
                  {c.flag} {c.name} ({c.isoCode})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Locale (BCP 47)
              </label>
              <input
                type="text"
                value={locale}
                onChange={(e) => setLocale(e.target.value)}
                className="w-full gs-input rounded-xl px-3.5 py-2.5 text-sm font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Time zone (IANA)
              </label>
              <select
                value={timeZone}
                onChange={(e) => setTimeZone(e.target.value)}
                className="w-full gs-input rounded-xl px-3.5 py-2.5 text-sm font-mono"
              >
                {country.timeZones.map((tz) => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="p-3 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] tabular-nums">
            Virtual GPS default: {country.coordinates.city} ({country.coordinates.latitude.toFixed(4)}, {country.coordinates.longitude.toFixed(4)})
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs text-[var(--text-secondary)]">
              Choose starter apps for this Space ({selectedApps.length} selected).
            </p>
            <button
              type="button"
              onClick={() => setSelectedApps([])}
              className="text-xs text-[var(--accent-blue)] hover:underline"
            >
              Clear selection
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-72 overflow-y-auto pr-1">
            {CATALOG_APPS.map((app) => {
              const checked = selectedApps.includes(app.id);
              const Icon = getAppIcon(app.icon);
              return (
                <button
                  key={app.id}
                  type="button"
                  onClick={() => toggleApp(app.id)}
                  className={`flex items-center gap-3 p-2.5 rounded-xl border text-left transition-colors ${
                    checked
                      ? 'border-[var(--accent-blue)] bg-[var(--bg-active)]'
                      : 'border-[var(--border-subtle)] bg-[var(--bg-secondary)] hover:border-[var(--border-strong)]'
                  }`}
                >
                  <div className={`w-8 h-8 rounded-lg ${ACCENT_META[app.accentColor].bgSoft} ${ACCENT_META[app.accentColor].text} flex items-center justify-center shrink-0`}>
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-medium text-[var(--text-primary)] truncate">
                      {app.name}
                    </div>
                    <div className="text-[11px] text-[var(--text-muted)] truncate">
                      {app.category}
                    </div>
                  </div>
                  <div
                    className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                      checked
                        ? 'bg-[var(--accent-blue)] border-[var(--accent-blue)] text-white'
                        : 'border-[var(--border-strong)]'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="space-y-4">
          <div className="flex items-start gap-3 p-3.5 rounded-xl bg-[var(--bg-secondary)] border border-[var(--border-subtle)] text-xs text-[var(--text-secondary)]">
            <Lock className="w-4 h-4 text-[var(--accent-amber)] shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Optional PIN lock creates an in-app access barrier using PBKDF2-SHA256 with a unique random salt. It does not replace operating system encryption or browser security. Leave blank to skip.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Space PIN (4–8 digits, optional)
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoComplete="off"
                value={pin}
                onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                placeholder="Leave blank to skip"
                className="w-full gs-input rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Confirm PIN
              </label>
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                autoComplete="off"
                value={pinConfirm}
                onChange={(e) => setPinConfirm(e.target.value.replace(/\D/g, ''))}
                placeholder="Re-enter PIN"
                className="w-full gs-input rounded-xl px-3.5 py-2.5 text-sm font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="pt-2 border-t border-[var(--border-subtle)] text-xs text-[var(--text-secondary)] space-y-1">
            <div className="font-medium text-[var(--text-primary)]">Ready to create</div>
            <div>
              {name.trim() || 'Untitled Space'} · {country.flag} {country.name} · {timeZone} · {selectedApps.length} starter apps
            </div>
          </div>
        </div>
      )}

      {error && (
        <p className="mt-4 text-xs font-medium text-[var(--accent-rose)]">{error}</p>
      )}
    </Modal>
  );
}
