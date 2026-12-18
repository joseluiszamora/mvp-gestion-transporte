import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  ArrowLeft,
  Building2,
  CalendarRange,
  ClipboardCheck,
  CreditCard,
  FileText,
  Fuel,
  Pencil,
  Plus,
  RefreshCw,
  Ruler,
  Save,
  Settings,
  Tags,
  Truck,
  Wrench,
} from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Select } from '../../components/ui/select';
import { Separator } from '../../components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { cn } from '../../lib/utils';
import { ApiError, errorMessage } from '../auth/api';
import { catalogApi, catalogLabels, catalogs } from './api';
import type { CatalogKey, CompanySettings, Entry } from './api';

type OnExpired = (message: string) => void;
const blank = (value: FormDataEntryValue | null) => String(value ?? '').trim();
const typeLabels = { INCOME: 'Ingreso', EXPENSE: 'Egreso' };
const kindLabels = { GENERAL: 'General', FUEL: 'Combustible', PART: 'Repuesto' };

const catalogIcons: Record<CatalogKey, typeof Tags> = {
  'financial-categories': Tags,
  'financial-periods': CalendarRange,
  'payment-methods': CreditCard,
  units: Ruler,
  'fuel-types': Fuel,
  'vehicle-types': Truck,
  'document-types': FileText,
  'maintenance-categories': Wrench,
  'maintenance-types': ClipboardCheck,
  suppliers: Building2,
};

const catalogDescriptions: Record<CatalogKey, string> = {
  'financial-categories': 'Categorías y subcategorías de ingresos y egresos.',
  'financial-periods': 'Periodos o grupos contables para imputar ingresos y egresos (ej. Noviembre 2026, Diciembre 2026).',
  'payment-methods': 'Medios de pago disponibles para movimientos.',
  units: 'Unidades de medida para combustibles y repuestos.',
  'fuel-types': 'Tipos de combustible y su unidad de medida.',
  'vehicle-types': 'Clasificación de unidades de la flota.',
  'document-types': 'Tipos de documentos vehiculares (SOAT, pólizas, inspección).',
  'maintenance-categories': 'Sistemas y categorías para clasificar órdenes de mantenimiento y reparación.',
  'maintenance-types': 'Clasificación de tipos de intervención (preventivo, correctivo, predictivo, inspección, mejora).',
  suppliers: 'Proveedores de servicios, repuestos y vehículos.',
};

function useCatalogFeedback(onExpired: OnExpired) {
  const [error, setError] = useState('');
  const fail = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 401) onExpired('Tu sesión venció. Vuelve a iniciar sesión.');
    else setError(errorMessage(failure));
  }, [onExpired]);
  return { error, setError, fail };
}

