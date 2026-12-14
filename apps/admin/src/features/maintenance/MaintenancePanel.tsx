import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Plus,
  Trash2,
  Wrench,
} from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../components/ui/card';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Select } from '../../components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { cn } from '../../lib/utils';
import { ApiError, errorMessage } from '../auth/api';
import { catalogApi } from '../catalogs/api';
import type { Entry } from '../catalogs/api';
import { movementApi, movementLabels } from '../movements/api';
import type { FundingSource } from '../movements/api';
import { vehicleApi } from '../vehicles/api';
import type { Vehicle } from '../vehicles/api';
import {
  maintenanceApi,
  maintenanceStatusLabels,
  maintenanceTypeLabels,
  workshopKindLabels,
} from './api';
import type {
  MaintenanceAlert,
  MaintenanceOrder,
  MaintenancePlan,
  Workshop,
  WorkshopKind,
} from './api';

type TabId = 'alerts' | 'orders' | 'plans' | 'workshops';
type DraftPart = { key: string; name: string; brand: string; quantity: string; unitPrice: string; warrantyUntil: string };

const kmFormat = new Intl.NumberFormat('es-BO');

function todayBo() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

export function MaintenancePanel({
  manage,
  onExpired,
}: {
  manage: boolean;
  onExpired: (message: string) => void;
}) {
  const [tab, setTab] = useState<TabId>('alerts');
  const [alerts, setAlerts] = useState<MaintenanceAlert[]>([]);
  const [orders, setOrders] = useState<MaintenanceOrder[]>([]);
  const [plans, setPlans] = useState<MaintenancePlan[]>([]);
  const [workshops, setWorkshops] = useState<Workshop[]>([]);
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [categories, setCategories] = useState<Entry[]>([]);
  const [maintenanceTypes, setMaintenanceTypes] = useState<Entry[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<Entry[]>([]);
  const [users, setUsers] = useState<{ id: string; name: string; emailNormalized: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // Form toggles
  const [showWorkshopForm, setShowWorkshopForm] = useState(false);
  const [showPlanForm, setShowPlanForm] = useState(false);
  const [showOrderForm, setShowOrderForm] = useState(false);
  const [prefillOrder, setPrefillOrder] = useState<{ vehicleId: string; planId: string; title: string } | null>(null);
  const [draftParts, setDraftParts] = useState<DraftPart[]>([]);
  const [completingOrder, setCompletingOrder] = useState<MaintenanceOrder | null>(null);
  const [completePaid, setCompletePaid] = useState(true);
  const [completeFunding, setCompleteFunding] = useState<FundingSource>('COMPANY');

  const fail = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 401) {
      onExpired('Tu sesión venció. Vuelve a iniciar sesión.');
    } else {
      setError(errorMessage(failure));
    }
  }, [onExpired]);

  const loadAll = useCallback(async () => {
    setBusy(true);
    setError('');
    try {
      const [a, o, p, w, v, cats, u] = await Promise.all([
        maintenanceApi.alerts(),
        maintenanceApi.orders(),
        maintenanceApi.plans(),
        maintenanceApi.workshops(),
        vehicleApi.list(),
        catalogApi.options(),
        movementApi.users(),
      ]);
      setAlerts(a.data);
      setOrders(o.data);
      setPlans(p.data);
      setWorkshops(w.data);
      setVehicles(v.data);
      setCategories(cats.catalogs['maintenance-categories'] ?? []);
      setMaintenanceTypes(cats.catalogs['maintenance-types'] ?? []);
      setPaymentMethods(cats.catalogs['payment-methods']);
      setUsers(u.data);
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }, [fail]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function submitWorkshop(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await maintenanceApi.createWorkshop({
        name: String(form.get('name') ?? '').trim(),
        kind: String(form.get('kind') ?? 'WORKSHOP') as WorkshopKind,
        specialty: String(form.get('specialty') ?? '').trim() || null,
        phone: String(form.get('phone') ?? '').trim() || null,
        address: String(form.get('address') ?? '').trim() || null,
        notes: String(form.get('notes') ?? '').trim() || null,
      });
      setShowWorkshopForm(false);
      setMessage('Taller / mecánico registrado.');
      await loadAll();
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }

  async function submitPlan(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const intervalKm = String(form.get('intervalKm') ?? '').trim();
    const intervalDays = String(form.get('intervalDays') ?? '').trim();
    const lastDoneKm = String(form.get('lastDoneKm') ?? '').trim();
    const lastDoneDate = String(form.get('lastDoneDate') ?? '').trim();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await maintenanceApi.createPlan({
        vehicleId: String(form.get('vehicleId') ?? ''),
        name: String(form.get('name') ?? '').trim(),
        intervalKm: intervalKm ? Number(intervalKm) : null,
        intervalDays: intervalDays ? Number(intervalDays) : null,
        lastDoneKm: lastDoneKm ? Number(lastDoneKm) : null,
        lastDoneDate: lastDoneDate || null,
        notes: String(form.get('notes') ?? '').trim() || null,
      });
      setShowPlanForm(false);
      setMessage('Plan preventivo creado con cálculo automático del próximo mantenimiento.');
      await loadAll();
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const odometerKm = String(form.get('odometerKm') ?? '').trim();
    const laborCost = String(form.get('laborCost') ?? '').trim() || '0';
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await maintenanceApi.createOrder({
        vehicleId: String(form.get('vehicleId') ?? ''),
        workshopId: String(form.get('workshopId') ?? '').trim() || null,
        categoryId: String(form.get('categoryId') ?? '').trim() || null,
        maintenanceTypeId: String(form.get('maintenanceTypeId') ?? '').trim() || null,
        planId: String(form.get('planId') ?? '').trim() || null,
        type: String(form.get('type') ?? 'PREVENTIVE'),
        status: String(form.get('status') ?? 'SCHEDULED'),
        title: String(form.get('title') ?? '').trim(),
        serviceDate: String(form.get('serviceDate') ?? todayBo()),
        odometerKm: odometerKm ? Number(odometerKm) : null,
        laborCost,
        diagnosis: String(form.get('diagnosis') ?? '').trim() || null,
        notes: String(form.get('notes') ?? '').trim() || null,
        parts: draftParts
          .filter((p) => p.name.trim())
          .map((p) => ({
            name: p.name.trim(),
            brand: p.brand.trim() || null,
            quantity: p.quantity.trim() || '1',
            unitPrice: p.unitPrice.trim() || '0',
            warrantyUntil: p.warrantyUntil.trim() || null,
          })),
      });
      setShowOrderForm(false);
      setPrefillOrder(null);
      setDraftParts([]);
      setMessage('Orden de mantenimiento registrada.');
      await loadAll();
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }

  async function submitComplete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!completingOrder) return;
    const form = new FormData(event.currentTarget);
    const odometerKm = String(form.get('odometerKm') ?? '').trim();
    const laborCost = String(form.get('laborCost') ?? '').trim();
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await maintenanceApi.completeOrder(completingOrder.id, {
        completedOn: String(form.get('completedOn') ?? todayBo()),
        odometerKm: odometerKm ? Number(odometerKm) : null,
        workDone: String(form.get('workDone') ?? '').trim() || null,
        ...(laborCost ? { laborCost } : {}),
        paid: completePaid,
        paymentMethodId: completePaid ? (String(form.get('paymentMethodId') ?? '').trim() || null) : null,
        fundingSource: completeFunding,
        relatedUserId: completePaid ? (String(form.get('relatedUserId') ?? '').trim() || null) : null,
        reference: completePaid ? (String(form.get('reference') ?? '').trim() || null) : null,
      });
      setCompletingOrder(null);
      setMessage(
        completePaid
          ? 'Orden completada, próximo mantenimiento recalculado y egreso registrado automáticamente.'
          : 'Orden completada y próximo mantenimiento recalculado.',
      );
      await loadAll();
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }

  const overdueCount = alerts.filter((a) => a.severity === 'OVERDUE').length;
  const dueSoonCount = alerts.filter((a) => a.severity === 'DUE_SOON').length;
  const openOrdersCount = orders.filter((o) => o.status === 'SCHEDULED' || o.status === 'IN_PROGRESS').length;

  const tabs: { id: TabId; label: string; icon: typeof Bell; badge?: number }[] = [
    { id: 'alerts', label: 'Alertas', icon: Bell, badge: overdueCount + dueSoonCount },
    { id: 'orders', label: 'Órdenes', icon: ClipboardList, badge: openOrdersCount },
    { id: 'plans', label: 'Planes preventivos', icon: CalendarClock },
    { id: 'workshops', label: 'Talleres y mecánicos', icon: Wrench },
  ];

  return (
    <section className="space-y-5" aria-labelledby="maintenance-title">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 id="maintenance-title" className="text-2xl font-bold tracking-tight">Mantenimientos y reparaciones</h1>
          <p className="text-sm text-muted-foreground">
            Control preventivo, correctivo, talleres, repuestos y estimación automática de próximos servicios.
          </p>
        </div>
        {manage && (
          <Button
            onClick={() => {
              setTab('orders');
              setPrefillOrder(null);
              setDraftParts([]);
              setShowOrderForm(true);
            }}
          >
            <Plus className="size-4" />
            Nueva orden
          </Button>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Mantenimientos vencidos</CardDescription>
            <CardTitle className="text-2xl text-red-600 dark:text-red-400">{overdueCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Próximos (≤ 500 km o 15 días)</CardDescription>
            <CardTitle className="text-2xl text-amber-600 dark:text-amber-400">{dueSoonCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Órdenes abiertas</CardDescription>
            <CardTitle className="text-2xl">{openOrdersCount}</CardTitle>
          </CardHeader>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardDescription>Talleres / mecánicos activos</CardDescription>
            <CardTitle className="text-2xl">{workshops.length}</CardTitle>
          </CardHeader>
        </Card>
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}
      {message && <Alert variant="success">{message}</Alert>}

      <div className="flex flex-wrap gap-1.5 border-b border-border pb-2" role="tablist">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={cn(
                'inline-flex cursor-pointer items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors',
                active
                  ? 'bg-primary text-primary-foreground shadow-xs'
                  : 'text-muted-foreground hover:bg-accent hover:text-foreground',
              )}
            >
              <Icon className="size-4" />
              <span>{item.label}</span>
              {item.badge != null && item.badge > 0 && (
                <span className={cn(
                  'rounded-full px-1.5 py-0.5 text-[11px] font-semibold',
                  active ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-muted text-foreground',
                )}>
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {tab === 'alerts' && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <AlertTriangle className="size-4 text-amber-500" />
              Alertas y estimación de próximos mantenimientos
            </CardTitle>
            <CardDescription>
              Compara cada plan preventivo contra el kilometraje actual y estima fechas según el promedio diario de recorrido.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {alerts.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                No hay planes preventivos activos. Crea uno en la pestaña <strong>Planes preventivos</strong>.
              </p>
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Vehículo</TableHead>
                    <TableHead>Mantenimiento</TableHead>
                    <TableHead>Km actual / Próximo</TableHead>
                    <TableHead>Fecha estimada</TableHead>
                    <TableHead>Estado</TableHead>
                    {manage && <TableHead className="text-right">Acción</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {alerts.map((alert) => (
                    <TableRow key={alert.planId}>
                      <TableCell>
                        <div className="font-mono font-semibold">{alert.vehicle.plate}</div>
                        <div className="text-xs text-muted-foreground">{alert.vehicle.brand} {alert.vehicle.model}</div>
                      </TableCell>
                      <TableCell className="font-medium">{alert.planName}</TableCell>
                      <TableCell className="text-sm">
                        {alert.currentKm != null ? `${kmFormat.format(alert.currentKm)} km` : '—'}
                        {' / '}
                        <span className="font-mono font-semibold">
                          {alert.nextDueKm != null ? `${kmFormat.format(alert.nextDueKm)} km` : '—'}
                        </span>
                        {alert.remainingKm != null && (
                          <div className="text-xs text-muted-foreground">
                            {alert.remainingKm <= 0
                              ? `Excedido por ${kmFormat.format(Math.abs(alert.remainingKm))} km`
                              : `Faltan ${kmFormat.format(alert.remainingKm)} km`}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-sm">
                        {alert.estimatedDueDate ?? '—'}
                        {alert.avgKmPerDay != null && (
                          <div className="text-xs text-muted-foreground">~{alert.avgKmPerDay} km/día</div>
                        )}
                      </TableCell>
                      <TableCell>
                        <Badge variant={alert.severity === 'OVERDUE' ? 'destructive' : alert.severity === 'DUE_SOON' ? 'warning' : 'success'}>
                          {alert.severity === 'OVERDUE' ? 'Vencido' : alert.severity === 'DUE_SOON' ? 'Próximo' : 'Al día'}
                        </Badge>
                      </TableCell>
                      {manage && (
                        <TableCell className="text-right">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setPrefillOrder({ vehicleId: alert.vehicle.id, planId: alert.planId, title: alert.planName });
                              setDraftParts([]);
                              setShowOrderForm(true);
                              setTab('orders');
                            }}
                          >
                            Programar orden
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
      )}

      {tab === 'orders' && (
        <div className="space-y-4">
          {completingOrder && (
            <Card className="border-primary/40">
              <CardHeader>
                <CardTitle>Completar orden · {completingOrder.title}</CardTitle>
                <CardDescription>
                  {completingOrder.vehicle.plate} · Costo actual: Bs {completingOrder.totalCost} (Mano de obra Bs {completingOrder.laborCost} + Repuestos Bs {completingOrder.partsTotal})
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form className="space-y-4" onSubmit={(event) => void submitComplete(event)} aria-busy={busy}>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="cmp-date">Fecha de finalización *</Label>
                      <Input id="cmp-date" name="completedOn" type="date" defaultValue={todayBo()} required />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cmp-km">Kilometraje al completar</Label>
                      <Input id="cmp-km" name="odometerKm" type="number" min={0} defaultValue={completingOrder.odometerKm ?? ''} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="cmp-labor">Mano de obra final (BOB)</Label>
                      <Input id="cmp-labor" name="laborCost" inputMode="decimal" defaultValue={completingOrder.laborCost} />
                    </div>
                    <div className="space-y-1.5 sm:col-span-3">
                      <Label htmlFor="cmp-work">Trabajo realizado</Label>
                      <Input id="cmp-work" name="workDone" maxLength={1000} defaultValue={completingOrder.workDone ?? ''} placeholder="Resumen del trabajo ejecutado" />
                    </div>
                  </div>

                  <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4">
                    <label className="flex cursor-pointer items-center gap-2 text-sm font-medium">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={completePaid}
                        onChange={(event) => setCompletePaid(event.target.checked)}
                      />
                      <span>La orden fue pagada — registrar automáticamente en Egresos</span>
                    </label>
                    {completePaid && (
                      <div className="grid gap-3 pt-1 sm:grid-cols-2 lg:grid-cols-4">
                        <div className="space-y-1.5">
                          <Label htmlFor="cmp-pm">Método de pago *</Label>
                          <Select id="cmp-pm" name="paymentMethodId" required>
                            <option value="">Selecciona método</option>
                            {paymentMethods.map((pm) => <option key={pm.id} value={pm.id}>{pm.name}</option>)}
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="cmp-fund">Origen de fondos</Label>
                          <Select id="cmp-fund" value={completeFunding} onChange={(e) => setCompleteFunding(e.target.value as FundingSource)}>
                            <option value="COMPANY">{movementLabels.COMPANY}</option>
                            <option value="USER_LOAN">{movementLabels.USER_LOAN}</option>
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="cmp-user">Usuario {completeFunding === 'USER_LOAN' ? '*' : '(opcional)'}</Label>
                          <Select id="cmp-user" name="relatedUserId" required={completeFunding === 'USER_LOAN'}>
                            <option value="">Sin usuario</option>
                            {users.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
                          </Select>
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="cmp-ref">Referencia / Recibo</Label>
                          <Input id="cmp-ref" name="reference" maxLength={120} placeholder="Ej. FAC-104" />
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => setCompletingOrder(null)}>Cancelar</Button>
                    <Button type="submit" disabled={busy}>
                      <CheckCircle2 className="size-4" />
                      {busy ? 'Completando…' : 'Confirmar finalización'}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          {showOrderForm && (
            <Card>
              <CardHeader>
                <CardTitle>Nueva orden de mantenimiento</CardTitle>
                <CardDescription>Registra un mantenimiento preventivo o correctivo junto con los repuestos utilizados.</CardDescription>
              </CardHeader>
              <CardContent>
                <form className="space-y-5" onSubmit={(event) => void submitOrder(event)} aria-busy={busy}>
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="ord-vehicle">Vehículo *</Label>
                      <Select id="ord-vehicle" name="vehicleId" defaultValue={prefillOrder?.vehicleId ?? ''} required>
                        <option value="">Selecciona vehículo</option>
                        {vehicles.map((v) => <option key={v.id} value={v.id}>{v.code} · {v.plate} ({v.brand})</option>)}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ord-type">Tipo *</Label>
                      <Select id="ord-type" name="type" defaultValue={prefillOrder ? 'PREVENTIVE' : 'CORRECTIVE'}>
                        <option value="PREVENTIVE">Preventivo</option>
                        <option value="CORRECTIVE">Correctivo</option>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ord-status">Estado inicial</Label>
                      <Select id="ord-status" name="status" defaultValue="IN_PROGRESS">
                        <option value="SCHEDULED">Programado</option>
                        <option value="IN_PROGRESS">En taller</option>
                      </Select>
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="ord-title">Título / Trabajo *</Label>
                      <Input id="ord-title" name="title" required maxLength={180} defaultValue={prefillOrder?.title ?? ''} placeholder="Ej. Cambio de aceite y filtros" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ord-date">Fecha *</Label>
                      <Input id="ord-date" name="serviceDate" type="date" defaultValue={todayBo()} required />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ord-workshop">Taller / Mecánico</Label>
                      <Select id="ord-workshop" name="workshopId" defaultValue="">
                        <option value="">Sin asignar</option>
                        {workshops.map((w) => <option key={w.id} value={w.id}>{w.name} ({workshopKindLabels[w.kind]})</option>)}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ord-mtype">Tipo de mantenimiento</Label>
                      <Select id="ord-mtype" name="maintenanceTypeId" defaultValue="">
                        <option value="">Selecciona tipo</option>
                        {maintenanceTypes.map((mt) => <option key={mt.id} value={mt.id}>{mt.name}</option>)}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ord-cat">Categoría / Sistema</Label>
                      <Select id="ord-cat" name="categoryId" defaultValue="">
                        <option value="">Sin categoría</option>
                        {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ord-plan">Plan preventivo (opcional)</Label>
                      <Select id="ord-plan" name="planId" defaultValue={prefillOrder?.planId ?? ''}>
                        <option value="">Ninguno</option>
                        {plans.map((p) => <option key={p.id} value={p.id}>{p.vehicle.plate} · {p.name}</option>)}
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ord-km">Kilometraje (opcional)</Label>
                      <Input id="ord-km" name="odometerKm" type="number" min={0} placeholder="Ej. 12000" />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ord-labor">Mano de obra (BOB)</Label>
                      <Input id="ord-labor" name="laborCost" inputMode="decimal" defaultValue="0.00" />
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="ord-diag">Diagnóstico / Observaciones</Label>
                      <Input id="ord-diag" name="diagnosis" maxLength={1000} />
                    </div>
                  </div>

                  <div className="space-y-3 rounded-lg border border-border p-4">
                    <div className="flex items-center justify-between">
                      <p className="text-sm font-semibold">Repuestos utilizados</p>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setDraftParts((prev) => [...prev, { key: crypto.randomUUID(), name: '', brand: '', quantity: '1', unitPrice: '', warrantyUntil: '' }])}
                      >
                        <Plus className="size-3.5" />
                        Agregar repuesto
                      </Button>
                    </div>
                    {draftParts.length === 0 ? (
                      <p className="text-xs text-muted-foreground">Sin repuestos agregados.</p>
                    ) : (
                      <div className="space-y-2">
                        {draftParts.map((part, idx) => (
                          <div key={part.key} className="grid gap-2 sm:grid-cols-6 sm:items-end">
                            <Input
                              placeholder="Repuesto *"
                              value={part.name}
                              onChange={(e) => setDraftParts((prev) => prev.map((p, i) => (i === idx ? { ...p, name: e.target.value } : p)))}
                              className="sm:col-span-2"
                            />
                            <Input
                              placeholder="Marca"
                              value={part.brand}
                              onChange={(e) => setDraftParts((prev) => prev.map((p, i) => (i === idx ? { ...p, brand: e.target.value } : p)))}
                            />
                            <Input
                              placeholder="Cant."
                              inputMode="decimal"
                              value={part.quantity}
                              onChange={(e) => setDraftParts((prev) => prev.map((p, i) => (i === idx ? { ...p, quantity: e.target.value } : p)))}
                            />
                            <Input
                              placeholder="Precio unit."
                              inputMode="decimal"
                              value={part.unitPrice}
                              onChange={(e) => setDraftParts((prev) => prev.map((p, i) => (i === idx ? { ...p, unitPrice: e.target.value } : p)))}
                            />
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              onClick={() => setDraftParts((prev) => prev.filter((_, i) => i !== idx))}
                              aria-label="Quitar repuesto"
                            >
                              <Trash2 className="size-4 text-destructive" />
                            </Button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => setShowOrderForm(false)}>Cancelar</Button>
                    <Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar orden'}</Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader>
              <CardTitle>Órdenes de mantenimiento</CardTitle>
              <CardDescription>Historial de mantenimientos preventivos y correctivos.</CardDescription>
            </CardHeader>
            <CardContent>
              {orders.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No hay órdenes registradas.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Fecha</TableHead>
                      <TableHead>Vehículo</TableHead>
                      <TableHead>Trabajo / Taller</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Estado</TableHead>
                      <TableHead className="text-right">Total (BOB)</TableHead>
                      {manage && <TableHead className="text-right">Acción</TableHead>}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {orders.map((order) => (
                      <TableRow key={order.id}>
                        <TableCell className="whitespace-nowrap text-sm">{order.serviceDate}</TableCell>
                        <TableCell>
                          <div className="font-mono font-semibold">{order.vehicle.plate}</div>
                          {order.odometerKm != null && <div className="text-xs text-muted-foreground">{kmFormat.format(order.odometerKm)} km</div>}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{order.title}</div>
                          <div className="text-xs text-muted-foreground">
                            {order.category ? `${order.category.name} · ` : ''}
                            {order.workshop?.name ?? 'Sin taller'}
                            {order.parts.length > 0 ? ` · ${order.parts.length} repuesto(s)` : ''}
                            {order.movementId ? ' · Pagado en Egresos' : ''}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant={order.type === 'PREVENTIVE' ? 'secondary' : 'outline'}>
                            {order.maintenanceType?.name ?? maintenanceTypeLabels[order.type]}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <Badge variant={order.status === 'COMPLETED' ? 'success' : order.status === 'CANCELLED' ? 'destructive' : 'warning'}>
                            {maintenanceStatusLabels[order.status]}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right font-mono font-semibold">Bs {order.totalCost}</TableCell>
                        {manage && (
                          <TableCell className="text-right">
                            {(order.status === 'SCHEDULED' || order.status === 'IN_PROGRESS') && (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => {
                                  setCompletingOrder(order);
                                  setCompletePaid(true);
                                  setCompleteFunding('COMPANY');
                                }}
                              >
                                <CheckCircle2 className="size-3.5" />
                                Completar
                              </Button>
                            )}
                          </TableCell>
                        )}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'plans' && (
        <div className="space-y-4">
          {showPlanForm && (
            <Card>
              <CardHeader>
                <CardTitle>Nuevo plan preventivo</CardTitle>
                <CardDescription>Ejemplo: Cambio de aceite cada 5 000 km (si el último fue a los 12 000 km, el próximo será a los 17 000 km).</CardDescription>
              </CardHeader>
              <CardContent>
                <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(event) => void submitPlan(event)} aria-busy={busy}>
                  <div className="space-y-1.5">
                    <Label htmlFor="pl-veh">Vehículo *</Label>
                    <Select id="pl-veh" name="vehicleId" required>
                      <option value="">Selecciona vehículo</option>
                      {vehicles.map((v) => <option key={v.id} value={v.id}>{v.code} · {v.plate} ({v.brand})</option>)}
                    </Select>
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="pl-name">Nombre del mantenimiento *</Label>
                    <Input id="pl-name" name="name" required maxLength={150} placeholder="Ej. Cambio de aceite de motor" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pl-ikm">Intervalo (km)</Label>
                    <Input id="pl-ikm" name="intervalKm" type="number" min={100} placeholder="Ej. 5000" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pl-idays">Intervalo (días)</Label>
                    <Input id="pl-idays" name="intervalDays" type="number" min={1} placeholder="Ej. 180" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pl-lkm">Último km realizado</Label>
                    <Input id="pl-lkm" name="lastDoneKm" type="number" min={0} placeholder="Ej. 12000" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="pl-ldate">Última fecha realizada</Label>
                    <Input id="pl-ldate" name="lastDoneDate" type="date" />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="pl-notes">Notas</Label>
                    <Input id="pl-notes" name="notes" maxLength={1000} />
                  </div>
                  <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
                    <Button type="button" variant="outline" onClick={() => setShowPlanForm(false)}>Cancelar</Button>
                    <Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Crear plan'}</Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Planes preventivos</CardTitle>
                <CardDescription>Reglas periódicas de mantenimiento por vehículo.</CardDescription>
              </div>
              {manage && (
                <Button size="sm" onClick={() => setShowPlanForm((v) => !v)}>
                  <Plus className="size-4" />
                  Nuevo plan
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {plans.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No hay planes preventivos registrados.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Vehículo</TableHead>
                      <TableHead>Mantenimiento</TableHead>
                      <TableHead>Frecuencia</TableHead>
                      <TableHead>Último</TableHead>
                      <TableHead>Próximo</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {plans.map((plan) => (
                      <TableRow key={plan.id}>
                        <TableCell className="font-mono font-semibold">{plan.vehicle.plate}</TableCell>
                        <TableCell className="font-medium">{plan.name}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {[plan.intervalKm ? `Cada ${kmFormat.format(plan.intervalKm)} km` : null, plan.intervalDays ? `Cada ${plan.intervalDays} días` : null].filter(Boolean).join(' · ')}
                        </TableCell>
                        <TableCell className="text-sm">
                          {[plan.lastDoneKm != null ? `${kmFormat.format(plan.lastDoneKm)} km` : null, plan.lastDoneDate].filter(Boolean).join(' · ') || '—'}
                        </TableCell>
                        <TableCell className="font-mono text-sm font-semibold">
                          {[plan.nextDueKm != null ? `${kmFormat.format(plan.nextDueKm)} km` : null, plan.nextDueDate].filter(Boolean).join(' · ') || '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {tab === 'workshops' && (
        <div className="space-y-4">
          {showWorkshopForm && (
            <Card>
              <CardHeader>
                <CardTitle>Nuevo taller o mecánico</CardTitle>
                <CardDescription>Catálogo independiente de talleres y mecánicos de confianza.</CardDescription>
              </CardHeader>
              <CardContent>
                <form className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" onSubmit={(event) => void submitWorkshop(event)} aria-busy={busy}>
                  <div className="space-y-1.5">
                    <Label htmlFor="ws-name">Nombre *</Label>
                    <Input id="ws-name" name="name" required maxLength={150} placeholder="Ej. Taller El Diesel" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ws-kind">Tipo *</Label>
                    <Select id="ws-kind" name="kind" defaultValue="WORKSHOP">
                      <option value="WORKSHOP">Taller</option>
                      <option value="MECHANIC">Mecánico</option>
                      <option value="DEALERSHIP">Concesionario</option>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ws-spec">Especialidad</Label>
                    <Input id="ws-spec" name="specialty" maxLength={150} placeholder="Ej. Motores diésel, frenos, electricidad" />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="ws-phone">Teléfono</Label>
                    <Input id="ws-phone" name="phone" maxLength={60} />
                  </div>
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="ws-addr">Dirección</Label>
                    <Input id="ws-addr" name="address" maxLength={250} />
                  </div>
                  <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-3">
                    <Button type="button" variant="outline" onClick={() => setShowWorkshopForm(false)}>Cancelar</Button>
                    <Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar taller'}</Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
              <div>
                <CardTitle>Talleres y mecánicos</CardTitle>
                <CardDescription>Directorio dedicado para órdenes de mantenimiento y reparación.</CardDescription>
              </div>
              {manage && (
                <Button size="sm" onClick={() => setShowWorkshopForm((v) => !v)}>
                  <Plus className="size-4" />
                  Nuevo taller / mecánico
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {workshops.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">No hay talleres o mecánicos registrados.</p>
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Nombre</TableHead>
                      <TableHead>Tipo</TableHead>
                      <TableHead>Especialidad</TableHead>
                      <TableHead>Teléfono / Dirección</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {workshops.map((w) => (
                      <TableRow key={w.id}>
                        <TableCell className="font-medium">{w.name}</TableCell>
                        <TableCell><Badge variant="outline">{workshopKindLabels[w.kind]}</Badge></TableCell>
                        <TableCell className="text-muted-foreground">{w.specialty ?? '—'}</TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {[w.phone, w.address].filter(Boolean).join(' · ') || '—'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </section>
  );
}
