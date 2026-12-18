import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { Eye, Pencil, Trash2 } from 'lucide-react';
import { Button } from '../../components/ui/button';
import { Dialog } from '../../components/ui/dialog';
import { ApiError, errorMessage } from '../auth/api';
import type { Profile } from '../auth/api';
import { catalogApi } from '../catalogs/api';
import type { Entry } from '../catalogs/api';
import { vehicleApi } from '../vehicles/api';
import type { Vehicle } from '../vehicles/api';
import {
  calculateFuelTotal,
  calculatePartSubtotal,
  movementApi,
  movementLabels,
  normalizeDecimal4,
  normalizeNonNegativeDecimal4,
  sumMoneyValues,
} from './api';
import type { FundingSource, IncomeMode, Movement, MovementFilters, MovementInput, MovementStatus, MovementType, PartItemInput } from './api';

type OnExpired = (message: string) => void;
type MovementUser = { id: string; name: string; emailNormalized: string };
type MovementOptions = { categories: Entry[]; paymentMethods: Entry[]; periods: Entry[]; suppliers: Entry[]; users: MovementUser[] };
type SaveMovement = (input: MovementInput, reason?: string) => Promise<void>;
type PendingAttachment = { id: string; file: File };

function AttachmentItem({
  attachment,
  onDownload,
}: {
  attachment: Movement['attachments'][number];
  onDownload: (attachment: Movement['attachments'][number]) => void;
}) {
  const isImage = attachment.mime.startsWith('image/');
  const [url, setUrl] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    if (!isImage) return;
    let active = true;
    let objectUrl: string | undefined;
    void movementApi.downloadAttachment(attachment.id).then((blob) => {
      if (!active) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }).catch(() => {
      if (active) setFailed(true);
    });
    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [attachment.id, isImage]);

  return (
    <li className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
      {isImage && (
        url ? (
          <button
            type="button"
            className="group relative block w-full cursor-pointer overflow-hidden rounded-md border border-border bg-muted/20"
            onClick={() => setExpanded(true)}
            aria-label="Ver comprobante en tamaño completo"
          >
            <img
              src={url}
              alt="Miniatura del comprobante"
              loading="lazy"
              className="mx-auto max-h-40 w-full object-contain transition-transform duration-150 group-hover:scale-[1.02]"
            />
          </button>
        ) : failed ? (
          <p className="text-xs text-muted-foreground">No se pudo cargar la miniatura.</p>
        ) : (
          <div className="flex h-28 items-center justify-center rounded-md bg-muted/30 text-xs text-muted-foreground" role="status">
            Cargando miniatura…
          </div>
        )
      )}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="text-muted-foreground">
          {attachment.mime.split('/')[1]?.toUpperCase()} · {Math.ceil(attachment.size / 1024)} KiB · {new Date(attachment.createdAt).toLocaleDateString('es-BO')}
        </span>
        <div className="flex items-center gap-3">
          {isImage && url && (
            <button type="button" className="finance-text-button" onClick={() => setExpanded(true)}>
              Ampliar
            </button>
          )}
          <button type="button" className="finance-text-button" onClick={() => onDownload(attachment)}>
            Descargar
          </button>
        </div>
      </div>
      {expanded && url && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Vista previa del comprobante"
          onClick={() => setExpanded(false)}
        >
          <div className="relative max-h-[90dvh] max-w-4xl overflow-auto rounded-xl border border-border bg-card p-3 shadow-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="mb-2 flex items-center justify-between gap-4">
              <span className="text-xs text-muted-foreground">
                {attachment.mime.split('/')[1]?.toUpperCase()} · {Math.ceil(attachment.size / 1024)} KiB
              </span>
              <button type="button" className="finance-text-button" onClick={() => setExpanded(false)}>
                Cerrar
              </button>
            </div>
            <img src={url} alt="Comprobante en tamaño completo" className="max-h-[80dvh] max-w-full rounded-lg object-contain" />
          </div>
        </div>
      )}
    </li>
  );
}
type DraftPartItem = {
  key: string;
  name: string;
  quantity: string;
  unitPrice: string;
  brand: string;
  warrantyUntil: string;
  installedOn: string;
  installationKm: string;
};

function emptyPartItem(): DraftPartItem {
  return {
    key: crypto.randomUUID(),
    name: '',
    quantity: '1',
    unitPrice: '',
    brand: '',
    warrantyUntil: '',
    installedOn: '',
    installationKm: '',
  };
}

function todayInBusinessZone() {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'America/La_Paz', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
}

function currentMonthCodeInBusinessZone() {
  return todayInBusinessZone().slice(0, 7);
}

function initialInput(movement?: Movement): MovementInput {
  return {
    type: movement?.type ?? 'EXPENSE',
    incomeMode: movement?.incomeMode ?? null,
    vehicleId: movement?.vehicle?.id ?? null,
    categoryId: movement?.category.id ?? '',
    paymentMethodId: movement?.paymentMethod.id ?? '',
    periodId: movement?.period?.id ?? '',
    supplierId: movement?.supplier?.id ?? null,
    relatedUserId: movement?.relatedUser?.id ?? null,
    fundingSource: movement?.fundingSource ?? 'COMPANY',
    amount: movement?.amount ?? '',
    description: movement?.description ?? null,
    reference: movement?.reference ?? null,
    operationDate: movement?.operationDate ?? todayInBusinessZone(),
    fuel: movement?.fuel
      ? {
        fuelTypeId: movement.fuel.fuelType.id,
        quantity: movement.fuel.quantity,
        unitPrice: movement.fuel.unitPrice,
        odometerKm: movement.fuel.odometerKm,
        fullTank: movement.fuel.fullTank,
        station: movement.fuel.station,
      }
      : null,
    items: movement?.items?.length
      ? movement.items.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        subtotal: item.subtotal,
        brand: item.brand,
        warrantyUntil: item.warrantyUntil,
        installedOn: item.installedOn,
        installationKm: item.installationKm,
      }))
      : null,
  };
}

