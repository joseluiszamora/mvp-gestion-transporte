import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { ApiError, errorMessage } from '../auth/api';
import { catalogApi } from '../catalogs/api';
import type { Entry } from '../catalogs/api';
import { vehicleApi, vehicleStates } from './api';
import type { Assignment, Document, Reading, Vehicle } from './api';
import { VehicleForm } from './VehicleForm';

type LoadPage<T> = (cursor?: string) => Promise<{ data: T[]; nextCursor: string | null }>;
type Driver = { id: string; name: string; emailNormalized: string };
const dateTime = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/La_Paz' });
const localTime = (value: string) => dateTime.format(new Date(value));

function usePage<T>(loadPage: LoadPage<T>, fail: (error: unknown) => void) {
  const [rows, setRows] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [loading, setLoading] = useState(true);
  const load = useCallback(async (after?: string) => {
    setLoading(true);
    try {
      const { data, nextCursor } = await loadPage(after);
      setRows((old) => after ? [...old, ...data] : data);
      setCursor(nextCursor ?? undefined);
    } catch (error) {
      fail(error);
    } finally {
      setLoading(false);
    }
  }, [fail, loadPage]);

  useEffect(() => { void load(); }, [load]);
  return { rows, cursor, loading, load };
}

function More({ cursor, loading, load }: { cursor?: string; loading: boolean; load: (cursor?: string) => Promise<void> }) {
  if (loading) return <p role="status" className="text-sm text-muted-foreground">Cargando…</p>;
  if (!cursor) return null;
  return <button type="button" className="auth-link" onClick={() => void load(cursor)}>Ver más</button>;
}

function VehiclePhotoPanel({ vehicle, manage, onChange, fail, notify }: {
  vehicle: Vehicle; manage: boolean; onChange: () => Promise<void>;
  fail: (failure: unknown) => void; notify: (message: string) => void;
}) {
  const [preview, setPreview] = useState(false);
  const [url, setUrl] = useState<string>();
  const [saving, setSaving] = useState(false);
  const { id, plate } = vehicle;

  useEffect(() => {
    if (!preview) return;
    let active = true;
    let objectUrl: string | undefined;
    void vehicleApi.downloadPhoto(id).then((file) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(file);
      setUrl(objectUrl);
    }).catch((failure: unknown) => {
      if (active) {
        setPreview(false);
        setUrl(undefined);
        fail(failure);
      }
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fail, id, preview]);

  async function attach(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = new FormData(event.currentTarget).get('photo');
    if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024) {
      fail(new ApiError(400, 'Selecciona una imagen de hasta 10 MiB.'));
      return;
    }
    setSaving(true);
    try {
      await vehicleApi.uploadPhoto(id, file);
      await onChange();
      notify('Foto registrada.');
    } catch (failure) { fail(failure); }
    finally { setSaving(false); }
  }

  if (!vehicle.photo) return manage ? (
    <form className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end" aria-busy={saving}
      onSubmit={(event) => void attach(event)}>
      <label>Foto del vehículo<input name="photo" type="file" accept="image/jpeg,image/png,image/webp" required disabled={saving} /></label>
      <button className="auth-link" disabled={saving}>{saving ? 'Guardando…' : 'Adjuntar foto'}</button>
    </form>
  ) : null;

  return (
    <div className="space-y-2">
      <button type="button" className="auth-link" aria-expanded={preview} onClick={() => {
        if (preview) setUrl(undefined);
        setPreview(!preview);
      }}>{preview ? 'Ocultar foto' : 'Ver foto'}</button>
      {preview && (url
        ? <img src={url} alt={`Foto del vehículo ${plate}`} className="block max-h-72 max-w-full rounded-lg object-contain" />
        : <p role="status" className="text-sm text-muted-foreground">Cargando foto…</p>)}
    </div>
  );
}

