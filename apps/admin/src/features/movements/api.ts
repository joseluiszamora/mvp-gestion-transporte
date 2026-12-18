import { authenticatedRequest } from '../auth/api';

export type MovementType = 'INCOME' | 'EXPENSE';
export type IncomeMode = 'SERVICE' | 'DAILY';
export type MovementStatus = 'ACTIVE' | 'VOIDED';
export type FundingSource = 'COMPANY' | 'USER_LOAN';
export type ReimbursementStatus = 'PENDING' | 'REIMBURSED';

export type ReimbursementsResponse = {
  summaryByUser: {
    user: { id: string; name: string; emailNormalized: string };
    count: number;
    total: string;
  }[];
  pendingMovements: Movement[];
  history: {
    id: string;
    user: { id: string; name: string; emailNormalized: string };
    paymentMethod: { id: string; name: string };
    amount: string;
    reimbursedOn: string;
    reference: string | null;
    notes: string | null;
    hasReceipt?: boolean;
    receiptMime?: string | null;
    receiptSize?: number | null;
    movementCount: number;
    createdAt: string;
  }[];
};

export type MovementAttachment = { id: string; mime: string; size: number; createdAt: string };
export type FuelDetail = {
  id: string;
  fuelType: { id: string; name: string; unit: { id: string; code: string; name: string } };
  quantity: string;
  unitPrice: string;
  odometerKm: number | null;
  fullTank: boolean;
  station: string | null;
};
export type FuelInput = {
  fuelTypeId: string;
  quantity: string;
  unitPrice: string;
  odometerKm: number | null;
  fullTank: boolean;
  station: string | null;
};
export type PartItemDetail = {
  id: string;
  name: string;
  quantity: string;
  unitPrice: string;
  subtotal: string;
  brand: string | null;
  warrantyUntil: string | null;
  installedOn: string | null;
  installationKm: number | null;
};
export type PartItemInput = {
  name: string;
  quantity: string;
  unitPrice: string;
  subtotal: string;
  brand: string | null;
  warrantyUntil: string | null;
  installedOn: string | null;
  installationKm: number | null;
};
export type Movement = {
  id: string;
  type: MovementType;
  incomeMode: IncomeMode | null;
  vehicle: { id: string; code: string; plate: string } | null;
  category: { id: string; name: string; type: MovementType; kind: 'GENERAL' | 'FUEL' | 'PART' };
  paymentMethod: { id: string; name: string };
  period?: { id: string; code: string; name: string };
  supplier: { id: string; name: string } | null;
  relatedUser: { id: string; name: string; emailNormalized: string } | null;
  fundingSource: FundingSource;
  reimbursementStatus?: ReimbursementStatus | null;
  reimbursementId?: string | null;
  amount: string;
  description: string | null;
  reference: string | null;
  operationDate: string;
  occurredAt: string | null;
  status: MovementStatus;
  createdBy: string;
  updatedBy: string | null;
  voidedBy: string | null;
  voidedAt: string | null;
  voidReason: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  attachments: MovementAttachment[];
  fuel: FuelDetail | null;
  items: PartItemDetail[];
};

export type MovementPage = { data: Movement[]; nextCursor: string | null };
export type MovementFilters = {
  type?: MovementType;
  status?: MovementStatus;
  from?: string;
  to?: string;
  vehicleId?: string;
  categoryId?: string;
  paymentMethodId?: string;
  periodId?: string;
};
export type MovementInput = {
  type: MovementType;
  incomeMode: IncomeMode | null;
  vehicleId: string | null;
  categoryId: string;
  paymentMethodId: string;
  periodId: string;
  supplierId: string | null;
  relatedUserId: string | null;
  fundingSource: FundingSource;
  reimbursementStatus?: ReimbursementStatus | null;
  reimbursementId?: string | null;
  amount: string;
  description: string | null;
  reference: string | null;
  operationDate: string;
  fuel: FuelInput | null;
  items: PartItemInput[] | null;
};

const decimal4 = /^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?$/;

function toScaled4(raw: string, allowZero = false): bigint | null {
  const normalized = raw.trim().replace(',', '.');
  if (!decimal4.test(normalized)) return null;
  const [intPart, fracPart = ''] = normalized.split('.');
  const scaled = BigInt(intPart) * 10_000n + BigInt(fracPart.padEnd(4, '0'));
  return allowZero ? scaled : scaled > 0n ? scaled : null;
}

function formatCents(cents: bigint): string {
  return `${cents / 100n}.${(cents % 100n).toString().padStart(2, '0')}`;
}