function MovementEditor({
  initial,
  fixedType,
  options,
  vehicles,
  canManage,
  onSave,
  onCancel,
}: {
  initial?: Movement;
  fixedType?: MovementType;
  options: MovementOptions;
  vehicles: Vehicle[];
  canManage: boolean;
  onSave: SaveMovement;
  onCancel: () => void;
}) {
  const defaults = initialInput(initial);
  const [type, setType] = useState<MovementType>(initial?.type ?? fixedType ?? defaults.type);
  const [incomeMode, setIncomeMode] = useState<IncomeMode>(defaults.incomeMode ?? 'SERVICE');
  const [categoryId, setCategoryId] = useState(defaults.categoryId);
  const [paymentMethodId, setPaymentMethodId] = useState(defaults.paymentMethodId);
  const [periodId, setPeriodId] = useState(defaults.periodId);
  const [supplierId, setSupplierId] = useState(defaults.supplierId ?? '');
  const [relatedUserId, setRelatedUserId] = useState(defaults.relatedUserId ?? '');
  const [fundingSource, setFundingSource] = useState<FundingSource>(defaults.fundingSource);
  const [vehicleId, setVehicleId] = useState(defaults.vehicleId ?? '');
  const [amount, setAmount] = useState(defaults.amount);
  const [fuelTypeId, setFuelTypeId] = useState(defaults.fuel?.fuelTypeId ?? '');
  const [fuelQuantity, setFuelQuantity] = useState(defaults.fuel?.quantity ?? '');
  const [fuelUnitPrice, setFuelUnitPrice] = useState(defaults.fuel?.unitPrice ?? '');
  const [fuelOdometerKm, setFuelOdometerKm] = useState(defaults.fuel?.odometerKm != null ? String(defaults.fuel.odometerKm) : '');
  const [fuelFullTank, setFuelFullTank] = useState(defaults.fuel?.fullTank ?? false);
  const [fuelStation, setFuelStation] = useState(defaults.fuel?.station ?? '');
  const [partItems, setPartItems] = useState<DraftPartItem[]>(() => (
    defaults.items?.length
      ? defaults.items.map((item) => ({
        key: crypto.randomUUID(),
        name: item.name,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        brand: item.brand ?? '',
        warrantyUntil: item.warrantyUntil ?? '',
        installedOn: item.installedOn ?? '',
        installationKm: item.installationKm != null ? String(item.installationKm) : '',
      }))
      : [emptyPartItem()]
  ));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const categories = useMemo(
    () => options.categories.filter((entry) => entry.type === type && (entry.kind === 'GENERAL' || entry.kind === 'FUEL' || entry.kind === 'PART')),
    [options.categories, type],
  );
  const selectedCategory = categories.find((entry) => entry.id === categoryId);
  const isFuel = type === 'EXPENSE' && selectedCategory?.kind === 'FUEL';
  const isParts = type === 'EXPENSE' && selectedCategory?.kind === 'PART';
  const selectedVehicle = vehicles.find((vehicle) => vehicle.id === vehicleId);
  const vehicleFuelTypes = useMemo(() => selectedVehicle?.fuelTypes ?? [], [selectedVehicle]);
  const selectedFuelType = vehicleFuelTypes.find((entry) => entry.id === fuelTypeId);
  const computedFuelTotal = useMemo(
    () => (isFuel ? calculateFuelTotal(fuelQuantity, fuelUnitPrice) : null),
    [isFuel, fuelQuantity, fuelUnitPrice],
  );
  const computedPartSubtotals = useMemo(
    () => (isParts ? partItems.map((item) => calculatePartSubtotal(item.quantity, item.unitPrice)) : []),
    [isParts, partItems],
  );
  const computedPartsTotal = useMemo(
    () => (isParts ? sumMoneyValues(computedPartSubtotals) : null),
    [isParts, computedPartSubtotals],
  );

  useEffect(() => {
    if (!categories.some((entry) => entry.id === categoryId)) setCategoryId(categories[0]?.id ?? '');
  }, [categories, categoryId]);

  useEffect(() => {
    if (periodId && options.periods.some((entry) => entry.id === periodId)) return;
    if (!options.periods.length) return;
    const currentCode = currentMonthCodeInBusinessZone();
    const match = options.periods.find((entry) => entry.code === currentCode) ?? options.periods[0];
    if (match) setPeriodId(match.id);
  }, [options.periods, periodId]);

  useEffect(() => {
    if (!isFuel) return;
    if (!vehicleFuelTypes.some((entry) => entry.id === fuelTypeId)) {
      setFuelTypeId(vehicleFuelTypes[0]?.id ?? '');
    }
  }, [isFuel, vehicleFuelTypes, fuelTypeId]);

  useEffect(() => {
    if (isFuel && computedFuelTotal) setAmount(computedFuelTotal);
    if (isParts && computedPartsTotal) setAmount(computedPartsTotal);
  }, [isFuel, computedFuelTotal, isParts, computedPartsTotal]);

  function updatePartItem(key: string, field: keyof Omit<DraftPartItem, 'key'>, value: string) {
    setPartItems((current) => current.map((item) => (item.key === key ? { ...item, [field]: value } : item)));
  }

  function removePartItem(key: string) {
    setPartItems((current) => (current.length > 1 ? current.filter((item) => item.key !== key) : current));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const movementType: MovementType = type;
    const chosenVehicleId = String(form.get('vehicleId') ?? '').trim() || null;
    let fuel: MovementInput['fuel'] = null;
    let items: MovementInput['items'] = null;
    let finalAmount = amount.trim();
    if (isFuel) {
      const quantity = normalizeDecimal4(fuelQuantity);
      const unitPrice = normalizeDecimal4(fuelUnitPrice);
      const total = calculateFuelTotal(fuelQuantity, fuelUnitPrice);
      const kmRaw = fuelOdometerKm.trim();
      const km = kmRaw ? Number(kmRaw) : null;
      if (!quantity || !unitPrice || !total) {
        setError('Ingresa una cantidad mayor que cero y verifica que el combustible tenga precio configurado en Catálogos.');
        return;
      }
      if (km !== null && (!Number.isInteger(km) || km < 0)) {
        setError('Ingresa un kilometraje entero mayor o igual a cero.');
        return;
      }
      if (!fuelTypeId) {
        setError('Selecciona un combustible habilitado para el vehículo.');
        return;
      }
      finalAmount = total;
      fuel = {
        fuelTypeId,
        quantity,
        unitPrice,
        odometerKm: km,
        fullTank: fuelFullTank,
        station: fuelStation.trim() || null,
      };
    }
    if (isParts) {
      if (!partItems.length) {
        setError('Agrega al menos un ítem de repuesto.');
        return;
      }
      const parsedItems: PartItemInput[] = [];
      for (let index = 0; index < partItems.length; index += 1) {
        const draft = partItems[index];
        const name = draft.name.trim();
        const quantity = normalizeDecimal4(draft.quantity);
        const unitPrice = normalizeNonNegativeDecimal4(draft.unitPrice);
        const subtotal = calculatePartSubtotal(draft.quantity, draft.unitPrice);
        if (!name) {
          setError(`Ingresa el nombre del ítem #${index + 1}.`);
          return;
        }
        if (!quantity || !unitPrice || !subtotal) {
          setError(`Verifica cantidad (> 0) y precio unitario (>= 0) del ítem #${index + 1}.`);
          return;
        }
        let installationKm: number | null = null;
        if (draft.installationKm.trim()) {
          const parsedKm = Number(draft.installationKm.trim());
          if (!Number.isInteger(parsedKm) || parsedKm < 0) {
            setError(`El kilometraje de instalación del ítem #${index + 1} debe ser un entero mayor o igual a cero.`);
            return;
          }
          installationKm = parsedKm;
        }
        if ((draft.installedOn.trim() || installationKm !== null) && !chosenVehicleId) {
          setError('Para registrar instalación o kilometraje de un repuesto debes seleccionar un vehículo.');
          return;
        }
        parsedItems.push({
          name,
          quantity,
          unitPrice,
          subtotal,
          brand: draft.brand.trim() || null,
          warrantyUntil: draft.warrantyUntil.trim() || null,
          installedOn: draft.installedOn.trim() || null,
          installationKm,
        });
      }
      const total = sumMoneyValues(parsedItems.map((item) => item.subtotal));
      if (!total) {
        setError('La suma de subtotales debe ser mayor que cero.');
        return;
      }
      finalAmount = total;
      items = parsedItems;
    }
    const input: MovementInput = {
      type: movementType,
      incomeMode: movementType === 'INCOME' ? String(form.get('incomeMode')) as IncomeMode : null,
      vehicleId: chosenVehicleId,
      categoryId: String(form.get('categoryId') ?? ''),
      paymentMethodId: String(form.get('paymentMethodId') ?? ''),
      periodId: String(form.get('periodId') ?? ''),
      supplierId: String(form.get('supplierId') ?? '').trim() || null,
      relatedUserId: String(form.get('relatedUserId') ?? '').trim() || null,
      fundingSource,
      amount: finalAmount,
      description: String(form.get('description') ?? '').trim() || null,
      reference: String(form.get('reference') ?? '').trim() || null,
      operationDate: String(form.get('operationDate') ?? ''),
      fuel,
      items,
    };
    const reason = initial ? String(form.get('reason') ?? '').trim() : undefined;
    setBusy(true);
    setError('');
    try {
      await onSave(input, reason);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" aria-busy={busy} onSubmit={(event) => void submit(event)}>
      {error && <p className="finance-alert" role="alert">{error}</p>}
      <div className="finance-form-grid">
        {!fixedType && (
          <label>Tipo
            <select name="type" value={type} onChange={(event) => setType(event.target.value as MovementType)}>
              <option value="INCOME">Ingreso</option>
              <option value="EXPENSE">Egreso</option>
            </select>
          </label>
        )}
        {type === 'INCOME' && (
          <label>Modalidad
            <select name="incomeMode" value={incomeMode} onChange={(event) => setIncomeMode(event.target.value as IncomeMode)}>
              <option value="SERVICE">Por servicio</option>
              <option value="DAILY">Jornada</option>
            </select>
          </label>
        )}
        <label>Categoría
          <select name="categoryId" value={categoryId} onChange={(event) => setCategoryId(event.target.value)} required disabled={!categories.length}>
            <option value="">Selecciona una categoría</option>
            {categories.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
        <label>Método de pago
          <select name="paymentMethodId" value={paymentMethodId} onChange={(event) => setPaymentMethodId(event.target.value)} required>
            <option value="">Selecciona un método</option>
            {options.paymentMethods.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
        <label>Importe (BOB)
          <input name="amount" type="text" inputMode="decimal" autoComplete="off" placeholder="0.00"
            value={isFuel ? (computedFuelTotal ?? '') : isParts ? (computedPartsTotal ?? '') : amount}
            readOnly={isFuel || isParts}
            onChange={(event) => setAmount(event.target.value)}
            required maxLength={15} />
          <span className="finance-hint">
            {isFuel
              ? 'Calculado exactamente (cantidad × precio unitario, redondeo half-up).'
              : isParts
                ? 'Suma exacta de subtotales redondeados (half-up) de los repuestos.'
                : 'Hasta dos decimales; usa punto como separador.'}
          </span>
        </label>
        <label>Fecha de operación
          <input name="operationDate" type="date" defaultValue={defaults.operationDate} required />
        </label>
        <label>Periodo
          <select name="periodId" value={periodId} onChange={(event) => setPeriodId(event.target.value)} required disabled={!options.periods.length}>
            <option value="">Selecciona un periodo</option>
            {options.periods.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
          </select>
        </label>
        <label>Vehículo{!canManage || type === 'INCOME' || isFuel ? ' (obligatorio)' : ''}
          <select name="vehicleId" value={vehicleId} onChange={(event) => setVehicleId(event.target.value)} required={!canManage || type === 'INCOME' || isFuel}>
            <option value="">{canManage && type === 'EXPENSE' && !isFuel ? 'Sin vehículo' : 'Selecciona un vehículo'}</option>
            {vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.code} · {vehicle.plate}</option>)}
            {defaults.vehicleId && !vehicles.some(({ id }) => id === defaults.vehicleId) && (
              <option value={defaults.vehicleId}>{initial?.vehicle?.code ?? 'Vehículo actual'} · {initial?.vehicle?.plate ?? ''}</option>
            )}
          </select>
        </label>
        {isFuel && (
          <>
            <label>Combustible
              <select
                name="fuelTypeId"
                value={fuelTypeId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setFuelTypeId(nextId);
                  const chosen = vehicleFuelTypes.find((entry) => entry.id === nextId);
                  setFuelUnitPrice(chosen?.defaultPrice ?? '');
                }}
                required
                disabled={!vehicleFuelTypes.length}
              >
                <option value="">{vehicleId ? 'Selecciona un combustible' : 'Primero selecciona un vehículo'}</option>
                {vehicleFuelTypes.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {entry.name} ({entry.unit.code}){entry.defaultPrice ? ` · Bs ${entry.defaultPrice}` : ''}
                  </option>
                ))}
              </select>
              {vehicleId && !vehicleFuelTypes.length && (
                <span className="finance-hint">Este vehículo no tiene combustibles configurados.</span>
              )}
              {selectedFuelType && !fuelUnitPrice && (
                <span className="finance-hint text-destructive">Configura el precio de este combustible en Catálogos → Combustibles.</span>
              )}
              {selectedFuelType && fuelUnitPrice && (
                <span className="finance-hint">Precio de catálogo: Bs {fuelUnitPrice} / {selectedFuelType.unit.code}.</span>
              )}
            </label>
            <label>Cantidad ({selectedFuelType?.unit.code ?? 'unidad'})
              <input name="fuelQuantity" type="text" inputMode="decimal" autoComplete="off" placeholder="0.0000"
                value={fuelQuantity} onChange={(event) => setFuelQuantity(event.target.value)} required maxLength={15} />
              <span className="finance-hint">Hasta cuatro decimales.</span>
            </label>
            <label>Kilometraje (km) (opcional)
              <input name="fuelOdometerKm" type="number" min={0} step={1} placeholder="Opcional"
                value={fuelOdometerKm} onChange={(event) => setFuelOdometerKm(event.target.value)} />
              {selectedVehicle?.latestOdometer && (
                <span className="finance-hint">Última lectura: {selectedVehicle.latestOdometer.km} km.</span>
              )}
            </label>
            <label>Estación (opcional)
              <input name="fuelStation" type="text" maxLength={120} value={fuelStation} onChange={(event) => setFuelStation(event.target.value)} />
            </label>
            <label className="finance-span-two flex items-center gap-2">
              <input className="catalog-check" type="checkbox" checked={fuelFullTank} onChange={(event) => setFuelFullTank(event.target.checked)} />
              <span>Tanque lleno</span>
            </label>
          </>
        )}
        {isParts && (
          <div className="finance-span-two grid gap-3 rounded-lg border border-slate-300/60 p-3 dark:border-slate-700">
            <div className="finance-heading">
              <div>
                <h4>Ítems de repuestos</h4>
                <p className="finance-hint">Compra multiítem en un único egreso · total: {computedPartsTotal ?? '0.00'} BOB ({partItems.length} ítem{partItems.length === 1 ? '' : 's'})</p>
              </div>
              <button className="finance-secondary" type="button" onClick={() => setPartItems((current) => [...current, emptyPartItem()])}>
                Agregar ítem
              </button>
            </div>
            {partItems.map((item, index) => (
              <div key={item.key} className="grid gap-2 rounded-md border border-slate-200/70 p-3 dark:border-slate-800">
                <div className="finance-heading">
                  <strong>Ítem #{index + 1} · Subtotal: {computedPartSubtotals[index] ?? '—'} BOB</strong>
                  {partItems.length > 1 && (
                    <button className="finance-text-button" type="button" onClick={() => removePartItem(item.key)}>
                      Quitar
                    </button>
                  )}
                </div>
                <div className="finance-form-grid">
                  <label>Nombre del repuesto
                    <input type="text" maxLength={160} value={item.name}
                      onChange={(event) => updatePartItem(item.key, 'name', event.target.value)} required />
                  </label>
                  <label>Marca (opcional)
                    <input type="text" maxLength={100} value={item.brand}
                      onChange={(event) => updatePartItem(item.key, 'brand', event.target.value)} />
                  </label>
                  <label>Cantidad
                    <input type="text" inputMode="decimal" placeholder="1.0000" maxLength={15} value={item.quantity}
                      onChange={(event) => updatePartItem(item.key, 'quantity', event.target.value)} required />
                  </label>
                  <label>Precio unitario (BOB)
                    <input type="text" inputMode="decimal" placeholder="0.0000" maxLength={15} value={item.unitPrice}
                      onChange={(event) => updatePartItem(item.key, 'unitPrice', event.target.value)} required />
                  </label>
                  <label>Garantía hasta (opcional)
                    <input type="date" value={item.warrantyUntil}
                      onChange={(event) => updatePartItem(item.key, 'warrantyUntil', event.target.value)} />
                  </label>
                  <label>Fecha de instalación (opcional)
                    <input type="date" value={item.installedOn}
                      onChange={(event) => updatePartItem(item.key, 'installedOn', event.target.value)} />
                  </label>
                  <label>Km de instalación (opcional)
                    <input type="number" min={0} step={1} placeholder="0" value={item.installationKm}
                      onChange={(event) => updatePartItem(item.key, 'installationKm', event.target.value)} />
                  </label>
                </div>
              </div>
            ))}
          </div>
        )}
        {type === 'EXPENSE' && (
          <>
            <label>Proveedor (opcional)
              <select name="supplierId" value={supplierId} onChange={(event) => setSupplierId(event.target.value)}>
                <option value="">Sin proveedor</option>
                {options.suppliers.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select>
            </label>
            <label>Origen de fondos
              <select name="fundingSource" value={fundingSource} onChange={(event) => setFundingSource(event.target.value as FundingSource)}>
                <option value="COMPANY">{movementLabels.COMPANY}</option>
                <option value="USER_LOAN">{movementLabels.USER_LOAN}</option>
              </select>
            </label>
          </>
        )}
        <label>Usuario relacionado {fundingSource === 'USER_LOAN' ? '(requerido para préstamo)' : '(opcional)'}
          <select
            name="relatedUserId"
            value={relatedUserId}
            required={fundingSource === 'USER_LOAN'}
            onChange={(event) => setRelatedUserId(event.target.value)}
          >
            <option value="">{fundingSource === 'USER_LOAN' ? 'Selecciona quién realizó el préstamo' : 'Sin usuario relacionado'}</option>
            {initial?.relatedUser && !options.users.some((u) => u.id === initial.relatedUser!.id) && (
              <option value={initial.relatedUser.id}>{initial.relatedUser.name} ({initial.relatedUser.emailNormalized})</option>
            )}
            {options.users.map((user) => (
              <option key={user.id} value={user.id}>{user.name} ({user.emailNormalized})</option>
            ))}
          </select>
        </label>
        <label>Referencia (opcional)
          <input name="reference" type="text" maxLength={120} defaultValue={defaults.reference ?? ''} />
        </label>
        <label className="finance-span-two">Descripción (opcional)
          <textarea name="description" rows={2} maxLength={500} defaultValue={defaults.description ?? ''} />
        </label>
        {initial && <label className="finance-span-two">Motivo de la corrección
          <input name="reason" type="text" minLength={3} maxLength={500} required />
        </label>}
      </div>
      {!categories.length && <p className="finance-hint">No hay categorías generales activas para este tipo.</p>}
      <div className="finance-actions">
        <button className="finance-primary" disabled={busy || !categories.length || !options.paymentMethods.length}>
          {busy ? 'Guardando…' : initial ? 'Guardar corrección' : (type === 'INCOME' ? 'Registrar ingreso' : 'Registrar egreso')}
        </button>
        <button className="finance-secondary" type="button" disabled={busy} onClick={onCancel}>Cancelar</button>
      </div>
    </form>
  );
}

