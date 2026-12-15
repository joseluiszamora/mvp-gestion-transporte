import { useMemo, useState } from 'react';
import type { ChangeEvent, FormEvent } from 'react';
import { Check, Download, ExternalLink, Moon, Palette, Plus, Star, Sun, Trash2, Upload } from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Dialog } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Textarea } from '../../components/ui/textarea';
import { errorMessage } from '../auth/api';
import { themesApi } from './api';
import {
  BUILTIN_THEMES,
  exportThemeToCss,
  parseTweakcnCss,
} from './theme-engine';
import type { ThemeDefinition, ThemeVars } from './theme-engine';

type Props = {
  open: boolean;
  onClose: () => void;
  canManage: boolean;
  mode: 'light' | 'dark';
  onToggleMode: () => void;
  companyThemes: ThemeDefinition[];
  defaultThemeId: string | null;
  userPreferredThemeId: string | null;
  activeThemeId: string;
  onSelectPreference: (themeId: string | null) => Promise<void>;
  onRefresh: () => Promise<void>;
};

const QUICK_COLOR_FIELDS: { key: string; label: string }[] = [
  { key: 'primary', label: 'Primario' },
  { key: 'background', label: 'Fondo' },
  { key: 'card', label: 'Tarjetas' },
  { key: 'sidebar', label: 'Barra lateral' },
  { key: 'accent', label: 'Acento' },
  { key: 'destructive', label: 'Peligro / Error' },
];

