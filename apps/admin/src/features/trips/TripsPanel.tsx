import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Building2, CheckCircle2, Eye, MapPin, Package, Pencil, Phone, Play, Plus, RotateCcw, Route, Search, TrendingUp, Truck, Users, XCircle } from 'lucide-react';
import { Alert } from '../../components/ui/alert';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '../../components/ui/card';
import { Dialog } from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Select } from '../../components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '../../components/ui/table';
import { Textarea } from '../../components/ui/textarea';
import { ApiError, errorMessage } from '../auth/api';
import { tripsApi } from './api';
import type { ClientRecord, TripDetail, TripFilters, TripItem, TripLookups, TripMode, TripServiceType, TripStatus } from './api';

const SERVICE_META: Record<TripServiceType, { label: string; hint: string; icon: typeof Truck }> = {
  CONTRACT: { label: 'Viaje por contrato', hint: 'Solo ida o ida y vuelta · Solo chofer', icon: Truck },
  DISTRIBUTION: { label: 'Distribución', hint: 'Ruta con puntos · Chofer y ayudante', icon: Package },
  CRATE_PICKUP: { label: 'Recojo de canastillas', hint: 'Recojo a planta · Solo chofer', icon: Route },
};

const SERVICE_LABELS: Record<TripServiceType, string> = {
  CONTRACT: 'Viaje por contrato',
  DISTRIBUTION: 'Distribución',
  CRATE_PICKUP: 'Recojo de canastillas',
};

const STATUS_LABELS: Record<TripStatus, string> = {
  SCHEDULED: 'Programado',
  IN_PROGRESS: 'En ruta',
  COMPLETED: 'Finalizado',
  CANCELLED: 'Cancelado',
};

const STATUS_VARIANTS: Record<TripStatus, 'secondary' | 'default' | 'success' | 'destructive'> = {
  SCHEDULED: 'secondary',
  IN_PROGRESS: 'default',
  COMPLETED: 'success',
  CANCELLED: 'destructive',
};

function todayBolivia() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/La_Paz' }).format(new Date());
}