export function calculateFuelTotal(quantityRaw: string, unitPriceRaw: string): string | null {
  const q = toScaled4(quantityRaw);
  const p = toScaled4(unitPriceRaw);
  if (q === null || p === null) return null;
  const cents = (q * p + 500_000n) / 1_000_000n;
  if (cents <= 0n) return null;
  return formatCents(cents);
}

export function calculatePartSubtotal(quantityRaw: string, unitPriceRaw: string): string | null {
  const q = toScaled4(quantityRaw, false);
  const p = toScaled4(unitPriceRaw, true);
  if (q === null || p === null) return null;
  const cents = (q * p + 500_000n) / 1_000_000n;
  return formatCents(cents);
}

export function sumMoneyValues(values: readonly (string | null)[]): string | null {
  if (!values.length) return null;
  let totalCents = 0n;
  for (const value of values) {
    if (!value || !/^(?:0|[1-9][0-9]{0,11})\.[0-9]{2}$/.test(value)) return null;
    const [whole, frac] = value.split('.');
    totalCents += BigInt(whole) * 100n + BigInt(frac);
  }
  return totalCents > 0n ? formatCents(totalCents) : null;
}

export function normalizeDecimal4(raw: string): string | null {
  const scaled = toScaled4(raw, false);
  if (scaled === null) return null;
  return `${scaled / 10_000n}.${(scaled % 10_000n).toString().padStart(4, '0')}`;
}

export function normalizeNonNegativeDecimal4(raw: string): string | null {
  const scaled = toScaled4(raw, true);
  if (scaled === null) return null;
  return `${scaled / 10_000n}.${(scaled % 10_000n).toString().padStart(4, '0')}`;
}

function query(filters: MovementFilters, cursor?: string) {
  const params = new URLSearchParams({ limit: '25' });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  if (cursor) params.set('cursor', cursor);
  return params.toString();
}

export const movementApi = {
  list: (filters: MovementFilters, cursor?: string) =>
    authenticatedRequest<MovementPage>(`/movements?${query(filters, cursor)}`),
  users: () =>
    authenticatedRequest<{ data: { id: string; name: string; emailNormalized: string }[] }>('/movements/users'),
  reimbursements: () => authenticatedRequest<ReimbursementsResponse>('/movements/reimbursements'),
  createReimbursement: (body: {
    userId: string;
    movementIds: string[];
    paymentMethodId: string;
    reimbursedOn: string;
    reference?: string | null;
    notes?: string | null;
  }) => authenticatedRequest<{ id: string; amount: string; movementCount: number }>('/movements/reimbursements', {
    method: 'POST',
    body,
  }),
  uploadReimbursementReceipt: (id: string, file: File) =>
    authenticatedRequest<{ id: string; mime: string; size: number }>(`/movements/reimbursements/${encodeURIComponent(id)}/receipt`, {
      body: file,
    }),
  downloadReimbursementReceipt: (id: string) =>
    authenticatedRequest<Blob>(`/movements/reimbursements/${encodeURIComponent(id)}/receipt`, { download: true }),
  detail: (id: string) => authenticatedRequest<Movement>(`/movements/${encodeURIComponent(id)}`),
  create: (id: string, input: MovementInput) => authenticatedRequest<Movement>('/movements', {
    body: { id, ...input },
  }),
  update: (id: string, input: MovementInput, expectedVersion: number, reason: string) =>
    authenticatedRequest<Movement>(`/movements/${encodeURIComponent(id)}`, {
      method: 'PATCH', body: { ...input, expectedVersion, reason },
    }),
  void: (id: string, expectedVersion: number, reason: string) =>
    authenticatedRequest<Movement>(`/movements/${encodeURIComponent(id)}/void`, {
      method: 'POST', body: { expectedVersion, reason },
    }),
  uploadAttachment: (movementId: string, attachmentId: string, file: File) =>
    authenticatedRequest<MovementAttachment>(`/movements/${encodeURIComponent(movementId)}/attachments`, {
      body: file, headers: { 'X-Attachment-Id': attachmentId },
    }),
  downloadAttachment: (id: string) =>
    authenticatedRequest<Blob>(`/attachments/${encodeURIComponent(id)}/content`, { download: true }),
};

export const movementLabels = {
  INCOME: 'Ingreso',
  EXPENSE: 'Egreso',
  SERVICE: 'Por servicio',
  DAILY: 'Jornada',
  ACTIVE: 'Activo',
  VOIDED: 'Anulado',
  COMPANY: 'Dinero de la empresa',
  USER_LOAN: 'Préstamo de usuario',
} as const;