function useOptions(onExpired: OnExpired, canReadVehicles: boolean) {
  const [options, setOptions] = useState<MovementOptions>({ categories: [], paymentMethods: [], periods: [], suppliers: [], users: [] });
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [vehicleCursor, setVehicleCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    const report = (failure: unknown) => {
      if (failure instanceof ApiError && failure.status === 401) onExpired('Tu sesión venció. Vuelve a iniciar sesión.');
      else if (!cancelled) setError(errorMessage(failure));
    };
    const loads = [
      catalogApi.options().then((catalogs) => {
        if (!cancelled) setOptions((current) => ({
          ...current,
          categories: catalogs.catalogs['financial-categories'],
          paymentMethods: catalogs.catalogs['payment-methods'],
          periods: [...(catalogs.catalogs['financial-periods'] ?? [])].sort((a, b) => (b.code ?? '').localeCompare(a.code ?? '')),
          suppliers: catalogs.catalogs.suppliers,
        }));
      }).catch(report),
      movementApi.users().then((usersPage) => {
        if (!cancelled) setOptions((current) => ({ ...current, users: usersPage.data }));
      }).catch(report),
    ];
    if (canReadVehicles) loads.push(vehicleApi.list().then((vehiclePage) => {
      if (!cancelled) {
        setVehicles(vehiclePage.data);
        setVehicleCursor(vehiclePage.nextCursor);
      }
    }).catch(report));
    Promise.all(loads).finally(() => { if (!cancelled) setBusy(false); });
    return () => { cancelled = true; };
  }, [canReadVehicles, onExpired]);

  const loadMoreVehicles = useCallback(async () => {
    if (!vehicleCursor) return;
    setBusy(true);
    setError('');
    try {
      const page = await vehicleApi.list(vehicleCursor);
      setVehicles((current) => [...current, ...page.data]);
      setVehicleCursor(page.nextCursor);
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired('Tu sesión venció. Vuelve a iniciar sesión.');
      else setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }, [onExpired, vehicleCursor]);

  return { options, vehicles, vehicleCursor, loadMoreVehicles, busy, error };
}

