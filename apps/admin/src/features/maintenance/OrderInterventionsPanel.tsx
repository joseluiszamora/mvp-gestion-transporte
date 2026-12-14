import { useState } from 'react';
import type { FormEvent } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Select } from '../../components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import type { Entry } from '../catalogs/api';
import { maintenanceApi } from './api';
import type { MaintenanceOrder } from './api';

export function OrderInterventionsPanel({
  order,
  maintenanceTypes,
  manage,
  onUpdated,
  onClose,
  onError,
  onSuccess,
}: {
  order: MaintenanceOrder;
  maintenanceTypes: Entry[];
  manage: boolean;
  onUpdated: (updated: MaintenanceOrder) => void;
  onClose: () => void;
  onError: (failure: unknown) => void;
  onSuccess: (msg: string) => void;
}) {
  const [showAdd, setShowAdd] = useState(false);
  const [saving, setSaving] = useState(false);
  const canEdit = manage && order.status !== 'CLOSED' && order.status !== 'CANCELLED';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const km = String(form.get('odometerKm') ?? '').trim();
    const str = (key: string) => String(form.get(key) ?? '').trim() || null;
    setSaving(true);
    try {
      const updated = await maintenanceApi.addIntervention(order.id, {
        description: String(form.get('description') ?? '').trim(),
        maintenanceTypeId: str('maintenanceTypeId'),
        diagnosis: str('diagnosis'),
        failureCause: str('failureCause'),
        workDone: str('workDone'),
        technician: str('technician'),
        startedOn: str('startedOn'),
        finishedOn: str('finishedOn'),
        odometerKm: km ? Number(km) : null,
        cost: String(form.get('cost') ?? '').trim() || '0.00',
        result: str('result'),
        recommendations: str('recommendations'),
        warrantyUntil: str('warrantyUntil'),
      });
      setShowAdd(false);
      onUpdated(updated);
      onSuccess('Intervención registrada en la orden de trabajo.');
    } catch (failure) {
      onError(failure);
    } finally {
      setSaving(false);
    }
  }

  async function remove(interventionId: string) {
    setSaving(true);
    try {
      const updated = await maintenanceApi.deleteIntervention(order.id, interventionId);
      onUpdated(updated);
      onSuccess('Intervención eliminada.');
    } catch (failure) {
      onError(failure);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="border-primary/40">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
        <div>
          <CardTitle>Intervenciones · {order.orderNumber}</CardTitle>
          <CardDescription>
            {order.vehicle.plate} · {order.title} · Total mano de obra intervenciones: <strong>Bs {order.servicesTotal}</strong>
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          {canEdit && (
            <Button size="sm" onClick={() => setShowAdd((v) => !v)}>
              <Plus className="size-4" />
              Agregar intervención
            </Button>
          )}
          <Button size="icon" variant="ghost" onClick={onClose} aria-label="Cerrar panel de intervenciones">
            <X className="size-4" />
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {showAdd && canEdit && (
          <form className="grid gap-3 rounded-lg border border-border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(event) => void submit(event)} aria-busy={saving}>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="int-desc">Servicio / trabajo realizado *</Label>
              <Input id="int-desc" name="description" required maxLength={200} placeholder="Ej. Cambio de aceite / Reparación de fuga" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-type">Tipo de mantenimiento</Label>
              <Select id="int-type" name="maintenanceTypeId" defaultValue="">
                <option value="">Selecciona tipo</option>
                {maintenanceTypes.map((mt) => <option key={mt.id} value={mt.id}>{mt.name}</option>)}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-cost">Mano de obra (BOB) *</Label>
              <Input id="int-cost" name="cost" inputMode="decimal" defaultValue="0.00" required />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-tech">Técnico responsable</Label>
              <Input id="int-tech" name="technician" maxLength={120} placeholder="Nombre del mecánico" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-km">Kilometraje</Label>
              <Input id="int-km" name="odometerKm" type="number" min={0} defaultValue={order.odometerKm ?? ''} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-start">Fecha de inicio</Label>
              <Input id="int-start" name="startedOn" type="date" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-end">Fecha de finalización</Label>
              <Input id="int-end" name="finishedOn" type="date" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-war">Garantía hasta</Label>
              <Input id="int-war" name="warrantyUntil" type="date" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-diag">Diagnóstico</Label>
              <Input id="int-diag" name="diagnosis" maxLength={500} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-cause">Causa de la falla</Label>
              <Input id="int-cause" name="failureCause" maxLength={500} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="int-res">Resultado</Label>
              <Input id="int-res" name="result" maxLength={500} placeholder="Ej. Resuelto satisfactoriamente" />
            </div>
            <div className="space-y-1.5 sm:col-span-2 lg:col-span-3">
              <Label htmlFor="int-rec">Recomendaciones</Label>
              <Input id="int-rec" name="recommendations" maxLength={500} />
            </div>
            <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
              <Button type="button" variant="outline" onClick={() => setShowAdd(false)}>Cancelar</Button>
              <Button type="submit" disabled={saving}>{saving ? 'Guardando…' : 'Guardar intervención'}</Button>
            </div>
          </form>
        )}

        {order.services.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">
            Esta orden todavía no tiene intervenciones detalladas. Puedes mezclar trabajos preventivos, correctivos e inspecciones.
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Trabajo realizado</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Técnico / Fechas</TableHead>
                <TableHead>Resultado / Garantía</TableHead>
                <TableHead className="text-right">Mano de obra</TableHead>
                {canEdit && <TableHead className="w-10" />}
              </TableRow>
            </TableHeader>
            <TableBody>
              {order.services.map((svc) => (
                <TableRow key={svc.id}>
                  <TableCell>
                    <div className="font-medium">{svc.description}</div>
                    {(svc.diagnosis || svc.failureCause) && (
                      <div className="text-xs text-muted-foreground">
                        {[svc.diagnosis ? `Diag: ${svc.diagnosis}` : null, svc.failureCause ? `Causa: ${svc.failureCause}` : null].filter(Boolean).join(' · ')}
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">{svc.maintenanceType?.name ?? 'General'}</Badge>
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    <div>{svc.technician ?? '—'}</div>
                    {(svc.startedOn || svc.finishedOn) && (
                      <div>{[svc.startedOn, svc.finishedOn].filter(Boolean).join(' → ')}</div>
                    )}
                  </TableCell>
                  <TableCell className="text-xs text-muted-foreground">
                    <div>{svc.result ?? '—'}</div>
                    {svc.warrantyUntil && <div>Garantía: {svc.warrantyUntil}</div>}
                  </TableCell>
                  <TableCell className="text-right font-mono font-semibold">Bs {svc.cost}</TableCell>
                  {canEdit && (
                    <TableCell className="text-right">
                      <Button size="icon" variant="ghost" disabled={saving} onClick={() => void remove(svc.id)} aria-label="Eliminar intervención">
                        <Trash2 className="size-3.5 text-destructive" />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
