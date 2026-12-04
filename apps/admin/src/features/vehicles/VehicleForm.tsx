import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { catalogApi } from '../catalogs/api';
import type { Entry } from '../catalogs/api';
import { vehicleStates } from './api';
import type { Vehicle } from './api';

const text = (form: FormData, name: string) => String(form.get(name) ?? '').trim();

export function VehicleForm({ current, onSave, onCancel, onError }: {
  current?: Vehicle;
  onSave: (data: Record<string, unknown>) => Promise<void>;
  onCancel: () => void;
  onError: (failure: unknown) => void;
}) {
  const [types, setTypes] = useState<Entry[]>();
  const [fuels, setFuels] = useState<Entry[]>([]);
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
      vehicleTypeId: text(form, 'vehicleTypeId'), status: text(form, 'status'), fuelTypeIds: form.getAll('fuelTypeIds'),
      year: text(form, 'year') ? Number(text(form, 'year')) : null,
    };
    for (const field of ['color', 'chassis', 'engine', 'capacityKg', 'purchasedOn', 'purchaseAmount', 'notes']) {
      data[field] = text(form, field) || null;
    }
    setBusy(true);
    try {
      await onSave(data);
    } finally {
      setBusy(false);
    }
  }

  const availableFuels = [...fuels, ...(current?.fuelTypes.filter(({ id }) => !fuels.some((item) => item.id === id)) ?? [])];
  if (!types) return (
    <div className="space-y-3 py-3">
      {failed ? <button className="auth-link" onClick={() => { setFailed(false); setRetry((value) => value + 1); }}>Reintentar</button>
        : <p role="status">Cargando tipos de vehículo y combustibles…</p>}
      <button className="auth-link" onClick={onCancel}>Cancelar</button>
    </div>
  );

  return (
    <form className="mt-4 space-y-4" onSubmit={(event) => void submit(event)} aria-busy={busy}>
      <h3 className="font-semibold">{current ? 'Editar vehículo' : 'Nuevo vehículo'}</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label>Código<input name="code" required maxLength={24} defaultValue={current?.code} /></label>
        <label>Placa<input name="plate" required maxLength={40} defaultValue={current?.plate} /></label>
        <label>Marca<input name="brand" required maxLength={120} defaultValue={current?.brand} /></label>
        <label>Modelo<input name="model" required maxLength={120} defaultValue={current?.model} /></label>
        <label>Tipo de vehículo
          <select name="vehicleTypeId" required defaultValue={current?.vehicleType.id ?? ''}>
            <option value="">Selecciona un tipo</option>
            {current && !types.some(({ id }) => id === current.vehicleType.id) &&
              <option value={current.vehicleType.id}>{current.vehicleType.name} (inactivo)</option>}
            {types.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
        <label>Estado
          <select name="status" defaultValue={current?.status ?? 'ACTIVE'}>
            {Object.entries(vehicleStates).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Año<input name="year" type="number" min={1886} max={2100} defaultValue={current?.year ?? ''} /></label>
        <label>Color<input name="color" maxLength={120} defaultValue={current?.color ?? ''} /></label>
        <label>Chasis<input name="chassis" maxLength={120} defaultValue={current?.chassis ?? ''} /></label>
        <label>Motor<input name="engine" maxLength={120} defaultValue={current?.engine ?? ''} /></label>
        <label>Capacidad (kg)<input name="capacityKg" inputMode="decimal" defaultValue={current?.capacityKg ?? ''} /></label>
        <label>Fecha de compra<input name="purchasedOn" type="date" defaultValue={current?.purchasedOn ?? ''} /></label>
        <label>Importe de compra (BOB)<input name="purchaseAmount" inputMode="decimal" defaultValue={current?.purchaseAmount ?? ''} /></label>
        <label>Notas<input name="notes" maxLength={2000} defaultValue={current?.notes ?? ''} /></label>
      </div>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Combustibles admitidos</legend>
        {availableFuels.length === 0 && <p className="text-sm text-muted-foreground">No hay combustibles configurados.</p>}
        {availableFuels.map((fuel) => (
          <label key={fuel.id} className="flex items-center gap-2">
            <input name="fuelTypeIds" type="checkbox" className="catalog-check" value={fuel.id}
              defaultChecked={current?.fuelTypes.some(({ id }) => id === fuel.id) ?? false} />
            {fuel.name}{fuel.active ? '' : ' (inactivo)'}
          </label>
        ))}
      </fieldset>
      <button className="auth-submit" disabled={busy}>{busy ? 'Guardando…' : 'Guardar vehículo'}</button>
      <button className="auth-link" type="button" disabled={busy} onClick={onCancel}>Cancelar</button>
    </form>
  );
}