export function MovementPanel({ profile, onExpired, fixedType }: { profile: Profile; onExpired: OnExpired; fixedType?: MovementType }) {
  const canRead = profile.permissions.includes('movements.read_all') || profile.permissions.includes('movements.read_own');
  const canCreate = profile.permissions.includes('movements.create');
  const canManage = profile.permissions.includes('movements.manage');
  const [filters, setFilters] = useState<MovementFilters>({ status: 'ACTIVE', ...(fixedType ? { type: fixedType } : {}) });
  const [rows, setRows] = useState<Movement[]>();
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [selected, setSelected] = useState<Movement>();
  const [detailBusy, setDetailBusy] = useState(false);
  const [editor, setEditor] = useState<'create' | 'edit'>();
  const [voiding, setVoiding] = useState(false);
  const [voidReason, setVoidReason] = useState('');
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<PendingAttachment>();
  const canReadVehicles = profile.permissions.includes('vehicles.read_all') || profile.permissions.includes('vehicles.read_assigned');
  const { options, vehicles, vehicleCursor, loadMoreVehicles, busy: optionsBusy, error: optionsError } = useOptions(onExpired, canReadVehicles);

  const fail = useCallback((failure: unknown) => {
    if (failure instanceof ApiError && failure.status === 401) onExpired('Tu sesión venció. Vuelve a iniciar sesión.');
    else setError(errorMessage(failure));
  }, [onExpired]);

  const load = useCallback(async (cursor?: string) => {
    setBusy(true);
    setError('');
    try {
      const page = await movementApi.list(filters, cursor);
      setRows((current) => cursor ? [...(current ?? []), ...page.data] : page.data);
      setNextCursor(page.nextCursor);
    } catch (failure) {
      fail(failure);
    } finally {
      setBusy(false);
    }
  }, [fail, filters]);

  useEffect(() => { if (canRead) void load(); }, [canRead, load]);

  async function openDetail(id: string) {
    setDetailBusy(true);
    setSelected(undefined);
    setEditor(undefined);
    setVoiding(false);
    setVoidReason('');
    setPendingAttachment(undefined);
    setError('');
    try {
      setSelected(await movementApi.detail(id));
    } catch (failure) {
      fail(failure);
    } finally {
      setDetailBusy(false);
    }
  }

  async function refreshSelected() {
    if (!selected) return;
    const current = await movementApi.detail(selected.id);
    setSelected(current);
  }

  async function save(input: MovementInput, reason?: string) {
    setError('');
    setMessage('');
    try {
      if (editor === 'edit' && selected) {
        const updated = await movementApi.update(selected.id, input, selected.version, reason ?? '');
        setSelected(updated);
        setMessage('Corrección guardada y auditada.');
      } else {
        const created = await movementApi.create(crypto.randomUUID(), input);
        setSelected(created);
        setMessage('Movimiento registrado.');
      }
      setEditor(undefined);
      await load();
    } catch (failure) {
      if (failure instanceof ApiError && failure.status === 401) onExpired('Tu sesión venció. Vuelve a iniciar sesión.');
      if (failure instanceof ApiError && failure.status === 409 && editor === 'edit' && selected) {
        try {
          await refreshSelected();
          setEditor(undefined);
          setError(`${errorMessage(failure)} Se cargó la versión actual; revisa el detalle antes de volver a corregir.`);
          return;
        } catch (refreshFailure) { fail(refreshFailure); }
      }
      throw failure;
    }
  }

  async function voidMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError('');
    try {
      const result = await movementApi.void(selected.id, selected.version, voidReason.trim());
      setSelected(result);
      setVoiding(false);
      setVoidReason('');
      setMessage('Movimiento anulado. Se conservaron el registro y su auditoría.');
      await load();
      setSelected(undefined);
    } catch (failure) {
      fail(failure);
      if (failure instanceof ApiError && failure.status === 409) {
        try {
          await refreshSelected();
          setError(`${errorMessage(failure)} Se cargó la versión actual.`);
        } catch (refreshFailure) { fail(refreshFailure); }
      }
    } finally {
      setBusy(false);
    }
  }

  async function uploadAttachment(pending: PendingAttachment) {
    if (!selected) return;
    if (pending.file.size > 4 * 1024 * 1024) {
      setError('El comprobante supera los 4 MiB.');
      return;
    }
    setAttachmentBusy(true);
    setError('');
    setMessage('');
    try {
      const saved = await movementApi.uploadAttachment(selected.id, pending.id, pending.file);
      await refreshSelected();
      setMessage(`Comprobante adjuntado (${Math.ceil(saved.size / 1024)} KiB).`);
      setPendingAttachment(undefined);
      await load();
    } catch (failure) {
      fail(failure);
    } finally {
      setAttachmentBusy(false);
    }
  }

  async function downloadAttachment(attachment: Movement['attachments'][number]) {
    try {
      const blob = await movementApi.downloadAttachment(attachment.id);
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      const extension = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[attachment.mime] ?? 'bin';
      anchor.download = `comprobante-${attachment.id}.${extension}`;
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (failure) {
      fail(failure);
    }
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const type = String(form.get('type') ?? '') as MovementType | '';
    const status = String(form.get('status') ?? '') as MovementStatus | '';
    setSelected(undefined);
    setVoiding(false);
    setVoidReason('');
    setPendingAttachment(undefined);
    setFilters({
      type: fixedType ?? (type || undefined),
      status: status || undefined,
      from: String(form.get('from') ?? '') || undefined,
      to: String(form.get('to') ?? '') || undefined,
      vehicleId: String(form.get('vehicleId') ?? '') || undefined,
      categoryId: String(form.get('categoryId') ?? '') || undefined,
      paymentMethodId: String(form.get('paymentMethodId') ?? '') || undefined,
      periodId: String(form.get('periodId') ?? '') || undefined,
    });
  }

  const canUploadSelected = Boolean(selected && selected.status === 'ACTIVE' && (
    canManage || (canCreate && selected.createdBy === profile.user.id)
  ));
  const canView = canRead || canCreate || canManage;
  const activeRows = useMemo(() => (rows ?? []).filter((r) => r.status === 'ACTIVE'), [rows]);
  const totalAmount = useMemo(() => sumMoneyValues(activeRows.map((r) => r.amount)) ?? '0.00', [activeRows]);
  const serviceCount = useMemo(() => activeRows.filter((r) => r.incomeMode === 'SERVICE').length, [activeRows]);
  const dailyCount = useMemo(() => activeRows.filter((r) => r.incomeMode === 'DAILY').length, [activeRows]);
  const companyExpenseTotal = useMemo(
    () => sumMoneyValues(activeRows.filter((r) => r.fundingSource !== 'USER_LOAN').map((r) => r.amount)) ?? '0.00',
    [activeRows],
  );
  const loanExpenseTotal = useMemo(
    () => sumMoneyValues(activeRows.filter((r) => r.fundingSource === 'USER_LOAN').map((r) => r.amount)) ?? '0.00',
    [activeRows],
  );
  const filterCategories = useMemo(
    () => (fixedType ? options.categories.filter((c) => c.type === fixedType) : options.categories),
    [fixedType, options.categories],
  );

  if (!canView) return null;

  const isIncomeView = fixedType === 'INCOME';
  const isExpenseView = fixedType === 'EXPENSE';
  const title = isIncomeView ? 'Ingresos' : isExpenseView ? 'Egresos' : 'Ingresos y egresos';
  const subtitle = isIncomeView
    ? 'Control de ingresos por servicio y jornada de la flota (BOB).'
    : isExpenseView
      ? 'Control de gastos operativos, combustible, repuestos y préstamos de usuarios (BOB).'
      : 'Los importes se registran con hasta dos decimales y se validan en el servidor.';

  return (
    <section className="finance-panel" aria-labelledby="finance-title">
      <div className="finance-heading">
        <div>
          <p className="finance-eyebrow">Gestión financiera · BOB</p>
          <h2 id="finance-title">{title}</h2>
          <p className="finance-hint">{subtitle}</p>
        </div>
        {canCreate && <button className="finance-primary" onClick={() => {
          setSelected(undefined);
          setVoiding(false);
          setVoidReason('');
          setPendingAttachment(undefined);
          setError('');
          setEditor('create');
        }}>
          {isIncomeView ? '+ Nuevo ingreso' : isExpenseView ? '+ Nuevo egreso' : 'Nuevo movimiento'}
        </button>}
      </div>

      {rows && (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">{isIncomeView ? 'Ingresos activos' : isExpenseView ? 'Egresos activos' : 'Registros activos'}</p>
            <p className="mt-1 text-2xl font-bold">{activeRows.length}</p>
          </div>
          <div className="rounded-xl border border-border bg-card p-4">
            <p className="text-xs font-medium text-muted-foreground">{isIncomeView ? 'Total ingresado' : isExpenseView ? 'Total gastado' : 'Total listado'}</p>
            <p className={`mt-1 font-mono text-2xl font-bold ${isIncomeView ? 'text-emerald-600 dark:text-emerald-400' : ''}`}>Bs {totalAmount}</p>
          </div>
          {isIncomeView ? (
            <>
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">Por servicio</p>
                <p className="mt-1 text-2xl font-bold">{serviceCount}</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">Por jornada</p>
                <p className="mt-1 text-2xl font-bold">{dailyCount}</p>
              </div>
            </>
          ) : (
            <>
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">Dinero de la empresa</p>
                <p className="mt-1 font-mono text-2xl font-bold">Bs {companyExpenseTotal}</p>
              </div>
              <div className="rounded-xl border border-border bg-card p-4">
                <p className="text-xs font-medium text-muted-foreground">Préstamos de usuarios</p>
                <p className="mt-1 font-mono text-2xl font-bold text-amber-600 dark:text-amber-400">Bs {loanExpenseTotal}</p>
              </div>
            </>
          )}
        </div>
      )}

      {error && <p className="finance-alert" role="alert">{error}</p>}
      {message && <p className="finance-success" role="status">{message}</p>}
      {optionsError && <p className="finance-alert" role="alert">No se pudieron cargar categorías, métodos de pago o vehículos: {optionsError}</p>}

      {canRead && (
        <>
          <form className="finance-filters" onSubmit={applyFilters}>
            {!fixedType && (
              <label>Tipo
                <select name="type" defaultValue={filters.type ?? ''}>
                  <option value="">Todos</option><option value="INCOME">Ingreso</option><option value="EXPENSE">Egreso</option>
                </select>
              </label>
            )}
            <label>Estado
              <select name="status" defaultValue={filters.status ?? 'ACTIVE'}>
                <option value="ACTIVE">Activos</option><option value="VOIDED">Anulados</option>
              </select>
            </label>
            <label>Periodo
              <select name="periodId" defaultValue={filters.periodId ?? ''}>
                <option value="">Todos</option>
                {options.periods.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select>
            </label>
            <label>Desde<input name="from" type="date" defaultValue={filters.from ?? ''} /></label>
            <label>Hasta<input name="to" type="date" defaultValue={filters.to ?? ''} /></label>
            <label>Vehículo
              <select name="vehicleId" defaultValue={filters.vehicleId ?? ''}>
                <option value="">Todos</option>
                {vehicles.map((vehicle) => <option key={vehicle.id} value={vehicle.id}>{vehicle.code} · {vehicle.plate}</option>)}
              </select>
            </label>
            <label>Categoría
              <select name="categoryId" defaultValue={filters.categoryId ?? ''}>
                <option value="">Todas</option>
                {filterCategories.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select>
            </label>
            <label>Método de pago
              <select name="paymentMethodId" defaultValue={filters.paymentMethodId ?? ''}>
                <option value="">Todos</option>
                {options.paymentMethods.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
              </select>
            </label>
            <button className="finance-secondary" disabled={busy}>Aplicar filtros</button>
            {vehicleCursor && <button className="finance-text-button" type="button" disabled={optionsBusy} onClick={() => void loadMoreVehicles()}>
              Cargar más vehículos
            </button>}
          </form>
          {!rows && busy && <p role="status">Cargando {isIncomeView ? 'ingresos' : isExpenseView ? 'egresos' : 'movimientos'}…</p>}
          {!rows && error && <button className="finance-text-button" onClick={() => void load()}>Reintentar</button>}
          {rows?.length === 0 && <p className="finance-empty">No hay {isIncomeView ? 'ingresos' : isExpenseView ? 'egresos' : 'movimientos'} para estos filtros.</p>}
          {rows && rows.length > 0 && (
            <div className="finance-table-scroll">
              <table className="finance-table">
                <thead>
                  <tr>
                    <th scope="col">Fecha</th>
                    <th scope="col">Periodo</th>
                    {isIncomeView && <th scope="col">Modalidad</th>}
                    {!fixedType && <th scope="col">Tipo</th>}
                    <th scope="col">Categoría</th>
                    <th scope="col">Vehículo</th>
                    {isExpenseView && <th scope="col">Proveedor / Usuario</th>}
                    {isExpenseView && <th scope="col">Origen</th>}
                    <th scope="col">Referencia</th>
                    <th scope="col">Estado</th>
                    <th scope="col" className="finance-number">Importe</th>
                    <th scope="col" className="text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody>{rows.map((row) => (
                  <tr key={row.id}>
                    <td><button className="finance-row-link" onClick={() => void openDetail(row.id)}>{row.operationDate}</button></td>
                    <td>{row.period?.name ?? '—'}</td>
                    {isIncomeView && <td>{row.incomeMode ? movementLabels[row.incomeMode] : '—'}</td>}
                    {!fixedType && <td>{movementLabels[row.type]}{row.incomeMode ? ` · ${movementLabels[row.incomeMode]}` : ''}</td>}
                    <td>{row.category.name}</td>
                    <td>{row.vehicle ? `${row.vehicle.code} · ${row.vehicle.plate}` : 'General'}</td>
                    {isExpenseView && <td>{[row.supplier?.name, row.relatedUser?.name].filter(Boolean).join(' · ') || '—'}</td>}
                    {isExpenseView && <td>{row.fundingSource === 'USER_LOAN' ? 'Préstamo' : 'Empresa'}</td>}
                    <td>{row.reference ?? '—'}</td>
                    <td><span className={`finance-status finance-status-${row.status.toLowerCase()}`}>{movementLabels[row.status]}</span></td>
                    <td className="finance-number">{row.amount}</td>
                    <td className="text-right">
                      <div className="inline-flex items-center justify-end gap-1">
                        <Button type="button" size="sm" variant="ghost" onClick={() => void openDetail(row.id)} title="Ver detalle">
                          <Eye className="size-4" />
                        </Button>
                        {canManage && row.status === 'ACTIVE' && (
                          <>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                void openDetail(row.id).then(() => setEditor('edit'));
                              }}
                              title="Editar"
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="text-destructive hover:text-destructive"
                              onClick={() => {
                                void openDetail(row.id).then(() => setVoiding(true));
                              }}
                              title="Anular"
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
          {nextCursor && <button className="finance-secondary finance-more" disabled={busy} onClick={() => void load(nextCursor)}>
            {busy ? 'Cargando…' : 'Ver más movimientos'}
          </button>}
        </>
      )}

      {detailBusy && <p role="status">Cargando detalle…</p>}
      <Dialog
        open={Boolean(selected) && !editor && !voiding}
        onClose={() => {
          setSelected(undefined);
          setVoiding(false);
          setVoidReason('');
        }}
        title={selected ? `${movementLabels[selected.type]} de ${selected.amount} BOB` : 'Detalle del movimiento'}
        description={selected ? `Versión ${selected.version} · ${selected.operationDate}` : undefined}
        className="max-h-[90dvh] max-w-3xl overflow-y-auto"
      >
        {selected && (
          <div className="space-y-4">
            <div className="flex items-center justify-end">
              <span className={`finance-status finance-status-${selected.status.toLowerCase()}`}>{movementLabels[selected.status]}</span>
            </div>
          <dl className="finance-detail-grid">
            <div><dt>Fecha de operación</dt><dd>{selected.operationDate}</dd></div>
            <div><dt>Categoría</dt><dd>{selected.category.name}</dd></div>
            <div><dt>Método de pago</dt><dd>{selected.paymentMethod.name}</dd></div>
            <div><dt>Vehículo</dt><dd>{selected.vehicle ? `${selected.vehicle.code} · ${selected.vehicle.plate}` : 'General'}</dd></div>
            <div><dt>Proveedor</dt><dd>{selected.supplier?.name ?? 'Sin proveedor'}</dd></div>
            <div><dt>Origen de fondos</dt><dd>{movementLabels[selected.fundingSource ?? 'COMPANY']}</dd></div>
            <div><dt>Usuario relacionado</dt><dd>{selected.relatedUser ? `${selected.relatedUser.name} (${selected.relatedUser.emailNormalized})` : 'Sin usuario'}</dd></div>
            <div><dt>Referencia</dt><dd>{selected.reference ?? 'Sin referencia'}</dd></div>
            <div className="finance-span-two"><dt>Descripción</dt><dd>{selected.description ?? 'Sin descripción'}</dd></div>
            {selected.fuel && (
              <>
                <div><dt>Combustible</dt><dd>{selected.fuel.fuelType.name} ({selected.fuel.fuelType.unit.code})</dd></div>
                <div><dt>Cantidad y precio</dt><dd>{selected.fuel.quantity} {selected.fuel.fuelType.unit.code} × {selected.fuel.unitPrice} BOB</dd></div>
                <div><dt>Kilometraje</dt><dd>{selected.fuel.odometerKm} km{selected.fuel.fullTank ? ' · Tanque lleno' : ''}</dd></div>
                <div><dt>Estación</dt><dd>{selected.fuel.station ?? 'Sin estación'}</dd></div>
              </>
            )}
            {selected.voidReason && <div className="finance-span-two"><dt>Motivo de anulación</dt><dd>{selected.voidReason}</dd></div>}
          </dl>

          {selected.items.length > 0 && (
            <div className="finance-attachments">
              <h4>Ítems de repuestos ({selected.items.length})</h4>
              <div className="finance-table-scroll">
                <table className="finance-table">
                  <thead>
                    <tr>
                      <th scope="col">Repuesto</th>
                      <th scope="col">Marca</th>
                      <th scope="col">Cant. × Precio</th>
                      <th scope="col">Garantía / Instalación</th>
                      <th scope="col" className="finance-number">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selected.items.map((item) => (
                      <tr key={item.id}>
                        <td>{item.name}</td>
                        <td>{item.brand ?? '—'}</td>
                        <td>{item.quantity} × {item.unitPrice}</td>
                        <td>
                          {[
                            item.warrantyUntil ? `Garantía: ${item.warrantyUntil}` : null,
                            item.installedOn ? `Inst.: ${item.installedOn}` : null,
                            item.installationKm != null ? `${item.installationKm} km` : null,
                          ].filter(Boolean).join(' · ') || '—'}
                        </td>
                        <td className="finance-number">{item.subtotal}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div className="finance-attachments">
            <div className="finance-heading">
              <div><h4>Comprobantes</h4><p className="finance-hint">PDF, JPEG, PNG o WebP · máximo 4 MiB por archivo</p></div>
              {canUploadSelected && <label className="finance-secondary finance-file-label">
                {attachmentBusy ? 'Subiendo…' : 'Adjuntar archivo'}
                <input type="file" accept="application/pdf,image/jpeg,image/png,image/webp" disabled={attachmentBusy}
                  onChange={(event) => {
                    const file = event.currentTarget.files?.[0];
                    event.currentTarget.value = '';
                    if (file) {
                      const pending = { id: crypto.randomUUID(), file };
                      setPendingAttachment(pending);
                      void uploadAttachment(pending);
                    }
                  }} />
              </label>}
            </div>
            {pendingAttachment && !attachmentBusy && <div className="finance-pending-upload" role="status">
              <span>No se confirmó la carga de {pendingAttachment.file.name}. El reintento conservará el mismo ID.</span>
              <div className="finance-actions">
                <button className="finance-secondary" onClick={() => void uploadAttachment(pendingAttachment)}>Reintentar carga</button>
                <button className="finance-text-button" onClick={() => setPendingAttachment(undefined)}>Descartar archivo</button>
              </div>
            </div>}
            {selected.attachments.length === 0 ? <p className="finance-empty">Todavía no hay comprobantes adjuntos.</p> : (
              <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {selected.attachments.map((attachment) => (
                  <AttachmentItem
                    key={attachment.id}
                    attachment={attachment}
                    onDownload={(item) => void downloadAttachment(item)}
                  />
                ))}
              </ul>
            )}
          </div>

          </div>
        )}
      </Dialog>

      <Dialog
        open={Boolean(selected) && voiding && !editor}
        onClose={() => {
          setVoiding(false);
          setVoidReason('');
          setSelected(undefined);
        }}
        title={selected ? `Anular ${movementLabels[selected.type].toLowerCase()} de ${selected.amount} BOB` : 'Anular movimiento'}
        description="El registro se conservará en auditoría con el motivo indicado."
      >
        {selected && canManage && selected.status === 'ACTIVE' && (
          <form className="space-y-4" onSubmit={(event) => void voidMovement(event)}>
            <label className="block text-sm font-medium">
              Motivo de anulación
              <input
                className="mt-1.5 block h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm"
                value={voidReason}
                onChange={(event) => setVoidReason(event.target.value)}
                minLength={3}
                maxLength={500}
                placeholder="Indica el motivo de la anulación…"
                required
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                className="finance-secondary"
                type="button"
                disabled={busy}
                onClick={() => {
                  setVoiding(false);
                  setVoidReason('');
                  setSelected(undefined);
                }}
              >
                Cancelar
              </button>
              <button className="finance-danger" disabled={busy || voidReason.trim().length < 3}>
                {busy ? 'Anulando…' : 'Confirmar anulación'}
              </button>
            </div>
          </form>
        )}
      </Dialog>

      <Dialog
        open={editor === 'create' || (editor === 'edit' && Boolean(selected))}
        onClose={() => setEditor(undefined)}
        title={
          editor === 'edit' && selected
            ? (selected.type === 'INCOME' ? 'Corregir ingreso' : 'Corregir egreso')
            : isIncomeView
              ? 'Nuevo ingreso'
              : isExpenseView
                ? 'Nuevo egreso'
                : 'Nuevo movimiento'
        }
        description={
          editor === 'edit'
            ? 'Actualiza los datos del movimiento seleccionado.'
            : isIncomeView
              ? 'Registra un ingreso operativo o de servicio.'
              : 'Registra un egreso operativo, combustible o gasto con préstamo de usuario.'
        }
        className="max-h-[90dvh] max-w-2xl overflow-y-auto"
      >
        {editor === 'create' && (
          <MovementEditor
            fixedType={fixedType}
            options={options}
            vehicles={vehicles}
            canManage={canManage}
            onSave={save}
            onCancel={() => setEditor(undefined)}
          />
        )}
        {editor === 'edit' && selected && (
          <MovementEditor
            key={selected.id}
            initial={selected}
            options={options}
            vehicles={vehicles}
            canManage={canManage}
            onSave={save}
            onCancel={() => setEditor(undefined)}
          />
        )}
      </Dialog>
    </section>
  );
}