function VehicleDetails({ vehicle, manage, staff, onChange, fail, notify }: {
  vehicle: Vehicle;
  manage: boolean;
  staff: boolean;
  onChange: () => Promise<void>;
  fail: (failure: unknown) => void;
  notify: (message: string) => void;
}) {
  const [selected, select] = useState<'odometer' | 'documents' | 'assignments'>('odometer');
  return (
    <div className="space-y-4">
      <h3 className="font-semibold">{vehicle.brand} {vehicle.model} · {vehicle.plate}</h3>
      <dl className="grid gap-2 text-sm sm:grid-cols-2">
        <div><dt>Código</dt><dd>{vehicle.code}</dd></div>
        <div><dt>Estado</dt><dd>{vehicleStates[vehicle.status]}</dd></div>
        <div><dt>Tipo de vehículo</dt><dd>{vehicle.vehicleType.name}</dd></div>
        <div><dt>Combustibles</dt><dd>{vehicle.fuelTypes.map((fuel) => fuel.name).join(', ') || 'Sin registrar'}</dd></div>
        <div><dt>Kilometraje</dt><dd>{vehicle.latestOdometer ? `${vehicle.latestOdometer.km} km` : 'Sin lecturas'}</dd></div>
        {vehicle.purchaseAmount != null && <div><dt>Importe de compra</dt><dd>Bs {vehicle.purchaseAmount}</dd></div>}
      </dl>
      <VehiclePhotoPanel vehicle={vehicle} manage={manage} onChange={onChange} fail={fail} notify={notify} />
      {staff && (
        <label>Sección del vehículo
          <select value={selected} onChange={(event) => select(event.target.value as typeof selected)}>
            <option value="odometer">Kilometraje</option><option value="documents">Documentos</option>
            {manage && <option value="assignments">Asignaciones</option>}
          </select>
        </label>
      )}
      {selected === 'odometer' && <Odometer vehicleId={vehicle.id} manage={manage} onChange={onChange} fail={fail} notify={notify} />}
      {selected === 'documents' && <Documents vehicleId={vehicle.id} manage={manage} fail={fail} notify={notify} />}
      {selected === 'assignments' && <Assignments vehicleId={vehicle.id} fail={fail} notify={notify} />}
    </div>
  );
}

function Odometer({ vehicleId, manage, onChange, fail, notify }: {
  vehicleId: string; manage: boolean; onChange: () => Promise<void>; fail: (failure: unknown) => void; notify: (message: string) => void;
}) {
  const load = useCallback((cursor?: string) => vehicleApi.odometer(vehicleId, cursor), [vehicleId]);
  const items = usePage<Reading>(load, fail);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ id: string; km: number; occurredAt: string }>();
  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const data = new FormData(element);
    const km = Number(data.get('km'));
    const occurredAt = new Date(`${String(data.get('occurredAt'))}:00-04:00`).toISOString();
    const input = pending?.km === km && pending.occurredAt === occurredAt
      ? pending : { id: crypto.randomUUID(), km, occurredAt };
    setPending(input);
    setBusy(true);
    try {
      await vehicleApi.readOdometer(vehicleId, input);
      setPending(undefined);
      element.reset();
      await items.load();
      await onChange();
      notify('Lectura de kilometraje registrada.');
    } catch (error) { fail(error); }
    finally { setBusy(false); }
  }
  return (
    <div className="space-y-3">
      <h4 className="font-medium">Historial de kilometraje</h4>
      {manage && (
        <form className="space-y-3" onSubmit={(event) => void add(event)} aria-busy={busy}>
          <label>Kilómetros<input name="km" type="number" min={0} max={2147483647} required /></label>
          <label>Fecha y hora de la lectura (Bolivia)<input name="occurredAt" type="datetime-local" required /></label>
          <button className="auth-submit" disabled={busy}>{busy ? 'Guardando…' : 'Registrar lectura'}</button>
        </form>
      )}
      {!items.loading && !items.rows.length && <p className="text-sm">Sin lecturas registradas.</p>}
      <ul className="space-y-2 text-sm">
        {items.rows.map(({ id, km, occurredAt }) => <li key={id}>{km} km · {localTime(occurredAt)}</li>)}
      </ul>
      <More {...items} />
    </div>
  );
}

