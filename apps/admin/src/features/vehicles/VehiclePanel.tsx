import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  Camera,
  Download,
  Eye,
  FileText,
  Gauge,
  Pencil,
  Plus,
  Search,
  Truck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Select } from '../../components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { cn } from '../../lib/utils';
import { ApiError, errorMessage } from '../auth/api';
import { catalogApi } from '../catalogs/api';
import type { Entry } from '../catalogs/api';
import { odometerSourceLabels, vehicleApi, vehicleOwnerships, vehicleStates } from './api';
import type { Assignment, Document, OdometerSource, Reading, Vehicle, VehicleOwnership, VehicleStatus } from './api';
import { VehicleForm } from './VehicleForm';

type LoadPage<T> = (cursor?: string) => Promise<{ data: T[]; nextCursor: string | null }>;
type Driver = { id: string; name: string; emailNormalized: string };

const dateTime = new Intl.DateTimeFormat('es-BO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/La_Paz' });
const localTime = (value: string) => dateTime.format(new Date(value));
const kmFormat = new Intl.NumberFormat('es-BO');

function statusBadgeVariant(status: VehicleStatus): 'success' | 'warning' | 'secondary' | 'destructive' {
  if (status === 'ACTIVE') return 'success';
  if (status === 'MAINTENANCE') return 'warning';
  if (status === 'OUT_OF_SERVICE') return 'destructive';
  return 'secondary';
}