export function TripsPanel({
  manage,
  onExpired,
}: {
  manage: boolean;
  onExpired: (reason: string) => void;
}) {
  const [activeTab, setActiveTab] = useState<'trips' | 'clients'>('trips');
  const [items, setItems] = useState<TripItem[]>([]);
  const [clients, setClients] = useState<ClientRecord[]>([]);
  const [lookups, setLookups] = useState<TripLookups>({ clients: [], vehicles: [], users: [] });
  const [filters, setFilters] = useState<TripFilters>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Create Trip Dialog
  const [createOpen, setCreateOpen] = useState(false);
  const [serviceType, setServiceType] = useState<TripServiceType>('CONTRACT');
  const [tripMode, setTripMode] = useState<TripMode>('ONE_WAY');
  const [clientId, setClientId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [driverUserId, setDriverUserId] = useState('');
  const [helperUserId, setHelperUserId] = useState('');
  const [departureDate, setDepartureDate] = useState(todayBolivia());
  const [origin, setOrigin] = useState('La Paz');
  const [destination, setDestination] = useState('');
  const [routeName, setRouteName] = useState('');
  const [deliveryPointsCount, setDeliveryPointsCount] = useState('');
  const [crateCount, setCrateCount] = useState('');
  const [agreedAmount, setAgreedAmount] = useState('');
  const [startOdometerKm, setStartOdometerKm] = useState('');
  const [cargoDescription, setCargoDescription] = useState('');
  const [notes, setNotes] = useState('');

  // Client Create / Edit Dialog
  const [clientDialogOpen, setClientDialogOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientRecord | null>(null);
  const [clientName, setClientName] = useState('');
  const [clientNit, setClientNit] = useState('');
  const [clientContactName, setClientContactName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientAddress, setClientAddress] = useState('');

  // Detail & Complete Dialog
  const [detail, setDetail] = useState<TripDetail | null>(null);
  const [endOdometerKm, setEndOdometerKm] = useState('');
  const [returnDate, setReturnDate] = useState(todayBolivia());
  const [collectedAmount, setCollectedAmount] = useState('');

  const handleFailure = useCallback(
    (failure: unknown) => {
      if (failure instanceof ApiError && failure.status === 401) {
        onExpired('Tu sesión expiró. Inicia sesión nuevamente.');
        return;
      }
      setError(errorMessage(failure));
    },
    [onExpired],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [lkp, list, clientList] = await Promise.all([
        tripsApi.lookups(),
        tripsApi.list(filters),
        tripsApi.listClients(),
      ]);
      setLookups(lkp);
      setItems(list.data);
      setClients(clientList.data);
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setLoading(false);
    }
  }, [filters, handleFailure]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return items;
    return items.filter((t) =>
      [
        t.code,
        t.client?.name,
        t.vehicle.code,
        t.vehicle.plate,
        t.driver.name,
        t.helper?.name,
        t.origin,
        t.destination,
        t.routeName,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q)),
    );
  }, [items, searchQuery]);

  const hasActiveFilters = Boolean(
    filters.serviceType || filters.status || filters.clientId || filters.vehicleId || searchQuery.trim(),
  );

  const kpis = useMemo(() => {
    let inProgress = 0;
    let completed = 0;
    let netTotal = 0;
    for (const t of filteredItems) {
      if (t.status === 'IN_PROGRESS') inProgress += 1;
      if (t.status === 'COMPLETED') completed += 1;
      netTotal += Number(t.financials.netMargin || 0);
    }
    return { total: filteredItems.length, inProgress, completed, netTotal };
  }, [filteredItems]);

  function openCreateDialog() {
    setServiceType('CONTRACT');
    setTripMode('ONE_WAY');
    setOrigin('La Paz');
    setDestination('');
    setRouteName('');
    setDeliveryPointsCount('');
    setCrateCount('');
    setAgreedAmount('');
    setStartOdometerKm('');
    setCargoDescription('');
    setNotes('');
    setDepartureDate(todayBolivia());
    setHelperUserId('');
    if (!vehicleId && lookups.vehicles[0]) setVehicleId(lookups.vehicles[0].id);
    if (!driverUserId && lookups.users[0]) setDriverUserId(lookups.users[0].id);
    const proesa = lookups.clients.find((c) => c.name.toLowerCase().includes('proesa'));
    setClientId(proesa?.id ?? lookups.clients[0]?.id ?? '');
    setCreateOpen(true);
  }

  function handleServiceTypeChange(next: TripServiceType) {
    setServiceType(next);
    if (next === 'CONTRACT') {
      setOrigin('La Paz');
      setDestination('');
      setHelperUserId('');
      const proesa = lookups.clients.find((c) => c.name.toLowerCase().includes('proesa'));
      if (proesa) setClientId(proesa.id);
    } else if (next === 'DISTRIBUTION') {
      setOrigin('Almacén Sofía');
      setDestination('');
      const sofia = lookups.clients.find((c) => c.name.toLowerCase().includes('sof'));
      if (sofia) setClientId(sofia.id);
    } else if (next === 'CRATE_PICKUP') {
      setOrigin('');
      setDestination('Planta Sofía');
      setHelperUserId('');
      const sofia = lookups.clients.find((c) => c.name.toLowerCase().includes('sof'));
      if (sofia) setClientId(sofia.id);
    }
  }

  async function submitCreate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload: Record<string, unknown> = {
        serviceType,
        vehicleId,
        driverUserId,
        departureDate,
        ...(clientId ? { clientId } : {}),
        ...(serviceType === 'CONTRACT' ? { tripMode } : {}),
        ...(serviceType === 'DISTRIBUTION' && helperUserId ? { helperUserId } : {}),
        ...(origin.trim() ? { origin: origin.trim() } : {}),
        ...(destination.trim() ? { destination: destination.trim() } : {}),
        ...(routeName.trim() ? { routeName: routeName.trim() } : {}),
        ...(deliveryPointsCount.trim() ? { deliveryPointsCount: Number(deliveryPointsCount) } : {}),
        ...(crateCount.trim() ? { crateCount: Number(crateCount) } : {}),
        ...(agreedAmount.trim() ? { agreedAmount: agreedAmount.trim() } : {}),
        ...(startOdometerKm.trim() ? { startOdometerKm: Number(startOdometerKm) } : {}),
        ...(cargoDescription.trim() ? { cargoDescription: cargoDescription.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      };
      const res = await tripsApi.create(payload);
      setCreateOpen(false);
      setNotice(`Viaje ${res.code} registrado correctamente.`);
      await loadAll();
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setBusy(false);
    }
  }

  function openClientDialog(existing?: ClientRecord) {
    setEditingClient(existing ?? null);
    setClientName(existing?.name ?? '');
    setClientNit(existing?.nit ?? '');
    setClientContactName(existing?.contactName ?? '');
    setClientPhone(existing?.phone ?? '');
    setClientAddress(existing?.address ?? '');
    setClientDialogOpen(true);
  }

  async function submitClient(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const payload = {
        name: clientName.trim(),
        nit: clientNit.trim() || undefined,
        contactName: clientContactName.trim() || undefined,
        phone: clientPhone.trim() || undefined,
        address: clientAddress.trim() || undefined,
      };
      if (editingClient) {
        await tripsApi.updateClient(editingClient.id, payload);
        setNotice(`Cliente "${payload.name}" actualizado.`);
      } else {
        const created = await tripsApi.createClient(payload);
        setNotice(`Cliente "${created.name}" registrado.`);
      }
      setClientDialogOpen(false);
      setEditingClient(null);
      await loadAll();
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setBusy(false);
    }
  }

  async function toggleClientActive(client: ClientRecord) {
    setBusy(true);
    setError('');
    try {
      await tripsApi.updateClient(client.id, { active: !client.active });
      setNotice(`Cliente "${client.name}" ${client.active ? 'desactivado' : 'activado'}.`);
      await loadAll();
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setBusy(false);
    }
  }

  async function openDetail(id: string) {
    setBusy(true);
    setError('');
    try {
      const d = await tripsApi.detail(id);
      setDetail(d);
      setEndOdometerKm(d.endOdometerKm ? String(d.endOdometerKm) : '');
      setReturnDate(d.returnDate ?? todayBolivia());
      setCollectedAmount(d.collectedAmount ?? '');
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setBusy(false);
    }
  }

  async function transitionStatus(id: string, status: TripStatus, extra: Record<string, unknown> = {}) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await tripsApi.update(id, { status, ...extra });
      setNotice(`Estado actualizado a ${STATUS_LABELS[status]}.`);
      const updated = await tripsApi.detail(id);
      setDetail(updated);
      await loadAll();
    } catch (failure) {
      handleFailure(failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Salidas y viajes</h2>
          <p className="text-sm text-muted-foreground">
            Control operativo de viajes por contrato, distribución y recojo de canastillas con rentabilidad por viaje.
          </p>
        </div>
        {manage && (
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="outline" size="sm" onClick={() => openClientDialog()}>
              <Building2 className="size-4" />
              Nuevo cliente
            </Button>
            <Button size="sm" onClick={openCreateDialog}>
              <Plus className="size-4" />
              Registrar viaje / salida
            </Button>
          </div>
        )}
      </div>

      <div className="flex items-center gap-2 border-b border-border pb-2">
        <Button
          size="sm"
          variant={activeTab === 'trips' ? 'default' : 'ghost'}
          onClick={() => setActiveTab('trips')}
        >
          <Route className="size-4" />
          Salidas y viajes ({items.length})
        </Button>
        <Button
          size="sm"
          variant={activeTab === 'clients' ? 'default' : 'ghost'}
          onClick={() => setActiveTab('clients')}
        >
          <Building2 className="size-4" />
          Clientes ({clients.length})
        </Button>
      </div>

      {error && <Alert variant="destructive">{error}</Alert>}
      {notice && <Alert variant="success">{notice}</Alert>}

      {activeTab === 'clients' ? (
        <Card>
          <CardContent className="pt-5">
            <div className="overflow-x-auto rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Cliente / Razón social</TableHead>
                    <TableHead>NIT</TableHead>
                    <TableHead>Persona de contacto</TableHead>
                    <TableHead>Número de contacto</TableHead>
                    <TableHead>Dirección</TableHead>
                    <TableHead>Estado</TableHead>
                    {manage && <TableHead className="text-right">Acciones</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {clients.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={manage ? 7 : 6} className="py-8 text-center text-muted-foreground">
                        No hay clientes registrados.
                      </TableCell>
                    </TableRow>
                  ) : (
                    clients.map((c) => (
                      <TableRow key={c.id}>
                        <TableCell className="font-medium">{c.name}</TableCell>
                        <TableCell className="font-mono text-xs">{c.nit || '—'}</TableCell>
                        <TableCell className="text-xs">{c.contactName || '—'}</TableCell>
                        <TableCell className="font-mono text-xs">
                          {c.phone ? (
                            <a href={`tel:${c.phone}`} className="inline-flex items-center gap-1 text-primary hover:underline">
                              <Phone className="size-3" />
                              {c.phone}
                            </a>
                          ) : '—'}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{c.address || '—'}</TableCell>
                        <TableCell>
                          <Badge variant={c.active ? 'success' : 'secondary'}>
                            {c.active ? 'Activo' : 'Inactivo'}
                          </Badge>
                        </TableCell>
                        {manage && (
                          <TableCell className="text-right">
                            <div className="flex justify-end gap-1">
                              <Button size="sm" variant="ghost" onClick={() => openClientDialog(c)} title="Editar cliente">
                                <Pencil className="size-3.5" />
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                onClick={() => void toggleClientActive(c)}
                              >
                                {c.active ? 'Desactivar' : 'Activar'}
                              </Button>
                            </div>
                          </TableCell>
                        )}
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </CardContent>
        </Card>
      ) : (
        <>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Card className="card-interactive">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Total registros</CardTitle>
            <Route className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums">{kpis.total}</CardContent>
        </Card>
        <Card className="card-interactive">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">En ruta</CardTitle>
            <Play className="size-4 text-primary" />
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-primary">{kpis.inProgress}</CardContent>
        </Card>
        <Card className="card-interactive">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Finalizados</CardTitle>
            <CheckCircle2 className="size-4 text-emerald-600 dark:text-emerald-400" />
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
            {kpis.completed}
          </CardContent>
        </Card>
        <Card className="card-interactive">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-xs font-medium text-muted-foreground">Margen neto vinculado</CardTitle>
            <TrendingUp className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent className="text-2xl font-bold tabular-nums">
            Bs {kpis.netTotal.toFixed(2)}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardContent className="pt-5">
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-[200px] flex-1 space-y-1">
              <Label>Buscar</Label>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Código, cliente, destino, ruta, placa o chofer…"
                  className="pl-8"
                />
              </div>
            </div>
            {hasActiveFilters && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-10"
                onClick={() => {
                  setFilters({});
                  setSearchQuery('');
                }}
              >
                <RotateCcw className="size-3.5" />
                Limpiar filtros
              </Button>
            )}
          </div>

          <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="space-y-1">
              <Label>Tipo de servicio</Label>
              <Select
                value={filters.serviceType ?? ''}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    serviceType: (e.target.value || undefined) as TripServiceType | undefined,
                  }))
                }
              >
                <option value="">Todos</option>
                <option value="CONTRACT">Viaje por contrato</option>
                <option value="DISTRIBUTION">Distribución</option>
                <option value="CRATE_PICKUP">Recojo de canastillas</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Estado</Label>
              <Select
                value={filters.status ?? ''}
                onChange={(e) =>
                  setFilters((f) => ({
                    ...f,
                    status: (e.target.value || undefined) as TripStatus | undefined,
                  }))
                }
              >
                <option value="">Todos</option>
                <option value="SCHEDULED">Programado</option>
                <option value="IN_PROGRESS">En ruta</option>
                <option value="COMPLETED">Finalizado</option>
                <option value="CANCELLED">Cancelado</option>
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Cliente</Label>
              <Select
                value={filters.clientId ?? ''}
                onChange={(e) => setFilters((f) => ({ ...f, clientId: e.target.value || undefined }))}
              >
                <option value="">Todos</option>
                {lookups.clients.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1">
              <Label>Vehículo</Label>
              <Select
                value={filters.vehicleId ?? ''}
                onChange={(e) => setFilters((f) => ({ ...f, vehicleId: e.target.value || undefined }))}
              >
                <option value="">Todos</option>
                {lookups.vehicles.map((v) => (
                  <option key={v.id} value={v.id}>{v.code} · {v.plate}</option>
                ))}
              </Select>
            </div>
          </div>

          <div className="mt-4 overflow-x-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead>Servicio</TableHead>
                  <TableHead>Cliente / Ruta</TableHead>
                  <TableHead>Vehículo / Personal</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Tarifa / Neto</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loading ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                      Cargando viajes y salidas…
                    </TableCell>
                  </TableRow>
                ) : filteredItems.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={8} className="py-8 text-center text-muted-foreground">
                      No hay salidas ni viajes registrados con estos filtros.
                    </TableCell>
                  </TableRow>
                ) : (
                  filteredItems.map((item) => {
                    const ServiceIcon = SERVICE_META[item.serviceType].icon;
                    return (
                    <TableRow key={item.id}>
                      <TableCell className="font-mono text-xs font-semibold">{item.code}</TableCell>
                      <TableCell className="whitespace-nowrap text-xs">{item.departureDate}</TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1.5 text-xs font-medium">
                          <ServiceIcon className="size-3.5 text-primary" />
                          {SERVICE_LABELS[item.serviceType]}
                        </div>
                        {item.serviceType === 'CONTRACT' && item.tripMode && (
                          <span className="text-[11px] text-muted-foreground">
                            {item.tripMode === 'ROUND_TRIP' ? 'Ida y vuelta' : 'Solo ida'}
                          </span>
                        )}
                        {item.serviceType === 'DISTRIBUTION' && item.deliveryPointsCount != null && (
                          <span className="text-[11px] text-muted-foreground">
                            {item.deliveryPointsCount} puntos
                          </span>
                        )}
                        {item.serviceType === 'CRATE_PICKUP' && item.crateCount != null && (
                          <span className="text-[11px] text-muted-foreground">
                            {item.crateCount} canastillas
                          </span>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="text-xs font-medium">{item.client?.name ?? 'Sin cliente'}</div>
                        <div className="text-[11px] text-muted-foreground">
                          {item.serviceType === 'DISTRIBUTION'
                            ? (item.routeName || 'Ruta sin especificar')
                            : `${item.origin ?? '—'} → ${item.destination ?? '—'}`}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-xs font-medium">{item.vehicle.code} · {item.vehicle.plate}</div>
                        <div className="text-[11px] text-muted-foreground">
                          Chofer: {item.driver.name}
                          {item.helper ? ` · Ayudante: ${item.helper.name}` : ''}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={STATUS_VARIANTS[item.status]}>{STATUS_LABELS[item.status]}</Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs">
                        <div>{item.agreedAmount ? `Bs ${item.agreedAmount}` : '—'}</div>
                        {item.financials.movementsCount > 0 && (
                          <div className="text-[11px] text-muted-foreground">
                            Neto: Bs {item.financials.netMargin}
                          </div>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" onClick={() => void openDetail(item.id)}>
                          <Eye className="size-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
        </>
      )}

      {/* Modal: Registrar Viaje / Salida */}
      <Dialog
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Registrar viaje / salida"
        description="Selecciona el tipo de servicio para adaptar los campos operativos."
        className="max-h-[90dvh] max-w-2xl overflow-y-auto"
      >
        <form onSubmit={(e) => void submitCreate(e)} className="space-y-5">
          <div className="space-y-2">
            <Label>1. Tipo de servicio</Label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {(['CONTRACT', 'DISTRIBUTION', 'CRATE_PICKUP'] as TripServiceType[]).map((st) => {
                const meta = SERVICE_META[st];
                const Icon = meta.icon;
                const active = serviceType === st;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => handleServiceTypeChange(st)}
                    className={`card-interactive flex cursor-pointer flex-col items-start gap-1 rounded-xl border p-3 text-left transition-[border-color,background-color,transform] duration-150 active:scale-[0.98] ${
                      active
                        ? 'border-primary bg-primary/5 ring-1 ring-primary'
                        : 'border-border bg-card hover:bg-accent/50'
                    }`}
                  >
                    <div className="flex items-center gap-2 text-xs font-semibold">
                      <Icon className={`size-4 ${active ? 'text-primary' : 'text-muted-foreground'}`} />
                      {meta.label}
                    </div>
                    <span className="text-[11px] leading-tight text-muted-foreground">{meta.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div key={serviceType} className="animate-section-in space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Cliente</Label>
                <Select value={clientId} onChange={(e) => setClientId(e.target.value)}>
                  <option value="">Sin cliente asignado</option>
                  {lookups.clients.map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Fecha de salida</Label>
                <Input type="date" value={departureDate} onChange={(e) => setDepartureDate(e.target.value)} required />
              </div>
            </div>

          {serviceType === 'CONTRACT' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Modalidad</Label>
                <Select value={tripMode} onChange={(e) => setTripMode(e.target.value as TripMode)}>
                  <option value="ONE_WAY">Solo ida (vuelve vacío)</option>
                  <option value="ROUND_TRIP">Ida y vuelta (con carga)</option>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Origen</Label>
                <Input value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="La Paz" required />
              </div>
              <div className="space-y-1.5">
                <Label>Destino</Label>
                <Input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Oruro / Potosí / Sucre" required />
              </div>
            </div>
          )}

          {serviceType === 'DISTRIBUTION' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Zona / Ruta asignada</Label>
                <Input value={routeName} onChange={(e) => setRouteName(e.target.value)} placeholder="Ej. Zona Sur / El Alto Norte" required />
              </div>
              <div className="space-y-1.5">
                <Label>Cantidad de puntos de entrega</Label>
                <Input type="number" min={0} value={deliveryPointsCount} onChange={(e) => setDeliveryPointsCount(e.target.value)} placeholder="Ej. 18" />
              </div>
            </div>
          )}

          {serviceType === 'CRATE_PICKUP' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label>Dirección de recojo</Label>
                <Input value={origin} onChange={(e) => setOrigin(e.target.value)} placeholder="Dirección del punto" required />
              </div>
              <div className="space-y-1.5">
                <Label>Destino</Label>
                <Input value={destination} onChange={(e) => setDestination(e.target.value)} placeholder="Planta Sofía" required />
              </div>
              <div className="space-y-1.5">
                <Label>Cantidad de canastillas</Label>
                <Input type="number" min={0} value={crateCount} onChange={(e) => setCrateCount(e.target.value)} placeholder="Ej. 120" />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5"><Truck className="size-3.5 text-muted-foreground" /> Vehículo</Label>
              <Select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} required>
                <option value="">Selecciona vehículo</option>
                {lookups.vehicles.map((v) => (
                  <option key={v.id} value={v.id}>{v.code} · {v.plate} ({v.brand} {v.model})</option>
                ))}
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5"><Users className="size-3.5 text-muted-foreground" /> Conductor (Chofer)</Label>
              <Select value={driverUserId} onChange={(e) => setDriverUserId(e.target.value)} required>
                <option value="">Selecciona conductor</option>
                {lookups.users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </Select>
            </div>
          </div>

          {serviceType === 'DISTRIBUTION' && (
            <div className="space-y-1.5">
              <Label>Ayudante (requerido para distribución)</Label>
              <Select value={helperUserId} onChange={(e) => setHelperUserId(e.target.value)}>
                <option value="">Sin ayudante asignado</option>
                {lookups.users.map((u) => (
                  <option key={u.id} value={u.id}>{u.name}</option>
                ))}
              </Select>
            </div>
          )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label>Tarifa pactada (Bs)</Label>
              <Input type="number" step="0.01" min={0} value={agreedAmount} onChange={(e) => setAgreedAmount(e.target.value)} placeholder="0.00" />
            </div>
            <div className="space-y-1.5">
              <Label>Odómetro inicial (km)</Label>
              <Input type="number" min={0} value={startOdometerKm} onChange={(e) => setStartOdometerKm(e.target.value)} placeholder="Opcional" />
            </div>
            <div className="space-y-1.5">
              <Label>Carga / Mercadería</Label>
              <Input value={cargoDescription} onChange={(e) => setCargoDescription(e.target.value)} placeholder="Ej. Comida para mascotas" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Observaciones</Label>
            <Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Notas adicionales del viaje o salida" />
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setCreateOpen(false)}>Cancelar</Button>
            <Button type="submit" disabled={busy}>{busy ? 'Guardando…' : 'Registrar'}</Button>
          </div>
        </form>
      </Dialog>

      {/* Modal: Nuevo / Editar Cliente */}
      <Dialog
        open={clientDialogOpen}
        onClose={() => {
          setClientDialogOpen(false);
          setEditingClient(null);
        }}
        title={editingClient ? 'Editar cliente' : 'Registrar cliente'}
        description="Gestiona los datos comerciales y de contacto del cliente."
      >
        <form onSubmit={(e) => void submitClient(e)} className="space-y-3">
          <div className="space-y-1.5">
            <Label>Nombre / Razón social</Label>
            <Input value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Ej. Proesa, Sofía" required />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Persona de contacto</Label>
              <Input value={clientContactName} onChange={(e) => setClientContactName(e.target.value)} placeholder="Ej. Juan Pérez" />
            </div>
            <div className="space-y-1.5">
              <Label>Número de contacto</Label>
              <Input value={clientPhone} onChange={(e) => setClientPhone(e.target.value)} placeholder="Ej. 70012345" />
            </div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>NIT (opcional)</Label>
              <Input value={clientNit} onChange={(e) => setClientNit(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label>Dirección (opcional)</Label>
              <Input value={clientAddress} onChange={(e) => setClientAddress(e.target.value)} />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setClientDialogOpen(false);
                setEditingClient(null);
              }}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={busy}>
              {busy ? 'Guardando…' : editingClient ? 'Guardar cambios' : 'Guardar cliente'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Modal: Detalle y Rentabilidad del Viaje */}
      <Dialog
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        title={detail ? `${detail.code} — ${SERVICE_LABELS[detail.serviceType]}` : ''}
        description={detail ? `${detail.vehicle.code} (${detail.vehicle.plate}) · ${detail.client?.name ?? 'Sin cliente'}` : ''}
        className="max-h-[90dvh] max-w-2xl overflow-y-auto"
      >
        {detail && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Badge variant={STATUS_VARIANTS[detail.status]}>{STATUS_LABELS[detail.status]}</Badge>
              {manage && detail.status === 'SCHEDULED' && (
                <div className="flex gap-2">
                  <Button size="sm" disabled={busy} onClick={() => void transitionStatus(detail.id, 'IN_PROGRESS')}>
                    <Play className="size-3.5" /> Iniciar ruta
                  </Button>
                  <Button size="sm" variant="destructive" disabled={busy} onClick={() => void transitionStatus(detail.id, 'CANCELLED')}>
                    <XCircle className="size-3.5" /> Cancelar
                  </Button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 rounded-lg border border-border bg-muted/30 p-3 text-xs sm:grid-cols-3">
              <div>
                <span className="text-muted-foreground">Salida</span>
                <p className="font-medium">{detail.departureDate}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Chofer</span>
                <p className="font-medium">{detail.driver.name}</p>
              </div>
              {detail.helper && (
                <div>
                  <span className="text-muted-foreground">Ayudante</span>
                  <p className="font-medium">{detail.helper.name}</p>
                </div>
              )}
              <div>
                <span className="text-muted-foreground flex items-center gap-1"><MapPin className="size-3" /> Trayecto / Ruta</span>
                <p className="font-medium">
                  {detail.serviceType === 'DISTRIBUTION'
                    ? (detail.routeName ?? '—')
                    : `${detail.origin ?? '—'} → ${detail.destination ?? '—'}`}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground flex items-center gap-1"><Truck className="size-3" /> Odómetro</span>
                <p className="font-mono font-medium">
                  {detail.startOdometerKm ?? '—'} → {detail.endOdometerKm ?? '—'} km
                </p>
              </div>
              {detail.cargoDescription && (
                <div>
                  <span className="text-muted-foreground flex items-center gap-1"><Package className="size-3" /> Carga</span>
                  <p className="font-medium">{detail.cargoDescription}</p>
                </div>
              )}
            </div>

            {manage && detail.status === 'IN_PROGRESS' && (
              <div className="space-y-3 rounded-lg border border-primary/30 bg-primary/5 p-3">
                <p className="text-xs font-semibold">Finalizar viaje / salida</p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-xs">Fecha de retorno</Label>
                    <Input type="date" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Odómetro final (km)</Label>
                    <Input type="number" min={0} value={endOdometerKm} onChange={(e) => setEndOdometerKm(e.target.value)} placeholder="Opcional" />
                  </div>
                  {detail.serviceType === 'DISTRIBUTION' && (
                    <div className="space-y-1">
                      <Label className="text-xs">Monto cobrado (Bs)</Label>
                      <Input type="number" step="0.01" min={0} value={collectedAmount} onChange={(e) => setCollectedAmount(e.target.value)} />
                    </div>
                  )}
                </div>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void transitionStatus(detail.id, 'COMPLETED', {
                      returnDate,
                      ...(endOdometerKm.trim() ? { endOdometerKm: Number(endOdometerKm) } : {}),
                      ...(collectedAmount.trim() ? { collectedAmount: collectedAmount.trim() } : {}),
                    })
                  }
                >
                  <CheckCircle2 className="size-3.5" /> Marcar como finalizado
                </Button>
              </div>
            )}

            <div className="space-y-2">
              <h4 className="flex items-center gap-1.5 text-sm font-semibold">
                <Route className="size-4" /> Rentabilidad del viaje
              </h4>
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-border p-2.5">
                  <p className="text-[11px] text-muted-foreground">Ingresos</p>
                  <p className="font-mono text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                    Bs {detail.financials.incomeTotal}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-2.5">
                  <p className="text-[11px] text-muted-foreground">Egresos</p>
                  <p className="font-mono text-sm font-semibold text-destructive">
                    Bs {detail.financials.expenseTotal}
                  </p>
                </div>
                <div className="rounded-lg border border-border p-2.5">
                  <p className="text-[11px] text-muted-foreground">Margen neto</p>
                  <p className="font-mono text-sm font-bold">
                    Bs {detail.financials.netMargin}
                  </p>
                </div>
              </div>
              {detail.movements.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Fecha</TableHead>
                        <TableHead>Tipo</TableHead>
                        <TableHead>Categoría</TableHead>
                        <TableHead className="text-right">Monto</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {detail.movements.map((m) => (
                        <TableRow key={m.id}>
                          <TableCell className="text-xs">{m.operationDate}</TableCell>
                          <TableCell className="text-xs">{m.type === 'INCOME' ? 'Ingreso' : 'Egreso'}</TableCell>
                          <TableCell className="text-xs">{m.categoryName}</TableCell>
                          <TableCell className="text-right font-mono text-xs">Bs {m.amount}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Aún no hay ingresos o egresos vinculados a este viaje.
                </p>
              )}
            </div>
          </div>
        )}
      </Dialog>
    </div>
  );
}