function Documents({ vehicleId, manage, fail, notify }: { vehicleId: string; manage: boolean; fail: (failure: unknown) => void; notify: (message: string) => void }) {
  const load = useCallback((cursor?: string) => vehicleApi.documents(vehicleId, cursor), [vehicleId]);
  const items = usePage<Document>(load, fail);
  const [types, setTypes] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(false);
  const [fileBusy, setFileBusy] = useState(false);
  const [pending, setPending] = useState<{ key: string; id: string }>();
  useEffect(() => {
    if (manage) void catalogApi.options().then(({ catalogs }) => setTypes(catalogs['document-types'])).catch(fail);
  }, [fail, manage]);

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const data = new FormData(element);
    const fields = {
      number: String(data.get('number')).trim(), documentTypeId: String(data.get('documentTypeId')),
      issuedOn: data.get('issuedOn') || null, expiresOn: data.get('expiresOn') || null,
    };
    const key = JSON.stringify(fields);
    const id = pending?.key === key ? pending.id : crypto.randomUUID();
    setPending({ key, id });
    setBusy(true);
    try {
      await vehicleApi.document(vehicleId, { id, ...fields });
      notify('Documento registrado.');
      setPending(undefined);
      element.reset();
      await items.load();
    } catch (error) { fail(error); }
    finally { setBusy(false); }
  }

  async function attach(event: FormEvent<HTMLFormElement>, documentId: string) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get('attachment');
    if (!(file instanceof File) || !file.size || file.size > 10 * 1024 * 1024) {
      fail(new ApiError(400, 'Selecciona un archivo de hasta 10 MiB.'));
      return;
    }
    setFileBusy(true);
    try {
      await vehicleApi.uploadDocumentFile(vehicleId, documentId, file);
      form.reset();
      notify('Archivo adjuntado.');
      await items.load();
    } catch (error) { fail(error); }
    finally { setFileBusy(false); }
  }

  async function download(doc: Document) {
    if (!doc.attachment) return;
    setFileBusy(true);
    try {
      const blob = await vehicleApi.downloadDocumentFile(vehicleId, doc.id);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `documento-${doc.attachment.id}.${doc.attachment.mime.split('/')[1]}`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      notify('Descarga iniciada.');
    } catch (error) { fail(error); }
    finally { setFileBusy(false); }
  }
  return (
    <div className="space-y-3">
      <h4 className="font-medium">Documentos del vehículo</h4>
      {manage && (
        <form className="space-y-3" onSubmit={(event) => void add(event)} aria-busy={busy}>
          <label>Tipo de documento
            <select name="documentTypeId" required>
              <option value="">Selecciona un tipo</option>
              {types.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label>Número de documento<input name="number" required maxLength={120} /></label>
          <label>Fecha de emisión<input name="issuedOn" type="date" /></label>
          <label>Fecha de vencimiento<input name="expiresOn" type="date" /></label>
          <button className="auth-submit" disabled={busy || !types.length}>{busy ? 'Guardando…' : 'Registrar documento'}</button>
        </form>
      )}
      {!items.loading && !items.rows.length && <p className="text-sm">Sin documentos registrados.</p>}
      <ul className="space-y-2 break-words text-sm">
        {items.rows.map((doc) => (
          <li key={doc.id}>
            {doc.documentType.name} · {doc.number}
            {doc.issuedOn && ` · Emisión ${doc.issuedOn}`}{doc.expiresOn && ` · Vence ${doc.expiresOn}`}
            {doc.attachment ? (
              <div>
                <button type="button" className="auth-link" disabled={fileBusy}
                  aria-label={`Descargar archivo del documento ${doc.number}`} onClick={() => void download(doc)}>Descargar archivo</button>
              </div>
            ) : manage && (
              <form className="my-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
                onSubmit={(event) => void attach(event, doc.id)}>
                <label>Archivo para {doc.number}
                  <input type="file" name="attachment" accept="application/pdf,image/jpeg,image/png,image/webp" required disabled={fileBusy} />
                </label>
                <button className="auth-link" disabled={fileBusy}>Adjuntar archivo</button>
              </form>
            )}
          </li>
        ))}
      </ul>
      <More {...items} />
    </div>
  );
}

function Assignments({ vehicleId, fail, notify }: { vehicleId: string; fail: (failure: unknown) => void; notify: (message: string) => void }) {
  const load = useCallback((cursor?: string) => vehicleApi.assignments(vehicleId, cursor), [vehicleId]);
  const assignments = usePage<Assignment>(load, fail);
  const drivers = usePage<Driver>(vehicleApi.drivers, fail);
  const [busy, setBusy] = useState(false);

  async function change(userId: string, revoke: boolean) {
    setBusy(true);
    try {
      if (revoke) await vehicleApi.revoke(vehicleId, userId);
      else await vehicleApi.assign(vehicleId, userId);
      await assignments.load();
      notify(revoke ? 'Asignación revocada.' : 'Conductor asignado.');
    } catch (error) { fail(error); }
    finally { setBusy(false); }
  }

  function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const userId = String(new FormData(form).get('userId') ?? '');
    if (userId) void change(userId, false).then(() => form.reset());
  }
  return (
    <div className="space-y-3">
      <h4 className="font-medium">Asignaciones</h4>
      <form className="space-y-3" onSubmit={assign} aria-busy={busy}>
        <label>Conductor
          <select name="userId" required>
            <option value="">Selecciona un conductor</option>
            {drivers.rows.map(({ id, name, emailNormalized }) => <option key={id} value={id}>{name} ({emailNormalized})</option>)}
          </select>
        </label>
        <More {...drivers} />
        <button className="auth-submit" disabled={busy || !drivers.rows.length}>Asignar conductor</button>
      </form>
      {!assignments.loading && !assignments.rows.length && <p className="text-sm">Sin asignaciones.</p>}
      <ul className="space-y-2 text-sm">
        {assignments.rows.map((assignment) => (
          <li key={assignment.id} className="flex flex-wrap justify-between gap-2">
            <span>{assignment.membership.user.name} · {assignment.revokedAt ? 'Revocada' : 'Vigente'}</span>
            {!assignment.revokedAt &&
              <button className="auth-link" disabled={busy} onClick={() => void change(assignment.userId, true)}>Revocar</button>}
          </li>
        ))}
      </ul>
      <More {...assignments} />
    </div>
  );
}

