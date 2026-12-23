import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { RefreshCw, Save } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Label } from '../../components/ui/label';
import { Select } from '../../components/ui/select';
import { catalogApi } from '../catalogs/api';
import type { Entry } from '../catalogs/api';
import { vehicleOwnerships, vehicleStates } from './api';
import type { Vehicle, VehicleOwnership } from './api';

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

export function VehicleForm({ current, onSave, onCancel, onError }: {
  current?: Vehicle;
  onSave: (data: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
  onError: (failure: unknown) => void;
}) {
  const [types, setTypes] = useState<Entry[]>();
  const [fuels, setFuels] = useState<Entry[]>([]);
  const [ownershipType, setOwnershipType] = useState<VehicleOwnership>(current?.ownershipType ?? 'OWN');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    catalogApi.options().then(({ catalogs }) => {
      if (!cancelled) {
        setTypes(catalogs['vehicle-types']);
        setFuels(catalogs['fuel-types']);
      }
    }).catch((failure: unknown) => {
      if (!cancelled) {
        setFailed(true);
        onError(failure);
      }
    });
    return () => { cancelled = true; };
  }, [onError, retry]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data: Record<string, unknown> = {
      code: text(form, 'code'), plate: text(form, 'plate'), brand: text(form, 'brand'), model: text(form, 'model'),
      vehicleTypeId: text(form, 'vehicleTypeId'), status: text(form, 'status'), ownershipType, fuelTypeIds: form.getAll('fuelTypeIds'),
      year: text(form, 'year') ? Number(text(form, 'year')) : null,
    };
    for (const field of ['color', 'chassis', 'engine', 'capacityKg', 'notes']) {
      data[field] = text(form, field) || null;
    }
    if (ownershipType === 'ASSOCIATED') {
      data.ownerName = text(form, 'ownerName') || null;
      data.ownerContact = text(form, 'ownerContact') || null;
      data.purchasedOn = null;
      data.purchaseAmount = null;
      data.purchaseSupplier = null;
    } else {
      data.ownerName = null;
      data.ownerContact = null;
      data.purchasedOn = text(form, 'purchasedOn') || null;
      data.purchaseAmount = text(form, 'purchaseAmount') || null;
      data.purchaseSupplier = text(form, 'purchaseSupplier') || null;
    }
    setBusy(true);
    try {
      await onSave(data);
    } finally {
      setBusy(false);
    }
  }

  const availableFuels = [...fuels, ...(current?.fuelTypes.filter(({ id }) => !fuels.some((item) => item.id === id)) ?? [])];
  const defaultVehicleTypeId = current?.vehicleType.id
    ?? types?.find(({ name }) => name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() === 'camion')?.id
    ?? '';

  if (!types) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 py-4">
        {failed ? (
          <div className="flex items-center gap-3">
            <p className="text-sm text-muted-foreground">No se pudieron cargar los catálogos de vehículos.</p>
            <Button variant="outline" size="sm" onClick={() => { setFailed(false); setRetry((value) => value + 1); }}>
              <RefreshCw className="size-3.5" />
              Reintentar
            </Button>
          </div>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">Cargando tipos de vehículo y combustibles…</p>
        )}
        <Button variant="outline" size="sm" onClick={onCancel}>
          Cancelar
        </Button>
      </div>
    );
  }

  return (
    <form className="space-y-5" onSubmit={(event) => void submit(event)} aria-busy={busy}>
          <fieldset className="space-y-4 rounded-lg border border-border p-4">
            <legend className="px-1.5 text-sm font-semibold text-foreground">Datos básicos</legend>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="vf-code">Código *</Label>
                <Input id="vf-code" name="code" required maxLength={24} placeholder="Ej. V-001" defaultValue={current?.code} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vf-plate">Placa *</Label>
                <Input id="vf-plate" name="plate" required maxLength={40} placeholder="Ej. 1234-ABC" defaultValue={current?.plate} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vf-ownership">Propiedad *</Label>
                <Select
                  id="vf-ownership"
                  name="ownershipType"
                  value={ownershipType}
                  onChange={(event) => setOwnershipType(event.target.value as VehicleOwnership)}
                >
                  {Object.entries(vehicleOwnerships).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vf-status">Estado *</Label>
                <Select id="vf-status" name="status" defaultValue={current?.status ?? 'ACTIVE'}>
                  {Object.entries(vehicleStates).map(([value, label]) => (
                    <option key={value} value={value}>{label}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vf-brand">Marca *</Label>
                <Input id="vf-brand" name="brand" required maxLength={120} placeholder="Ej. Volvo" defaultValue={current?.brand} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vf-model">Modelo *</Label>
                <Input id="vf-model" name="model" required maxLength={120} placeholder="Ej. FH16" defaultValue={current?.model} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vf-type">Tipo de vehículo *</Label>
                <Select id="vf-type" name="vehicleTypeId" required defaultValue={defaultVehicleTypeId}>
                  <option value="">Selecciona un tipo</option>
                  {current && !types.some(({ id }) => id === current.vehicleType.id) && (
                    <option value={current.vehicleType.id}>{current.vehicleType.name} (inactivo)</option>
                  )}
                  {types.map(({ id, name }) => (
                    <option key={id} value={id}>{name}</option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vf-year">Año</Label>
                <Input id="vf-year" name="year" type="number" min={1886} max={2100} placeholder="2024" defaultValue={current?.year ?? ''} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vf-color">Color</Label>
                <Input id="vf-color" name="color" maxLength={120} defaultValue={current?.color ?? ''} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vf-capacity">Capacidad (kg)</Label>
                <Input id="vf-capacity" name="capacityKg" inputMode="decimal" defaultValue={current?.capacityKg ?? ''} />
              </div>
            </div>
          </fieldset>

          <fieldset className="space-y-4 rounded-lg border border-border p-4">
            <legend className="px-1.5 text-sm font-semibold text-foreground">Datos técnicos</legend>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="vf-chassis">Chasis</Label>
                <Input id="vf-chassis" name="chassis" maxLength={120} defaultValue={current?.chassis ?? ''} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vf-engine">Motor</Label>
                <Input id="vf-engine" name="engine" maxLength={120} defaultValue={current?.engine ?? ''} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="vf-notes">Notas</Label>
                <Input id="vf-notes" name="notes" maxLength={2000} defaultValue={current?.notes ?? ''} />
              </div>
            </div>
          </fieldset>

          {ownershipType === 'ASSOCIATED' ? (
            <fieldset className="space-y-4 rounded-lg border border-border p-4">
              <legend className="px-1.5 text-sm font-semibold text-foreground">Propietario asociado</legend>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="vf-ownerName">Propietario o empresa asociada</Label>
                  <Input
                    id="vf-ownerName"
                    name="ownerName"
                    maxLength={120}
                    placeholder="Ej. Transportes Morales / Juan Pérez"
                    defaultValue={current?.ownerName ?? ''}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="vf-ownerContact">Contacto / Teléfono</Label>
                  <Input
                    id="vf-ownerContact"
                    name="ownerContact"
                    maxLength={120}
                    placeholder="Ej. 70123456"
                    defaultValue={current?.ownerContact ?? ''}
                  />
                </div>
              </div>
            </fieldset>
          ) : (
            <fieldset className="space-y-4 rounded-lg border border-border p-4">
              <legend className="px-1.5 text-sm font-semibold text-foreground">Información de compra</legend>
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="vf-purchaseAmount">Importe (BOB)</Label>
                  <Input id="vf-purchaseAmount" name="purchaseAmount" inputMode="decimal" placeholder="0.00" defaultValue={current?.purchaseAmount ?? ''} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="vf-purchasedOn">Fecha</Label>
                  <Input id="vf-purchasedOn" name="purchasedOn" type="date" defaultValue={current?.purchasedOn ?? ''} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="vf-purchaseSupplier">Proveedor</Label>
                  <Input id="vf-purchaseSupplier" name="purchaseSupplier" maxLength={120} placeholder="Nombre del proveedor" defaultValue={current?.purchaseSupplier ?? ''} />
                </div>
              </div>
            </fieldset>
          )}

          <fieldset className="space-y-2.5 rounded-lg border border-border p-4">
            <legend className="px-1.5 text-sm font-semibold text-foreground">Combustibles admitidos</legend>
            {availableFuels.length === 0 ? (
              <p className="text-sm text-muted-foreground">No hay combustibles configurados en Catálogos.</p>
            ) : (
              <div className="flex flex-wrap gap-3">
                {availableFuels.map((fuel) => (
                  <label
                    key={fuel.id}
                    className="flex cursor-pointer items-center gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-sm transition-colors hover:bg-muted/60"
                  >
                    <input
                      name="fuelTypeIds"
                      type="checkbox"
                      className="size-4 accent-primary"
                      value={fuel.id}
                      defaultChecked={current?.fuelTypes.some(({ id }) => id === fuel.id) ?? false}
                    />
                    <span>{fuel.name}{fuel.active ? '' : ' (inactivo)'}</span>
                  </label>
                ))}
              </div>
            )}
          </fieldset>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" type="button" disabled={busy} onClick={onCancel}>Cancelar</Button>
            <Button type="submit" disabled={busy}>
              <Save className="size-4" />
              {busy ? 'Guardando…' : 'Guardar vehículo'}
            </Button>
          </div>
        </form>
  );
}
