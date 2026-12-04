import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, errorMessage } from '../auth/api';
import { catalogApi, catalogLabels, catalogs } from './api';
import type { CatalogKey, CompanySettings, Entry } from './api';

type OnExpired = (message: string) => void;
const blank = (value: FormDataEntryValue | null) => String(value ?? '').trim();
const typeLabels = { INCOME: 'Ingreso', EXPENSE: 'Egreso' };
const kindLabels = { GENERAL: 'General', FUEL: 'Combustible', PART: 'Repuesto' };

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
      data.parentId = blank(form.get('parentId')) || null;
      if (!entry) {
        data.type = type;
        data.kind = type === 'INCOME' ? 'GENERAL' : form.get('kind') as Entry['kind'];
      }
    }
    if (fuels) data.unitId = blank(form.get('unitId'));
    if (catalog === 'units') data.code = blank(form.get('code'));
    if (catalog === 'suppliers') data.contact = blank(form.get('contact')) || null;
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
    <form className="space-y-4" aria-busy={busy} onSubmit={(event) => void submit(event)}>
      <h3 className="font-semibold">{entry ? 'Editar registro' : 'Nuevo registro'}</h3>
      <label>Nombre <input name="name" defaultValue={entry?.name} required maxLength={120} /></label>
      {catalog === 'units' && (
        <label>Código <input name="code" defaultValue={entry?.code} required maxLength={16} /></label>
      )}
      {catalog === 'suppliers' && (
        <label>Contacto <input name="contact" defaultValue={entry?.contact ?? ''} maxLength={250} /></label>
      )}
      {financial && (
        <>
          {entry ? <p className="text-sm">{typeLabels[type]} · {kindLabels[entry.kind ?? 'GENERAL']}</p> : (
            <label>Tipo
              <select value={type} onChange={(event) => setType(event.target.value as typeof type)}>
                <option value="INCOME">Ingreso</option><option value="EXPENSE">Egreso</option>
              </select>
            </label>
          )}
          {!entry && type === 'EXPENSE' && (
            <label>Clase
              <select name="kind"><option value="GENERAL">General</option><option value="FUEL">Combustible</option><option value="PART">Repuesto</option></select>
            </label>
          )}
          <label>Categoría superior
            <select key={type} name="parentId" defaultValue={entry?.parentId ?? ''} disabled={!options}>
              <option value="">Sin categoría superior</option>
              {entry?.parentId && !parents.some((item) => item.id === entry.parentId) &&
                <option value={entry.parentId}>Categoría superior actual</option>}
              {parents.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
            </select>
          </label>
        </>
      )}
      {fuels && (
        <label>Unidad de medida
          <select name="unitId" defaultValue={entry?.unitId ?? ''} required disabled={!options}>
            <option value="">Selecciona una unidad</option>
            {entry?.unitId && !units.some((item) => item.id === entry.unitId) &&
              <option value={entry.unitId}>Unidad actual</option>}
            {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name} ({unit.code})</option>)}
          </select>
        </label>
      )}
      <label className="flex items-center gap-2">
        <input type="checkbox" name="active" className="catalog-check" defaultChecked={entry?.active ?? true} /> Activo
      </label>
      <button className="auth-submit" disabled={busy || ((financial || fuels) && !options)}>
        {busy ? 'Guardando…' : 'Guardar'}
      </button>
      <button type="button" className="auth-link" disabled={busy} onClick={cancel}>Cancelar</button>
    </form>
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
      setRows((previous) => after ? [...(previous ?? []), ...result.data] : result.data);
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
    <div className="mt-4 space-y-4">
      {error && <p className="rounded-lg bg-red-500/10 p-3 text-sm" role="alert">{error}</p>}
      {message && <p className="rounded-lg bg-emerald-500/10 p-3 text-sm" role="status">{message}</p>}
      {form ? (
        <CatalogForm catalog={catalog} entry={form.entry} save={save} cancel={() => setForm(undefined)} fail={fail} />
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2">
              <input type="checkbox" className="catalog-check" checked={inactive} disabled={busy}
                onChange={(event) => { setInactive(event.target.checked); void load(event.target.checked); }} />
              Incluir inactivos
            </label>
            <button className="auth-link" disabled={busy} onClick={() => { setMessage(''); setError(''); setForm({}); }}>Nuevo registro</button>
          </div>
          {!rows && busy && <p role="status">Cargando catálogo…</p>}
          {!rows && error && <button className="auth-link" onClick={() => void load(inactive)}>Reintentar</button>}
          {rows?.length === 0 && <p className="text-sm text-muted-foreground">No hay registros en este catálogo.</p>}
          <ul className="space-y-2">
            {rows?.map((row) => (
              <li key={row.id}>
                <button className="flex w-full flex-wrap justify-between gap-2 rounded-lg border border-current/20 p-3 text-left"
                  disabled={busy} onClick={() => { setError(''); setMessage(''); setForm({ entry: row }); }}>
                  <span className="break-words font-medium">{row.name}{row.code ? ` (${row.code})` : ''}</span>
                  <span className="text-sm text-muted-foreground">{row.type ? `${typeLabels[row.type]} · ` : ''}{row.active ? 'Activo' : 'Inactivo'}</span>
                </button>
              </li>
            ))}
          </ul>
          {cursor && <button className="auth-link" disabled={busy} onClick={() => void load(inactive, cursor)}>Ver más</button>}
        </>
      )}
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
    <div className="mt-4 space-y-4">
      {error && <p role="alert" className="rounded-lg bg-red-500/10 p-3 text-sm">{error}</p>}
      {message && <p role="status" className="rounded-lg bg-emerald-500/10 p-3 text-sm">{message}</p>}
      {company ? (
        <form className="space-y-4" onSubmit={(event) => void submit(event)} aria-busy={busy}>
          <label>Nombre <input name="name" defaultValue={company.name} required maxLength={120} /></label>
          <label>Razón social <input name="legalName" defaultValue={company.legalName} required maxLength={160} /></label>
          <label>NIT <input name="nit" defaultValue={company.nit ?? ''} maxLength={40} /></label>
          <label>Contacto <input name="contact" defaultValue={company.settings?.contact ?? ''} maxLength={250} /></label>
          <p className="text-sm text-muted-foreground">Zona horaria: {company.timezone}</p>
          <button className="auth-submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar configuración'}</button>
        </form>
      ) : error ? <button className="auth-link" onClick={() => void load()}>Reintentar</button> : <p role="status">Cargando configuración…</p>}
    </div>
  );
}

export function CatalogAdmin({ onExpired, onCompanyName }: { onExpired: OnExpired; onCompanyName: (name: string) => void }) {
  const [selected, select] = useState<CatalogKey | 'company'>();
  return (
    <section className="mt-7 border-t border-current/15 pt-5" aria-labelledby="catalog-title">
      <h2 id="catalog-title" className="mb-4 text-lg font-semibold">Catálogos y configuración</h2>
      <label>Selecciona una sección
        <select value={selected ?? ''} onChange={(event) => select((event.target.value || undefined) as typeof selected)}>
          <option value="">Elige una sección</option>
          {catalogs.map((catalog) => <option key={catalog} value={catalog}>{catalogLabels[catalog]}</option>)}
          <option value="company">Configuración de empresa</option>
        </select>
      </label>
      {selected === 'company' ? <CompanyForm onExpired={onExpired} onCompanyName={onCompanyName} />
        : selected && <CatalogList key={selected} catalog={selected} onExpired={onExpired} />}
    </section>
  );
}