function CatalogForm({ catalog, entry, save, cancel, fail }: {
  catalog: CatalogKey;
  entry?: Entry;
  save: (data: Partial<Omit<Entry, 'id'>>) => Promise<void>;
  cancel: () => void;
  fail: (failure: unknown) => void;
}) {
  const [type, setType] = useState(entry?.type ?? 'INCOME');
  const [kind, setKind] = useState<NonNullable<Entry['kind']>>(entry?.kind ?? 'GENERAL');
  const [unitId, setUnitId] = useState(entry?.unitId ?? '');
  const [parentId, setParentId] = useState(entry?.parentId ?? '');
  const [options, setOptions] = useState<Entry[]>();
  const [busy, setBusy] = useState(false);
  const financial = catalog === 'financial-categories';
  const fuels = catalog === 'fuel-types';

  useEffect(() => {
    if (!financial && !fuels) return;
    let cancelled = false;
    catalogApi.options().then(({ catalogs: reference }) => {
      if (!cancelled) setOptions(reference[financial ? 'financial-categories' : 'units']);
    }).catch((error: unknown) => { if (!cancelled) fail(error); });
    return () => { cancelled = true; };
  }, [financial, fuels, fail]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data: Partial<Omit<Entry, 'id'>> = {
      name: blank(form.get('name')),
      active: form.get('active') === 'on',
    };
    if (financial) {
      data.parentId = parentId || null;
      data.type = type;
      data.kind = type === 'INCOME' ? 'GENERAL' : kind;
    }
    if (fuels) {
      data.unitId = unitId;
      data.defaultPrice = blank(form.get('defaultPrice')) || null;
    }
    if (catalog === 'units' || catalog === 'financial-periods') data.code = blank(form.get('code'));
    if (catalog === 'suppliers') data.contact = blank(form.get('contact')) || null;
    if (catalog === 'maintenance-types') data.description = blank(form.get('description')) || null;
    setBusy(true);
    try {
      await save(data);
    } finally {
      setBusy(false);
    }
  }

  const parents = (options ?? []).filter((item) => item.id !== entry?.id && item.type === type);
  const units = options ?? [];

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>{entry ? `Editar · ${entry.name}` : `Nuevo en ${catalogLabels[catalog]}`}</CardTitle>
          <CardDescription>{catalogDescriptions[catalog]}</CardDescription>
        </div>
        <Button variant="outline" size="sm" type="button" disabled={busy} onClick={cancel}>
          <ArrowLeft className="size-3.5" />
          Volver
        </Button>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" aria-busy={busy} onSubmit={(event) => void submit(event)}>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cat-name">Nombre *</Label>
              <Input id="cat-name" name="name" defaultValue={entry?.name} required maxLength={120} />
            </div>

            {(catalog === 'units' || catalog === 'financial-periods') && (
              <div className="space-y-1.5">
                <Label htmlFor="cat-code">Código *</Label>
                <Input
                  id="cat-code"
                  name="code"
                  defaultValue={entry?.code}
                  required
                  maxLength={16}
                  placeholder={catalog === 'financial-periods' ? 'Ej. 2026-12' : 'Ej. L, M3, UN'}
                />
              </div>
            )}

            {catalog === 'suppliers' && (
              <div className="space-y-1.5">
                <Label htmlFor="cat-contact">Contacto</Label>
                <Input id="cat-contact" name="contact" defaultValue={entry?.contact ?? ''} maxLength={250} placeholder="Teléfono, correo o dirección" />
              </div>
            )}

            {catalog === 'maintenance-types' && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="cat-desc">Descripción</Label>
                <Input id="cat-desc" name="description" defaultValue={entry?.description ?? ''} maxLength={250} placeholder="Descripción y ejemplo de aplicación" />
              </div>
            )}

            {financial && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="cat-type">Tipo *</Label>
                  <Select
                    id="cat-type"
                    value={type}
                    onChange={(event) => {
                      const nextType = event.target.value as typeof type;
                      setType(nextType);
                      if (nextType === 'INCOME') setKind('GENERAL');
                    }}
                  >
                    <option value="INCOME">Ingreso</option>
                    <option value="EXPENSE">Egreso</option>
                  </Select>
                </div>

                {type === 'EXPENSE' && (
                  <div className="space-y-1.5">
                    <Label htmlFor="cat-kind">Clase *</Label>
                    <Select id="cat-kind" name="kind" value={kind} onChange={(event) => setKind(event.target.value as typeof kind)}>
                      <option value="GENERAL">General</option>
                      <option value="FUEL">Combustible</option>
                      <option value="PART">Repuesto</option>
                    </Select>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="cat-parent">Categoría superior</Label>
                  <Select
                    id="cat-parent"
                    name="parentId"
                    value={parentId}
                    onChange={(event) => setParentId(event.target.value)}
                    disabled={!options}
                  >
                    <option value="">Sin categoría superior</option>
                    {entry?.parentId && !parents.some((item) => item.id === entry.parentId) && (
                      <option value={entry.parentId}>Categoría superior actual</option>
                    )}
                    {parents.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                  </Select>
                </div>
              </>
            )}

            {fuels && (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="cat-unit">Unidad de medida *</Label>
                  <Select
                    id="cat-unit"
                    name="unitId"
                    value={unitId}
                    onChange={(event) => setUnitId(event.target.value)}
                    required
                    disabled={!options}
                  >
                    <option value="">Selecciona una unidad</option>
                    {entry?.unitId && !units.some((item) => item.id === entry.unitId) && (
                      <option value={entry.unitId}>Unidad actual</option>
                    )}
                    {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} ({unit.code})</option>)}
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cat-price">Precio por defecto (BOB)</Label>
                  <Input
                    id="cat-price"
                    name="defaultPrice"
                    inputMode="decimal"
                    placeholder="Ej. 3.74"
                    defaultValue={entry?.defaultPrice ?? ''}
                  />
                </div>
              </>
            )}
          </div>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-border bg-muted/20 px-3 py-2 text-sm">
            <input type="checkbox" name="active" className="size-4 accent-primary" defaultChecked={entry?.active ?? true} />
            <span>Registro activo</span>
          </label>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
            <Button type="button" variant="outline" disabled={busy} onClick={cancel}>Cancelar</Button>
            <Button type="submit" disabled={busy || ((financial || fuels) && !options)}>
              <Save className="size-4" />
              {busy ? 'Guardando…' : 'Guardar'}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function CatalogList({ catalog, onExpired }: { catalog: CatalogKey; onExpired: OnExpired }) {
  const [inactive, setInactive] = useState(false);
  const [rows, setRows] = useState<Entry[]>();
  const [cursor, setCursor] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState<{ entry?: Entry }>();
  const [message, setMessage] = useState('');
  const { error, setError, fail } = useCatalogFeedback(onExpired);

  const load = useCallback(async (includeInactive: boolean, after?: string) => {
    setBusy(true);
    setError('');
    try {
      const result = await catalogApi.list(catalog, includeInactive, after);
      setRows((previous) => (after ? [...(previous ?? []), ...result.data] : result.data));
      setCursor(result.nextCursor ?? undefined);
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }, [catalog, fail, setError]);

  useEffect(() => { void load(false); }, [load]);

  async function save(data: Partial<Omit<Entry, 'id'>>) {
    setError('');
    try {
      await catalogApi.save(catalog, data, form?.entry?.id);
      setForm(undefined);
      setMessage('Registro guardado.');
      await load(inactive);
    } catch (failure) {
      fail(failure);
    }
  }

  return (
    <div className="space-y-4">
      {error && <Alert variant="destructive">{error}</Alert>}
      {message && <Alert variant="success">{message}</Alert>}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>{catalogLabels[catalog]}</CardTitle>
            <CardDescription>{catalogDescriptions[catalog]}</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex cursor-pointer items-center gap-2 text-sm text-muted-foreground">
              <input
                type="checkbox"
                className="size-4 accent-primary"
                checked={inactive}
                disabled={busy}
                onChange={(event) => {
                  setInactive(event.target.checked);
                  void load(event.target.checked);
                }}
              />
              <span>Incluir inactivos</span>
            </label>
            <Button size="sm" disabled={busy} onClick={() => { setMessage(''); setError(''); setForm({}); }}>
              <Plus className="size-4" />
              Nuevo registro
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {!rows && busy && <p role="status" className="py-6 text-center text-sm text-muted-foreground">Cargando catálogo…</p>}
          {!rows && error && (
            <div className="py-6 text-center">
              <Button variant="outline" size="sm" onClick={() => void load(inactive)}>
                <RefreshCw className="size-3.5" />
                Reintentar
              </Button>
            </div>
          )}
          {rows?.length === 0 && (
            <div className="py-8 text-center text-sm text-muted-foreground">
              No hay registros en este catálogo.
            </div>
          )}
          {rows && rows.length > 0 && (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Detalle</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Acción</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow
                    key={row.id}
                    className="cursor-pointer"
                    onClick={() => { if (!busy) { setError(''); setMessage(''); setForm({ entry: row }); } }}
                  >
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell className="text-sm text-muted-foreground">
                      {row.code && <Badge variant="outline" className="font-mono">{row.code}</Badge>}
                      {row.type && (
                        <span className="inline-flex items-center gap-1.5">
                          <Badge variant={row.type === 'INCOME' ? 'success' : 'secondary'}>{typeLabels[row.type]}</Badge>
                          {row.kind && row.kind !== 'GENERAL' && <span className="text-xs">{kindLabels[row.kind]}</span>}
                        </span>
                      )}
                      {row.contact && <span>{row.contact}</span>}
                      {row.description && <span>{row.description}</span>}
                      {row.defaultPrice != null && <Badge variant="outline" className="font-mono">Bs {row.defaultPrice}</Badge>}
                      {!row.code && !row.type && !row.contact && !row.description && row.defaultPrice == null && '—'}
                    </TableCell>
                    <TableCell>
                      <Badge variant={row.active ? 'success' : 'secondary'}>
                        {row.active ? 'Activo' : 'Inactivo'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={busy}
                        onClick={(event) => {
                          event.stopPropagation();
                          setError('');
                          setMessage('');
                          setForm({ entry: row });
                        }}
                      >
                        <Pencil className="size-3.5" />
                        Editar
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
          {cursor && (
            <div className="pt-3">
              <Button variant="outline" size="sm" disabled={busy} onClick={() => void load(inactive, cursor)}>
                Cargar más
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={Boolean(form)}
        onClose={() => setForm(undefined)}
        title={form?.entry ? `Editar · ${form.entry.name}` : `Nuevo en ${catalogLabels[catalog]}`}
        description={catalogDescriptions[catalog]}
        className="max-h-[90dvh] max-w-2xl overflow-y-auto"
      >
        {form && (
          <CatalogForm
            catalog={catalog}
            entry={form.entry}
            save={save}
            cancel={() => setForm(undefined)}
            fail={fail}
          />
        )}
      </Dialog>
    </div>
  );
}

function CompanyForm({ onExpired, onCompanyName }: { onExpired: OnExpired; onCompanyName: (name: string) => void }) {
  const [company, setCompany] = useState<CompanySettings>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const { error, setError, fail } = useCatalogFeedback(onExpired);

  const load = useCallback(() => {
    setError('');
    return catalogApi.company().then(setCompany).catch(fail);
  }, [fail, setError]);

  useEffect(() => { void load(); }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setMessage('');
    try {
      const saved = await catalogApi.saveCompany({
        name: blank(form.get('name')),
        legalName: blank(form.get('legalName')),
        nit: blank(form.get('nit')) || null,
        contact: blank(form.get('contact')) || null,
      });
      setCompany(saved);
      onCompanyName(saved.name);
      setMessage('Configuración guardada.');
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      {error && <Alert variant="destructive">{error}</Alert>}
      {message && <Alert variant="success">{message}</Alert>}

      <Card>
        <CardHeader>
          <CardTitle>Configuración de empresa</CardTitle>
          <CardDescription>Datos fiscales y de contacto de la organización.</CardDescription>
        </CardHeader>
        <CardContent>
          {company ? (
            <form className="space-y-5" onSubmit={(event) => void submit(event)} aria-busy={busy}>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="comp-name">Nombre comercial *</Label>
                  <Input id="comp-name" name="name" defaultValue={company.name} required maxLength={120} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="comp-legal">Razón social *</Label>
                  <Input id="comp-legal" name="legalName" defaultValue={company.legalName} required maxLength={160} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="comp-nit">NIT</Label>
                  <Input id="comp-nit" name="nit" defaultValue={company.nit ?? ''} maxLength={40} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="comp-contact">Contacto</Label>
                  <Input id="comp-contact" name="contact" defaultValue={company.settings?.contact ?? ''} maxLength={250} />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
                <span className="text-xs text-muted-foreground">
                  Zona horaria: <Badge variant="outline" className="ml-1 font-mono">{company.timezone}</Badge>
                </span>
                <Button type="submit" disabled={busy}>
                  <Save className="size-4" />
                  {busy ? 'Guardando…' : 'Guardar configuración'}
                </Button>
              </div>
            </form>
          ) : error ? (
            <Button variant="outline" size="sm" onClick={() => void load()}>
              <RefreshCw className="size-3.5" />
              Reintentar
            </Button>
          ) : (
            <p role="status" className="py-4 text-sm text-muted-foreground">Cargando configuración…</p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function CatalogAdmin({ onExpired, onCompanyName }: { onExpired: OnExpired; onCompanyName: (name: string) => void }) {
  const [selected, select] = useState<CatalogKey | 'company'>('financial-categories');

  return (
    <section className="space-y-5" aria-labelledby="catalog-title">
      <div>
        <h1 id="catalog-title" className="text-2xl font-bold tracking-tight">Catálogos y configuración</h1>
        <p className="text-sm text-muted-foreground">
          Administra los catálogos operativos y los datos generales de tu empresa.
        </p>
      </div>

      <div className="grid gap-5 lg:grid-cols-[240px_minmax(0,1fr)]">
        <nav className="flex flex-wrap gap-1 lg:flex-col" aria-label="Secciones de catálogos">
          {catalogs.map((catalog) => {
            const Icon = catalogIcons[catalog];
            const active = selected === catalog;
            return (
              <button
                key={catalog}
                type="button"
                onClick={() => select(catalog)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors',
                  active
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                <Icon className="size-4 shrink-0" />
                <span className="truncate">{catalogLabels[catalog]}</span>
              </button>
            );
          })}
          <Separator className="my-1.5 hidden lg:block" />
          <button
            type="button"
            onClick={() => select('company')}
            className={cn(
              'inline-flex cursor-pointer items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors',
              selected === 'company'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <Settings className="size-4 shrink-0" />
            <span className="truncate">Empresa</span>
          </button>
        </nav>

        <div className="min-w-0">
          {selected === 'company'
            ? <CompanyForm onExpired={onExpired} onCompanyName={onCompanyName} />
            : <CatalogList key={selected} catalog={selected} onExpired={onExpired} />}
        </div>
      </div>
    </section>
  );
}