export function VehiclePanel({ manage, staff, onExpired }: {
  manage: boolean; staff: boolean; onExpired: (message: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const fail = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 401) onExpired('Tu sesión venció. Vuelve a iniciar sesión.');
    else setError(errorMessage(failure));
  }, [onExpired]);
  return (
    <section className="mt-7 border-t border-current/15 pt-5" aria-labelledby="vehicle-title">
      <h2 id="vehicle-title" className="mb-4 text-lg font-semibold">Vehículos</h2>
      {error && <p role="alert" className="mb-3 rounded-lg bg-red-500/10 p-3 text-sm">{error}</p>}
      {message && <p role="status" className="mb-3 rounded-lg bg-emerald-500/10 p-3 text-sm">{message}</p>}
      {open ? <VehicleList manage={manage} staff={staff} fail={fail} notify={(text) => { setError(''); setMessage(text); }} />
        : <button className="auth-link" onClick={() => setOpen(true)}>Ver vehículos</button>}
    </section>
  );
}

function VehicleList({ manage, staff, fail, notify }: {
  manage: boolean; staff: boolean; fail: (failure: unknown) => void; notify: (message: string) => void;
}) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Vehicle>();
  const [editing, edit] = useState(false);
  const load = useCallback((cursor?: string) => vehicleApi.list(cursor, search), [search]);
  const items = usePage<Vehicle>(load, fail);

  async function save(data: Record<string, unknown>) {
    try {
      setSelected(await vehicleApi.save(data, selected?.id));
      edit(false);
      notify('Vehículo guardado.');
      await items.load();
    } catch (error) { fail(error); }
  }

  async function reloadSelected() {
    if (!selected) return;
    setSelected(await vehicleApi.detail(selected.id));
    await items.load();
  }

  if (editing) return <VehicleForm current={selected} onSave={save} onCancel={() => edit(false)} onError={fail} />;
  if (selected) return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4">
        <button className="auth-link" onClick={() => setSelected(undefined)}>Volver al listado</button>
        {manage && <button className="auth-link" onClick={() => edit(true)}>Editar vehículo</button>}
      </div>
      <VehicleDetails vehicle={selected} manage={manage} staff={staff} onChange={reloadSelected} fail={fail} notify={notify} />
    </div>
  );

  return (
    <div className="space-y-4">
      <form className="flex flex-wrap items-end gap-3" onSubmit={(event) => {
        event.preventDefault();
        setSearch(String(new FormData(event.currentTarget).get('search') ?? '').trim());
      }}>
        <label className="grow">Buscar por código o placa<input name="search" maxLength={40} defaultValue={search} /></label>
        <button className="auth-link pb-3">Buscar</button>
      </form>
      {manage && <button className="auth-link" onClick={() => edit(true)}>Nuevo vehículo</button>}
      {!items.loading && !items.rows.length && <p className="text-sm">No hay vehículos disponibles.</p>}
      <ul className="space-y-2">
        {items.rows.map((item) => (
          <li key={item.id}>
            <button className="flex w-full flex-wrap justify-between gap-2 rounded-lg border border-current/20 p-3 text-left"
              onClick={() => setSelected(item)}>
              <span>{item.plate} · {item.brand} {item.model}</span>
              <span className="text-sm text-muted-foreground">{vehicleStates[item.status]}</span>
            </button>
          </li>
        ))}
      </ul>
      <More {...items} />
    </div>
  );
}