export function ThemeStudioDialog({
  open,
  onClose,
  canManage,
  mode,
  onToggleMode,
  companyThemes,
  defaultThemeId,
  userPreferredThemeId,
  activeThemeId,
  onSelectPreference,
  onRefresh,
}: Props) {
  const [tab, setTab] = useState<'pick' | 'create'>('pick');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create / import form state
  const [name, setName] = useState('');
  const [rawCss, setRawCss] = useState('');
  const [isDefault, setIsDefault] = useState(false);
  const [lightVars, setLightVars] = useState<ThemeVars>({ ...BUILTIN_THEMES[0].lightVars });
  const [darkVars, setDarkVars] = useState<ThemeVars>({ ...BUILTIN_THEMES[0].darkVars });
  const [radius, setRadius] = useState('');

  const parsedCss = useMemo(() => (rawCss.trim() ? parseTweakcnCss(rawCss) : null), [rawCss]);

  const effectiveLight = useMemo(
    () => (parsedCss && parsedCss.count > 0 ? { ...BUILTIN_THEMES[0].lightVars, ...parsedCss.lightVars } : lightVars),
    [parsedCss, lightVars],
  );
  const effectiveDark = useMemo(
    () => (parsedCss && parsedCss.count > 0 ? { ...BUILTIN_THEMES[0].darkVars, ...parsedCss.darkVars } : darkVars),
    [parsedCss, darkVars],
  );

  const allThemes = useMemo(() => [...companyThemes, ...BUILTIN_THEMES], [companyThemes]);

  async function handleSelect(themeId: string | null) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await onSelectPreference(themeId);
      setNotice(themeId === null ? 'Usando el tema por defecto de la empresa.' : 'Preferencia de tema guardada.');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleFileUpload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    setRawCss(text);
    if (!name.trim()) {
      setName(file.name.replace(/\.[^.]+$/, '').slice(0, 60));
    }
  }

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) {
      setError('Ingresa un nombre para el tema.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await themesApi.create({
        name: name.trim(),
        isDefault,
        lightVars: effectiveLight,
        darkVars: effectiveDark,
        radius: (parsedCss?.radius ?? radius).trim() || undefined,
        sourceCss: rawCss.trim() || undefined,
      });
      await onRefresh();
      setName('');
      setRawCss('');
      setIsDefault(false);
      setNotice('Tema guardado correctamente.');
      setTab('pick');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleSetDefault(id: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await themesApi.update(id, { isDefault: true });
      await onRefresh();
      setNotice('Tema establecido por defecto para la empresa.');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await themesApi.remove(id);
      await onRefresh();
      setNotice('Tema eliminado.');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function handleDownloadCss(theme: ThemeDefinition) {
    const css = theme.sourceCss?.trim() ? theme.sourceCss : exportThemeToCss(theme);
    const blob = new Blob([css], { type: 'text/css;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${theme.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.css`;
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Apariencia y temas"
      description="Elige el tema que prefieras para tu sesión o importa paletas desde tweakcn.com."
      className="max-h-[88dvh] max-w-2xl overflow-y-auto"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={tab === 'pick' ? 'default' : 'ghost'}
              onClick={() => setTab('pick')}
            >
              <Palette className="size-3.5" />
              Elegir tema
            </Button>
            {canManage && (
              <Button
                type="button"
                size="sm"
                variant={tab === 'create' ? 'default' : 'ghost'}
                onClick={() => setTab('create')}
              >
                <Plus className="size-3.5" />
                Crear / Importar CSS
              </Button>
            )}
          </div>

          <Button type="button" size="sm" variant="outline" onClick={onToggleMode}>
            {mode === 'dark' ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
            {mode === 'dark' ? 'Modo claro' : 'Modo oscuro'}
          </Button>
        </div>

        {error && <Alert variant="destructive">{error}</Alert>}
        {notice && <Alert variant="success">{notice}</Alert>}

        {tab === 'pick' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-3">
              <div className="text-xs">
                <p className="font-medium text-foreground">Tema por defecto de la empresa</p>
                <p className="text-muted-foreground">
                  {userPreferredThemeId === null
                    ? 'Actualmente sigues el tema definido por el administrador.'
                    : 'Tienes un tema personal seleccionado.'}
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant={userPreferredThemeId === null ? 'secondary' : 'outline'}
                disabled={busy || userPreferredThemeId === null}
                onClick={() => void handleSelect(null)}
              >
                {userPreferredThemeId === null ? 'Activo' : 'Usar por defecto'}
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              {allThemes.map((item) => {
                const preview = mode === 'dark' ? item.darkVars : item.lightVars;
                const isSelected = activeThemeId === item.id;
                const isCompanyDefault = item.id === defaultThemeId || (!defaultThemeId && item.id === BUILTIN_THEMES[0].id);

                return (
                  <div
                    key={item.id}
                    className={`card-interactive flex flex-col justify-between gap-3 rounded-xl border p-3.5 ${
                      isSelected ? 'border-primary ring-1 ring-primary' : 'border-border bg-card'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSelect(item.id)}
                        className="flex flex-1 cursor-pointer flex-col items-start gap-2 text-left"
                      >
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold">{item.name}</span>
                          {isCompanyDefault && <Badge variant="secondary">Por defecto</Badge>}
                          {!item.builtIn && <Badge variant="outline">Empresa</Badge>}
                        </div>
                        <div className="flex items-center gap-1.5">
                          {['primary', 'background', 'card', 'accent', 'destructive'].map((k) => (
                            <span
                              key={k}
                              title={k}
                              className="size-5 rounded-full border border-border shadow-xs"
                              style={{ backgroundColor: preview[k] ?? '#888' }}
                            />
                          ))}
                        </div>
                      </button>

                      {isSelected && (
                        <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
                          <Check className="size-3.5" />
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-1 border-t border-border pt-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        className="h-7 px-2 text-xs"
                        onClick={() => handleDownloadCss(item)}
                      >
                        <Download className="size-3" />
                        CSS
                      </Button>
                      {canManage && !item.builtIn && !item.isDefault && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs"
                          disabled={busy}
                          onClick={() => void handleSetDefault(item.id)}
                        >
                          <Star className="size-3" />
                          Por defecto
                        </Button>
                      )}
                      {canManage && !item.builtIn && (
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          className="h-7 px-2 text-xs text-destructive hover:text-destructive"
                          disabled={busy}
                          onClick={() => void handleDelete(item.id)}
                        >
                          <Trash2 className="size-3" />
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {tab === 'create' && canManage && (
          <form onSubmit={(e) => void handleCreate(e)} className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-3 text-xs">
              <p className="text-muted-foreground">
                Puedes diseñar o descargar cualquier tema desde{' '}
                <a
                  href="https://tweakcn.com/"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-primary underline"
                >
                  tweakcn.com <ExternalLink className="size-3" />
                </a>{' '}
                (botón <strong>Code → Copy CSS</strong>) y pegarlo abajo.
              </p>
              <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-card px-2.5 py-1.5 font-medium text-foreground hover:bg-accent">
                <Upload className="size-3.5" />
                Subir .css
                <input type="file" accept=".css,.txt" className="sr-only" onChange={(e) => void handleFileUpload(e)} />
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="theme-name">Nombre del tema</Label>
                <Input
                  id="theme-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Ej. Flota Corporativa 2026"
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="theme-radius">Radio de bordes (opcional)</Label>
                <Input
                  id="theme-radius"
                  value={radius}
                  onChange={(e) => setRadius(e.target.value)}
                  placeholder="Ej. 0.625rem"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="theme-css">CSS de tweakcn.com / shadcn (opcional)</Label>
                {parsedCss && (
                  <span className="text-xs text-muted-foreground">
                    {parsedCss.count > 0
                      ? `${parsedCss.count} variables detectadas`
                      : 'No se detectaron variables CSS válidas'}
                  </span>
                )}
              </div>
              <Textarea
                id="theme-css"
                rows={5}
                value={rawCss}
                onChange={(e) => setRawCss(e.target.value)}
                placeholder=":root { --background: oklch(1 0 0); --primary: oklch(0.45 0.14 180); ... } .dark { ... }"
                className="font-mono text-xs"
              />
            </div>

            {(!parsedCss || parsedCss.count === 0) && (
              <div className="space-y-2 rounded-lg border border-border p-3">
                <p className="text-xs font-medium text-foreground">
                  O ajusta los colores principales manualmente ({mode === 'dark' ? 'Modo oscuro' : 'Modo claro'})
                </p>
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                  {QUICK_COLOR_FIELDS.map(({ key, label }) => {
                    const currentBucket = mode === 'dark' ? darkVars : lightVars;
                    const value = currentBucket[key] ?? '#0f766e';
                    const hexValue = /^#[0-9a-f]{6}$/i.test(value) ? value : '#0f766e';
                    return (
                      <label key={key} className="flex items-center gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-xs">
                        <input
                          type="color"
                          value={hexValue}
                          onChange={(e) => {
                            const next = e.target.value;
                            if (mode === 'dark') {
                              setDarkVars((prev) => ({ ...prev, [key]: next }));
                            } else {
                              setLightVars((prev) => ({ ...prev, [key]: next }));
                            }
                          }}
                          className="size-5 cursor-pointer rounded border-0 bg-transparent p-0"
                        />
                        <span className="truncate">{label}</span>
                      </label>
                    );
                  })}
                </div>
              </div>
            )}

            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(e) => setIsDefault(e.target.checked)}
                className="size-4 accent-primary"
              />
              Establecer como tema por defecto para todos los usuarios de la empresa
            </label>

            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setTab('pick')}>
                Cancelar
              </Button>
              <Button type="submit" disabled={busy}>
                {busy ? 'Guardando…' : 'Guardar tema'}
              </Button>
            </div>
          </form>
        )}
      </div>
    </Dialog>
  );
}
