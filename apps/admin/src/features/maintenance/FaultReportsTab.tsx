import { useState } from 'react';
import type { FormEvent } from 'react';
import { ClipboardPlus, MapPin, Plus } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Select } from '../../components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import type { Entry } from '../catalogs/api';
import type { Vehicle } from '../vehicles/api';
import {
  availabilityLabels,
  faultSeverityLabels,
  faultStatusLabels,
  maintenanceApi,
  workshopKindLabels,
} from './api';
import type {
  FaultReport,
  FaultReportStatus,
  FaultSeverity,
  Workshop,
} from './api';

function severityVariant(severity: FaultSeverity): 'success' | 'secondary' | 'warning' | 'destructive' {
  if (severity === 'CRITICAL') return 'destructive';
  if (severity === 'HIGH') return 'warning';
  if (severity === 'MEDIUM') return 'secondary';
  return 'success';
}

function todayBo() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function FaultReportsTab({
  faults,
  vehicles,
  categories,
  workshops,
  maintenanceTypes,
  manage,
  busy,
  onReload,
  onError,
  onSuccess,
}: {
  faults: FaultReport[];
  vehicles: Vehicle[];
  categories: Entry[];
  workshops: Workshop[];
  maintenanceTypes: Entry[];
  manage: boolean;
  busy: boolean;
  onReload: () => Promise<void>;
  onError: (failure: unknown) => void;
  onSuccess: (msg: string) => void;
}) {
  const [showForm, setShowForm] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [showGroupForm, setShowGroupForm] = useState(false);
  const [gpsLat, setGpsLat] = useState('');
  const [gpsLng, setGpsLng] = useState('');
  const [saving, setSaving] = useState(false);

  function captureGps() {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLat(pos.coords.latitude.toFixed(6));
        setGpsLng(pos.coords.longitude.toFixed(6));
      },
      () => undefined,
      { timeout: 8000 },
    );
  }

  async function submitFault(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const km = String(form.get('odometerKm') ?? '').trim();
    setSaving(true);
    try {
      await maintenanceApi.createFaultReport({
        vehicleId: String(form.get('vehicleId') ?? ''),
        categoryId: String(form.get('categoryId') ?? '').trim() || null,
        odometerKm: km ? Number(km) : null,
        gpsLat: gpsLat ? Number(gpsLat) : null,
        gpsLng: gpsLng ? Number(gpsLng) : null,
        gpsLabel: String(form.get('gpsLabel') ?? '').trim() || null,
        description: String(form.get('description') ?? '').trim(),
        severity: String(form.get('severity') ?? 'MEDIUM'),
        availability: String(form.get('availability') ?? 'OPERATIONAL'),
        tripReference: String(form.get('tripReference') ?? '').trim() || null,
        observations: String(form.get('observations') ?? '').trim() || null,
      });
      setShowForm(false);
      setGpsLat('');
      setGpsLng('');
      onSuccess('Reporte de falla registrado.');
      await onReload();
    } catch (failure) {
      onError(failure);
    } finally {
      setSaving(false);
    }
  }

  async function changeStatus(id: string, status: FaultReportStatus) {
    setSaving(true);
    try {
      await maintenanceApi.updateFaultReport(id, { status });
      onSuccess(`Estado actualizado a "${faultStatusLabels[status]}".`);
      await onReload();
    } catch (failure) {
      onError(failure);
    } finally {
      setSaving(false);
    }
  }

  async function submitGroupOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selectedIds.length) return;
    const form = new FormData(event.currentTarget);
    setSaving(true);
    try {
      await maintenanceApi.createOrderFromFaults({
        faultIds: selectedIds,
        title: String(form.get('title') ?? '').trim() || undefined,
        workshopId: String(form.get('workshopId') ?? '').trim() || null,
        maintenanceTypeId: String(form.get('maintenanceTypeId') ?? '').trim() || null,
        serviceDate: String(form.get('serviceDate') ?? todayBo()),
        notes: String(form.get('notes') ?? '').trim() || null,
      });
      setSelectedIds([]);
      setShowGroupForm(false);
      onSuccess(`Orden de trabajo generada agrupando ${selectedIds.length} reporte(s) de falla.`);
      await onReload();
    } catch (failure) {
      onError(failure);
    } finally {
      setSaving(false);
    }
  }

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  return (
    <div className="space-y-4">
      {showForm && (
        <Card>
          <CardHeader>
            <CardTitle>Nuevo reporte de falla o avería</CardTitle>
            <CardDescription>Registra incidencias detectadas en ruta o inspección para su evaluación y generación de orden.</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(event) => void submitFault(event)} aria-busy={saving}>
              <div className="space-y-1.5">
                <Label htmlFor="fr-veh">Vehículo *</Label>
                <Select id="fr-veh" name="vehicleId" required>
                  <option value="">Selecciona vehículo</option>
                  {vehicles.map((v) => <option key={v.id} value={v.id}>{v.code} · {v.plate} ({v.brand})</option>)}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fr-cat">Categoría de la falla</Label>
                <Select id="fr-cat" name="categoryId" defaultValue="">
                  <option value="">Selecciona categoría</option>
                  {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fr-sev">Nivel de gravedad *</Label>
                <Select id="fr-sev" name="severity" defaultValue="MEDIUM">
                  <option value="LOW">Bajo · Sin afectación operativa</option>
                  <option value="MEDIUM">Medio · Revisión programada</option>
                  <option value="HIGH">Alto · Evaluación prioritaria</option>
                  <option value="CRITICAL">Crítico · Inmovilización inmediata</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fr-avail">Disponibilidad operativa *</Label>
                <Select id="fr-avail" name="availability" defaultValue="OPERATIONAL">
                  <option value="OPERATIONAL">Operativo</option>
                  <option value="LIMITED">Con restricción</option>
                  <option value="OUT_OF_SERVICE">Fuera de servicio</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fr-km">Kilometraje (opcional)</Label>
                <Input id="fr-km" name="odometerKm" type="number" min={0} placeholder="Ej. 24500" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fr-trip">Viaje / asignación relacionada</Label>
                <Input id="fr-trip" name="tripReference" maxLength={150} placeholder="Ej. Ruta Santa Cruz - Montero" />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="fr-gps">Ubicación GPS / Referencia</Label>
                <div className="flex gap-2">
                  <Input id="fr-gps" name="gpsLabel" maxLength={200} placeholder="Ej. Km 14 Doble Vía La Guardia" />
                  <Button type="button" variant="outline" size="sm" onClick={captureGps}>
                    <MapPin className="size-3.5" />
                    GPS
                  </Button>
                </div>
                {gpsLat && gpsLng && <p className="text-xs text-muted-foreground">Coordenadas: {gpsLat}, {gpsLng}</p>}
              </div>
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <Label htmlFor="fr-desc">Descripción del problema *</Label>
                <Input id="fr-desc" name="description" required minLength={3} maxLength={2000} placeholder="Ej. Se detecta fuga de refrigerante en manguera superior" />
              </div>
              <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
                <Label htmlFor="fr-obs">Observaciones</Label>
                <Input id="fr-obs" name="observations" maxLength={1000} />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
                <Button type="button" variant="outline" onClick={() => setShowForm(false)}>Cancelar</Button>
                <Button type="submit" disabled={saving}>{saving ? 'Enviando…' : 'Registrar reporte'}</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {showGroupForm && selectedIds.length > 0 && (
        <Card className="border-primary/40">
          <CardHeader>
            <CardTitle>Generar orden de trabajo ({selectedIds.length} reporte(s) seleccionados)</CardTitle>
            <CardDescription>Los reportes deben pertenecer al mismo vehículo. Todos pasarán a estado "Vinculado a orden".</CardDescription>
          </CardHeader>
          <CardContent>
            <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" onSubmit={(event) => void submitGroupOrder(event)} aria-busy={saving}>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="grp-title">Título de la orden (opcional)</Label>
                <Input id="grp-title" name="title" maxLength={180} placeholder="Se genera automáticamente si se deja vacío" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="grp-date">Fecha programada *</Label>
                <Input id="grp-date" name="serviceDate" type="date" defaultValue={todayBo()} required />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="grp-ws">Taller / Mecánico</Label>
                <Select id="grp-ws" name="workshopId" defaultValue="">
                  <option value="">Sin asignar</option>
                  {workshops.map((w) => <option key={w.id} value={w.id}>{w.name} ({workshopKindLabels[w.kind]})</option>)}
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="grp-mt">Tipo de mantenimiento</Label>
                <Select id="grp-mt" name="maintenanceTypeId" defaultValue="">
                  <option value="">Selecciona tipo</option>
                  {maintenanceTypes.map((mt) => <option key={mt.id} value={mt.id}>{mt.name}</option>)}
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="grp-notes">Notas</Label>
                <Input id="grp-notes" name="notes" maxLength={1000} />
              </div>
              <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-4">
                <Button type="button" variant="outline" onClick={() => setShowGroupForm(false)}>Cancelar</Button>
                <Button type="submit" disabled={saving}>
                  <ClipboardPlus className="size-4" />
                  {saving ? 'Creando orden…' : 'Crear orden de trabajo'}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>Reportes de fallas y averías</CardTitle>
            <CardDescription>Evalúa incidencias reportadas y agrupa uno o varios reportes del mismo vehículo en una orden de trabajo.</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            {manage && selectedIds.length > 0 && (
              <Button size="sm" variant="secondary" onClick={() => setShowGroupForm(true)}>
                <ClipboardPlus className="size-4" />
                Generar orden ({selectedIds.length})
              </Button>
            )}
            <Button size="sm" onClick={() => setShowForm((v) => !v)}>
              <Plus className="size-4" />
              Reportar falla
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {faults.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">No hay reportes de fallas registrados.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  {manage && <TableHead className="w-8" />}
                  <TableHead>Fecha / Vehículo</TableHead>
                  <TableHead>Falla y categoría</TableHead>
                  <TableHead>Gravedad</TableHead>
                  <TableHead>Disponibilidad</TableHead>
                  <TableHead>Estado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {faults.map((fault) => (
                  <TableRow key={fault.id}>
                    {manage && (
                      <TableCell>
                        {!fault.order && (
                          <input
                            type="checkbox"
                            className="size-4 accent-primary"
                            checked={selectedIds.includes(fault.id)}
                            onChange={() => toggleSelect(fault.id)}
                            aria-label={`Seleccionar reporte ${fault.description}`}
                          />
                        )}
                      </TableCell>
                    )}
                    <TableCell>
                      <div className="font-mono font-semibold">{fault.vehicle.plate}</div>
                      <div className="text-xs text-muted-foreground">
                        {new Date(fault.reportedAt).toLocaleString('es-BO', { dateStyle: 'short', timeStyle: 'short' })} · {fault.reporter.name}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="font-medium">{fault.description}</div>
                      <div className="text-xs text-muted-foreground">
                        {[
                          fault.category?.name,
                          fault.odometerKm != null ? `${fault.odometerKm} km` : null,
                          fault.gpsLabel,
                          fault.tripReference,
                          fault.order ? `Orden: ${fault.order.title}` : null,
                        ].filter(Boolean).join(' · ') || '—'}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={severityVariant(fault.severity)}>{faultSeverityLabels[fault.severity]}</Badge>
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">{availabilityLabels[fault.availability]}</TableCell>
                    <TableCell>
                      {manage ? (
                        <Select
                          value={fault.status}
                          disabled={busy || saving}
                          onChange={(e) => void changeStatus(fault.id, e.target.value as FaultReportStatus)}
                          className="h-8 text-xs"
                        >
                          {Object.entries(faultStatusLabels).map(([val, label]) => (
                            <option key={val} value={val}>{label}</option>
                          ))}
                        </Select>
                      ) : (
                        <Badge variant="outline">{faultStatusLabels[fault.status]}</Badge>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