function usePage<T>(loadPage: LoadPage<T>, fail: (error: unknown) => void) {
  const [rows, setRows] = useState<T[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [loading, setLoading] = useState(true);
  const load = useCallback(async (after?: string) => {
    setLoading(true);
    try {
      const { data, nextCursor } = await loadPage(after);
      setRows((old) => (after ? [...old, ...data] : data));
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
  if (loading) return <p role="status" className="py-2 text-sm text-muted-foreground">Cargando…</p>;
  if (!cursor) return null;
  return (
    <div className="pt-2">
      <Button type="button" variant="outline" size="sm" onClick={() => void load(cursor)}>
        Cargar más
      </Button>
    </div>
  );
}

function VehiclePhotoPanel({ vehicle, manage, onChange, fail, notify }: {
  vehicle: Vehicle; manage: boolean; onChange: () => Promise<void>;
  fail: (failure: unknown) => void; notify: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState<string>();
  const [loadingPhoto, setLoadingPhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const { id, plate } = vehicle;
  const photoId = vehicle.photo?.id;

  useEffect(() => {
    if (!photoId) {
      setUrl(undefined);
      setLoadingPhoto(false);
      return;
    }
    let active = true;
    let objectUrl: string | undefined;
    setLoadingPhoto(true);
    void vehicleApi.downloadPhoto(id).then((file) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(file);
      setUrl(objectUrl);
    }).catch((failure: unknown) => {
      if (active) {
        setUrl(undefined);
        fail(failure);
      }
    }).finally(() => {
      if (active) setLoadingPhoto(false);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [fail, id, photoId]);

  async function attach(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = new FormData(form).get('photo');
    if (!(file instanceof File) || !file.size || file.size > 4 * 1024 * 1024) {
      fail(new ApiError(400, 'Selecciona una imagen de hasta 4 MiB.'));
      return;
    }
    setSaving(true);
    try {
      const hadPhoto = Boolean(vehicle.photo);
      await vehicleApi.uploadPhoto(id, file);
      form.reset();
      setEditing(false);
      await onChange();
      notify(hadPhoto ? 'Foto actualizada.' : 'Foto registrada.');
    } catch (failure) { fail(failure); }
    finally { setSaving(false); }
  }

  if (!vehicle.photo) {
    return (
      <div className="space-y-3 rounded-lg border border-dashed border-border bg-muted/20 p-4">
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Camera className="size-4" />
          <span>Este vehículo aún no tiene fotografía registrada.</span>
        </div>
        {manage && (
          <form
            className="flex flex-wrap items-end gap-3"
            aria-busy={saving}
            onSubmit={(event) => void attach(event)}
          >
            <div className="min-w-[220px] flex-1 space-y-1.5">
              <Label htmlFor="vehicle-photo-upload">Foto del vehículo (JPG, PNG o WebP, máx. 4 MiB)</Label>
              <Input id="vehicle-photo-upload" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required disabled={saving} />
            </div>
            <Button type="submit" variant="outline" size="sm" disabled={saving}>
              <Upload className="size-3.5" />
              {saving ? 'Guardando…' : 'Subir foto'}
            </Button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-medium">
          <Camera className="size-4 text-muted-foreground" />
          Fotografía del vehículo
        </span>
        {manage && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => setEditing((current) => !current)}
          >
            <Pencil className="size-3.5" />
            {editing ? 'Cancelar' : 'Cambiar foto'}
          </Button>
        )}
      </div>
      {loadingPhoto && !url ? (
        <p role="status" className="text-sm text-muted-foreground">Cargando foto…</p>
      ) : url ? (
        <img
          src={url}
          alt={`Foto del vehículo ${plate}`}
          className="block max-h-72 w-full rounded-lg border border-border bg-background/60 object-contain"
        />
      ) : null}
      {manage && editing && (
        <form
          className="flex flex-wrap items-end gap-3 border-t border-border pt-3"
          aria-busy={saving}
          onSubmit={(event) => void attach(event)}
        >
          <div className="min-w-[220px] flex-1 space-y-1.5">
            <Label htmlFor="vehicle-photo-replace">Nueva foto (JPG, PNG o WebP, máx. 4 MiB)</Label>
            <Input id="vehicle-photo-replace" name="photo" type="file" accept="image/jpeg,image/png,image/webp" required disabled={saving} />
          </div>
          <Button type="submit" size="sm" disabled={saving}>
            <Upload className="size-3.5" />
            {saving ? 'Guardando…' : 'Guardar nueva foto'}
          </Button>
        </form>
      )}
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
  const [selectedTab, setSelectedTab] = useState<'odometer' | 'documents' | 'assignments'>('odometer');

  const tabs = [
    { id: 'odometer' as const, label: 'Kilometraje', icon: Gauge, visible: true },
    { id: 'documents' as const, label: 'Documentos', icon: FileText, visible: staff },
    { id: 'assignments' as const, label: 'Asignaciones', icon: Users, visible: staff && manage },
  ].filter((t) => t.visible);

  const activeTab = tabs.some((t) => t.id === selectedTab) ? selectedTab : 'odometer';

  return (
    <div className="space-y-5">
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">Resumen de la unidad</span>
          <div className="flex items-center gap-2">
            <Badge variant={vehicle.ownershipType === 'ASSOCIATED' ? 'warning' : 'outline'}>
              {vehicleOwnerships[vehicle.ownershipType ?? 'OWN']}
            </Badge>
            <Badge variant={statusBadgeVariant(vehicle.status)}>{vehicleStates[vehicle.status]}</Badge>
          </div>
        </div>
        <dl className="grid gap-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <dt className="text-xs font-medium text-muted-foreground">Kilometraje actual</dt>
              <dd className="mt-1 text-base font-semibold">
                {vehicle.latestOdometer ? `${kmFormat.format(vehicle.latestOdometer.km)} km` : 'Sin lecturas'}
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <dt className="text-xs font-medium text-muted-foreground">Combustibles</dt>
              <dd className="mt-1 font-medium">
                {vehicle.fuelTypes.map((fuel) => fuel.name).join(', ') || 'Sin registrar'}
              </dd>
            </div>
            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <dt className="text-xs font-medium text-muted-foreground">Capacidad / Color</dt>
              <dd className="mt-1 font-medium">
                {[vehicle.capacityKg ? `${vehicle.capacityKg} kg` : null, vehicle.color].filter(Boolean).join(' · ') || '—'}
              </dd>
            </div>
            {vehicle.ownershipType === 'ASSOCIATED' ? (
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <dt className="text-xs font-medium text-muted-foreground">Propietario asociado</dt>
                <dd className="mt-1 font-medium">
                  {[vehicle.ownerName, vehicle.ownerContact].filter(Boolean).join(' · ') || '—'}
                </dd>
              </div>
            ) : (
              <div className="rounded-lg border border-border bg-muted/20 p-3">
                <dt className="text-xs font-medium text-muted-foreground">Compra</dt>
                <dd className="mt-1 font-medium">
                  {vehicle.purchaseAmount != null ? `Bs ${vehicle.purchaseAmount}` : '—'}
                  {vehicle.purchaseSupplier ? ` · ${vehicle.purchaseSupplier}` : ''}
                </dd>
              </div>
            )}
          </dl>

          {vehicle.notes && (
            <div className="rounded-lg border border-border bg-muted/20 p-3 text-sm">
              <p className="text-xs font-medium text-muted-foreground">Notas</p>
              <p className="mt-1">{vehicle.notes}</p>
            </div>
          )}

          <VehiclePhotoPanel vehicle={vehicle} manage={manage} onChange={onChange} fail={fail} notify={notify} />
      </div>

      {tabs.length > 1 && (
        <div className="flex flex-wrap gap-1.5 border-b border-border pb-2" role="tablist" aria-label="Secciones del vehículo">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => setSelectedTab(tab.id)}
                className={cn(
                  'inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors',
                  isActive
                    ? 'bg-primary text-primary-foreground shadow-xs'
                    : 'text-muted-foreground hover:bg-accent hover:text-foreground',
                )}
              >
                <Icon className="size-4" />
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {activeTab === 'odometer' && <Odometer vehicleId={vehicle.id} manage={manage} onChange={onChange} fail={fail} notify={notify} />}
      {activeTab === 'documents' && <Documents vehicleId={vehicle.id} manage={manage} fail={fail} notify={notify} />}
      {activeTab === 'assignments' && <Assignments vehicleId={vehicle.id} fail={fail} notify={notify} />}
    </div>
  );
}

function Odometer({ vehicleId, manage, onChange, fail, notify }: {
  vehicleId: string; manage: boolean; onChange: () => Promise<void>; fail: (failure: unknown) => void; notify: (message: string) => void;
}) {
  const load = useCallback((cursor?: string) => vehicleApi.odometer(vehicleId, cursor), [vehicleId]);
  const items = usePage<Reading>(load, fail);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ id: string; km: number; occurredAt: string; source: OdometerSource; isReplacement: boolean; notes: string | null }>();

  async function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget;
    const data = new FormData(element);
    const km = Number(data.get('km'));
    const occurredAt = new Date(`${String(data.get('occurredAt'))}:00-04:00`).toISOString();
    const source = (String(data.get('source') ?? 'MANUAL') || 'MANUAL') as OdometerSource;
    const isReplacement = data.get('isReplacement') === 'on';
    const notes = String(data.get('notes') ?? '').trim() || null;
    const input = pending?.km === km && pending.occurredAt === occurredAt
      ? pending : { id: crypto.randomUUID(), km, occurredAt, source, isReplacement, notes };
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

  async function voidReading(readingId: string) {
    const reason = window.prompt('Justificación para anular esta lectura (mín. 3 caracteres):');
    if (!reason || reason.trim().length < 3) return;
    setBusy(true);
    try {
      await vehicleApi.voidOdometer(vehicleId, readingId, reason.trim());
      await items.load();
      await onChange();
      notify('Lectura anulada y auditada.');
    } catch (error) { fail(error); }
    finally { setBusy(false); }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Historial centralizado de kilometraje</CardTitle>
        <CardDescription>Lecturas desde combustible, mantenimiento, viajes, inspecciones y registro manual (America/La_Paz).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {manage && (
          <form className="grid gap-3 rounded-lg border border-border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-4 sm:items-end" onSubmit={(event) => void add(event)} aria-busy={busy}>
            <div className="space-y-1.5">
              <Label htmlFor="odo-km">Kilómetros *</Label>
              <Input id="odo-km" name="km" type="number" min={0} max={2147483647} placeholder="Ej. 125400" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="odo-at">Fecha y hora (Bolivia) *</Label>
              <Input id="odo-at" name="occurredAt" type="datetime-local" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="odo-src">Origen</Label>
              <Select id="odo-src" name="source" defaultValue="MANUAL">
                {Object.entries(odometerSourceLabels).map(([val, label]) => (
                  <option key={val} value={val}>{label}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="odo-notes">Observaciones</Label>
              <Input id="odo-notes" name="notes" maxLength={300} placeholder="Opcional" />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground sm:col-span-2 lg:col-span-3">
              <input type="checkbox" name="isReplacement" className="size-4 accent-primary" />
              <span>Reemplazo de odómetro (permite reiniciar o registrar valor menor)</span>
            </label>
            <Button type="submit" disabled={busy}>
              <Plus className="size-4" />
              {busy ? 'Guardando…' : 'Registrar lectura'}
            </Button>
          </form>
        )}

        {!items.loading && !items.rows.length ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Sin lecturas registradas.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Fecha y hora</TableHead>
                <TableHead>Kilometraje</TableHead>
                <TableHead>Origen</TableHead>
                <TableHead>Observaciones</TableHead>
                {manage && <TableHead className="text-right">Acción</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {items.rows.map((reading) => (
                <TableRow key={reading.id}>
                  <TableCell className="text-muted-foreground">{localTime(reading.occurredAt)}</TableCell>
                  <TableCell className="font-mono font-medium">
                    <span>{kmFormat.format(reading.km)} km</span>
                    {reading.anomalyFlag && <Badge variant="warning" className="ml-2">Salto inusual</Badge>}
                    {reading.isReplacement && <Badge variant="secondary" className="ml-2">Reemplazo</Badge>}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{odometerSourceLabels[reading.source ?? 'MANUAL']}</Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">{reading.notes ?? '—'}</TableCell>
                  {manage && (
                    <TableCell className="text-right">
                      <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void voidReading(reading.id)}>
                        Anular
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <More {...items} />
      </CardContent>
    </Card>
  );
}

function Documents({ vehicleId, manage, fail, notify }: {
  vehicleId: string; manage: boolean; fail: (failure: unknown) => void; notify: (message: string) => void;
}) {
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
    if (!(file instanceof File) || !file.size || file.size > 4 * 1024 * 1024) {
      fail(new ApiError(400, 'Selecciona un archivo de hasta 4 MiB.'));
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
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Documentos del vehículo</CardTitle>
        <CardDescription>SOAT, inspección técnica, pólizas y respaldos digitales.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {manage && (
          <form className="grid gap-3 rounded-lg border border-border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-5 sm:items-end" onSubmit={(event) => void add(event)} aria-busy={busy}>
            <div className="space-y-1.5">
              <Label htmlFor="doc-type">Tipo *</Label>
              <Select id="doc-type" name="documentTypeId" required>
                <option value="">Selecciona un tipo</option>
                {types.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-num">Número *</Label>
              <Input id="doc-num" name="number" required maxLength={120} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-issued">Emisión</Label>
              <Input id="doc-issued" name="issuedOn" type="date" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="doc-expires">Vencimiento</Label>
              <Input id="doc-expires" name="expiresOn" type="date" />
            </div>
            <Button type="submit" disabled={busy || !types.length}>
              <Plus className="size-4" />
              {busy ? 'Guardando…' : 'Registrar'}
            </Button>
          </form>
        )}

        {!items.loading && !items.rows.length ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Sin documentos registrados.</p>
        ) : (
          <div className="space-y-2.5">
            {items.rows.map((doc) => (
              <div key={doc.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3.5 text-sm">
                <div className="space-y-0.5">
                  <p className="font-medium">
                    {doc.documentType.name} <span className="font-mono text-muted-foreground">· {doc.number}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {doc.issuedOn ? `Emisión: ${doc.issuedOn}` : 'Sin fecha de emisión'}
                    {doc.expiresOn ? ` · Vence: ${doc.expiresOn}` : ''}
                  </p>
                </div>
                {doc.attachment ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={fileBusy}
                    aria-label={`Descargar archivo del documento ${doc.number}`}
                    onClick={() => void download(doc)}
                  >
                    <Download className="size-3.5" />
                    Descargar
                  </Button>
                ) : manage && (
                  <form className="flex flex-wrap items-center gap-2" onSubmit={(event) => void attach(event, doc.id)}>
                    <Input
                      type="file"
                      name="attachment"
                      aria-label={`Archivo para ${doc.number}`}
                      accept="application/pdf,image/jpeg,image/png,image/webp"
                      required
                      disabled={fileBusy}
                      className="h-8 w-56 text-xs"
                    />
                    <Button type="submit" variant="outline" size="sm" disabled={fileBusy}>
                      <Upload className="size-3.5" />
                      Adjuntar
                    </Button>
                  </form>
                )}
              </div>
            ))}
          </div>
        )}
        <More {...items} />
      </CardContent>
    </Card>
  );
}

function todayLaPaz() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function formatDateOnly(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : iso.slice(0, 10);
}

function Assignments({ vehicleId, fail, notify }: {
  vehicleId: string; fail: (failure: unknown) => void; notify: (message: string) => void;
}) {
  const load = useCallback((cursor?: string) => vehicleApi.assignments(vehicleId, cursor), [vehicleId]);
  const assignments = usePage<Assignment>(load, fail);
  const drivers = usePage<Driver>(vehicleApi.drivers, fail);
  const [busy, setBusy] = useState(false);
  const [revoking, setRevoking] = useState<Assignment | null>(null);
  const [revokeDate, setRevokeDate] = useState(todayLaPaz);
  const [revokeReason, setRevokeReason] = useState('');

  async function assign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const userId = String(data.get('userId') ?? '');
    const assignedAt = String(data.get('assignedAt') ?? '').trim();
    if (!userId || !assignedAt) return;
    setBusy(true);
    try {
      await vehicleApi.assign(vehicleId, userId, assignedAt);
      form.reset();
      await assignments.load();
      notify('Conductor asignado.');
    } catch (error) { fail(error); }
    finally { setBusy(false); }
  }

  async function confirmRevoke(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!revoking) return;
    const reason = revokeReason.trim();
    if (reason.length < 3) {
      fail(new ApiError(400, 'Indica el motivo de revocación (mínimo 3 caracteres).'));
      return;
    }
    setBusy(true);
    try {
      await vehicleApi.revoke(vehicleId, revoking.userId, {
        revokedAt: revokeDate || undefined,
        reason,
      });
      setRevoking(null);
      setRevokeReason('');
      await assignments.load();
      notify('Asignación revocada.');
    } catch (error) { fail(error); }
    finally { setBusy(false); }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Asignaciones de conductores</CardTitle>
        <CardDescription>Historial de conductores asignados a esta unidad, con fechas y motivo de revocación.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <form className="flex flex-wrap items-end gap-3 rounded-lg border border-border bg-muted/20 p-4" onSubmit={(event) => void assign(event)} aria-busy={busy}>
          <div className="min-w-[220px] flex-1 space-y-1.5">
            <Label htmlFor="assign-driver">Conductor *</Label>
            <Select id="assign-driver" name="userId" required>
              <option value="">Selecciona un conductor</option>
              {drivers.rows.map(({ id, name, emailNormalized }) => (
                <option key={id} value={id}>{name} ({emailNormalized})</option>
              ))}
            </Select>
          </div>
          <div className="w-44 space-y-1.5">
            <Label htmlFor="assign-date">Fecha de asignación *</Label>
            <Input id="assign-date" name="assignedAt" type="date" defaultValue={todayLaPaz()} required />
          </div>
          <Button type="submit" disabled={busy || !drivers.rows.length}>
            <Plus className="size-4" />
            Asignar conductor
          </Button>
        </form>
        <More {...drivers} />

        {revoking && (
          <form
            className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4"
            onSubmit={(event) => void confirmRevoke(event)}
            aria-busy={busy}
          >
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">
                Revocar asignación de {revoking.membership.user.name}
              </p>
              <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => setRevoking(null)}>
                Cancelar
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="revoke-date">Fecha de revocación *</Label>
                <Input
                  id="revoke-date"
                  type="date"
                  value={revokeDate}
                  min={revoking.assignedAt.slice(0, 10)}
                  onChange={(event) => setRevokeDate(event.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="revoke-reason">Motivo de revocación *</Label>
                <Input
                  id="revoke-reason"
                  value={revokeReason}
                  onChange={(event) => setRevokeReason(event.target.value)}
                  placeholder="Ej. Reasignación a otra unidad, licencia o baja temporal"
                  minLength={3}
                  maxLength={500}
                  required
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setRevoking(null)}>
                Cancelar
              </Button>
              <Button type="submit" variant="destructive" size="sm" disabled={busy}>
                {busy ? 'Revocando…' : 'Confirmar revocación'}
              </Button>
            </div>
          </form>
        )}

        {!assignments.loading && !assignments.rows.length ? (
          <p className="py-4 text-center text-sm text-muted-foreground">Sin asignaciones registradas.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Conductor</TableHead>
                <TableHead>Asignado</TableHead>
                <TableHead>Revocado / Motivo</TableHead>
                <TableHead>Estado</TableHead>
                <TableHead className="text-right">Acción</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {assignments.rows.map((assignment) => (
                <TableRow key={assignment.id}>
                  <TableCell className="font-medium">{assignment.membership.user.name}</TableCell>
                  <TableCell className="whitespace-nowrap font-mono text-xs">{formatDateOnly(assignment.assignedAt)}</TableCell>
                  <TableCell className="text-xs">
                    {assignment.revokedAt ? (
                      <div className="space-y-0.5">
                        <span className="font-mono">{formatDateOnly(assignment.revokedAt)}</span>
                        {assignment.revokeReason && (
                          <p className="text-muted-foreground">{assignment.revokeReason}</p>
                        )}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant={assignment.revokedAt ? 'secondary' : 'success'}>
                      {assignment.revokedAt ? 'Revocada' : 'Vigente'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    {!assignment.revokedAt && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => {
                          setRevoking(assignment);
                          setRevokeDate(todayLaPaz());
                          setRevokeReason('');
                        }}
                      >
                        Revocar
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
        <More {...assignments} />
      </CardContent>
    </Card>
  );
}

export function VehiclePanel({ manage, staff, onExpired }: {
  manage: boolean; staff: boolean; onExpired: (message: string) => void;
}) {
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [ownershipFilter, setOwnershipFilter] = useState<VehicleOwnership | ''>('');
  const [selected, setSelected] = useState<Vehicle>();
  const [editing, setEditing] = useState(false);

  const fail = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 401) onExpired('Tu sesión venció. Vuelve a iniciar sesión.');
    else setError(errorMessage(failure));
  }, [onExpired]);

  const notify = useCallback((text: string) => {
    setError('');
    setMessage(text);
  }, []);

  const load = useCallback(
    (cursor?: string) => vehicleApi.list(cursor, search, ownershipFilter || undefined),
    [search, ownershipFilter],
  );
  const items = usePage<Vehicle>(load, fail);

  async function save(data: Record<string, unknown>) {
    try {
      setSelected(await vehicleApi.save(data, selected?.id));
      setEditing(false);
      notify('Vehículo guardado.');
      await items.load();
    } catch (failure) { fail(failure); }
  }

  async function reloadSelected() {
    if (!selected) return;
    setSelected(await vehicleApi.detail(selected.id));
    await items.load();
  }

  const activeCount = items.rows.filter((v) => v.status === 'ACTIVE').length;
  const maintenanceCount = items.rows.filter((v) => v.status === 'MAINTENANCE').length;
  const otherCount = items.rows.length - activeCount - maintenanceCount;

  return (
    <section className="space-y-5" aria-labelledby="vehicle-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="vehicle-title" className="text-2xl font-bold tracking-tight">Vehículos</h1>
          <p className="text-sm text-muted-foreground">
            Gestión de flota, lecturas de kilometraje, documentos y conductores asignados.
          </p>
        </div>
        {manage && (
          <Button onClick={() => { setError(''); setMessage(''); setSelected(undefined); setEditing(true); }}>
            <Plus className="size-4" />
            Nuevo vehículo
          </Button>
        )}
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}
      {message && <Alert variant="success">{message}</Alert>}

      <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Unidades cargadas</CardDescription>
                <CardTitle className="text-2xl">{items.rows.length}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Activos</CardDescription>
                <CardTitle className="text-2xl text-emerald-600 dark:text-emerald-400">{activeCount}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>En mantenimiento</CardDescription>
                <CardTitle className="text-2xl text-amber-600 dark:text-amber-400">{maintenanceCount}</CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Inactivos / Fuera de servicio</CardDescription>
                <CardTitle className="text-2xl text-muted-foreground">{otherCount}</CardTitle>
              </CardHeader>
            </Card>
          </div>

          <Card>
            <CardHeader className="pb-3">
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  setSearch(searchInput.trim());
                }}
              >
                <div className="relative min-w-[220px] flex-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    name="search"
                    maxLength={40}
                    value={searchInput}
                    onChange={(event) => setSearchInput(event.target.value)}
                    placeholder="Buscar por placa o código…"
                    className="pl-9"
                  />
                </div>
                <Select
                  aria-label="Filtrar por propiedad"
                  value={ownershipFilter}
                  onChange={(event) => setOwnershipFilter(event.target.value as VehicleOwnership | '')}
                  className="w-40"
                >
                  <option value="">Todos</option>
                  <option value="OWN">Propios</option>
                  <option value="ASSOCIATED">Asociados</option>
                </Select>
                <Button type="submit" variant="secondary" size="sm">Buscar</Button>
                {(search || ownershipFilter) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => { setSearchInput(''); setSearch(''); setOwnershipFilter(''); }}
                  >
                    <X className="size-3.5" />
                    Limpiar
                  </Button>
                )}
              </form>
            </CardHeader>
            <CardContent>
              {!items.loading && !items.rows.length ? (
                <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
                  <div className="flex size-12 items-center justify-center rounded-full bg-muted text-muted-foreground">
                    <Truck className="size-6" />
                  </div>
                  <div>
                    <p className="font-medium">No hay vehículos disponibles</p>
                    <p className="text-sm text-muted-foreground">
                      {search ? 'Prueba con otro criterio de búsqueda.' : 'Registra el primer vehículo de tu flota para comenzar.'}
                    </p>
                  </div>
                  {manage && !search && (
                    <Button size="sm" onClick={() => setEditing(true)}>
                      <Plus className="size-4" />
                      Nuevo vehículo
                    </Button>
                  )}
                </div>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Placa / Código</TableHead>
                      <TableHead>Vehículo</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Propiedad</TableHead>
                      <TableHead>Kilometraje</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Acciones</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {items.rows.map((item) => (
                      <TableRow key={item.id}>
                        <TableCell>
                          <div className="font-mono font-semibold">{item.plate}</div>
                          <div className="text-xs text-muted-foreground">{item.code}</div>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{item.brand} {item.model}</div>
                          {item.year && <div className="text-xs text-muted-foreground">{item.year}</div>}
                        </TableCell>
                        <TableCell className="text-muted-foreground">{item.vehicleType.name}</TableCell>
                        <TableCell>
                          <Badge variant={item.ownershipType === 'ASSOCIATED' ? 'warning' : 'outline'}>
                            {vehicleOwnerships[item.ownershipType ?? 'OWN']}
                          </Badge>
                          {item.ownershipType === 'ASSOCIATED' && item.ownerName && (
                            <div className="mt-0.5 text-xs text-muted-foreground">{item.ownerName}</div>
                          )}
                        </TableCell>
                        <TableCell className="font-mono text-sm">
                          {item.latestOdometer ? `${kmFormat.format(item.latestOdometer.km)} km` : '—'}
                        </TableCell>
                        <TableCell>
                          <Badge variant={statusBadgeVariant(item.status)}>{vehicleStates[item.status]}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => setSelected(item)}
                              title="Ver detalle"
                            >
                              <Eye className="size-4" />
                            </Button>
                            {manage && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setError('');
                                  setMessage('');
                                  setSelected(item);
                                  setEditing(true);
                                }}
                                title="Editar vehículo"
                              >
                                <Pencil className="size-4" />
                              </Button>
                            )}
                          </div>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              <More {...items} />
            </CardContent>
          </Card>
        </>

      <Dialog
        open={editing}
        onClose={() => setEditing(false)}
        title={selected ? `Editar vehículo ${selected.plate}` : 'Nuevo vehículo'}
        description="Completa los datos básicos, técnicos y de compra de la unidad."
        className="max-h-[90dvh] max-w-3xl overflow-y-auto"
      >
        {editing && (
          <VehicleForm
            current={selected}
            onSave={save}
            onCancel={() => setEditing(false)}
            onError={fail}
          />
        )}
      </Dialog>

      <Dialog
        open={Boolean(selected) && !editing}
        onClose={() => setSelected(undefined)}
        title={selected ? `${selected.plate} · ${selected.brand} ${selected.model}` : 'Detalle del vehículo'}
        description={selected ? `Código ${selected.code} · ${selected.vehicleType.name}${selected.year ? ` · ${selected.year}` : ''}` : undefined}
        className="max-h-[90dvh] max-w-4xl overflow-y-auto"
      >
        {selected && !editing && (
          <VehicleDetails
            vehicle={selected}
            manage={manage}
            staff={staff}
            onChange={reloadSelected}
            fail={fail}
            notify={notify}
          />
        )}
      </Dialog>
    </section>
  );
}
