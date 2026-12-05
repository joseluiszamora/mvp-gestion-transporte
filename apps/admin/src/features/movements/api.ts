import { authenticatedRequest } from '../auth/api';

export type MovementType = 'INCOME' | 'EXPENSE';
export type IncomeMode = 'SERVICE' | 'DAILY';
export type MovementStatus = 'ACTIVE' | 'VOIDED';

export type MovementAttachment = { id: string; mime: string; size: number; createdAt: string };
export type Movement = {
  id: string;
  type: MovementType;
  incomeMode: IncomeMode | null;
  vehicle: { id: string; code: string; plate: string } | null;
  category: { id: string; name: string; type: MovementType; kind: 'GENERAL' | 'FUEL' | 'PART' };
  paymentMethod: { id: string; name: string };
  supplier: { id: string; name: string } | null;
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
};
export type MovementInput = {
  type: MovementType;
  incomeMode: IncomeMode | null;
  vehicleId: string | null;
  categoryId: string;
  paymentMethodId: string;
  supplierId: string | null;
  amount: string;
  description: string | null;
  reference: string | null;
  operationDate: string;
};

function query(filters: MovementFilters, cursor?: string) {
  const params = new URLSearchParams({ limit: '25' });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  if (cursor) params.set('cursor', cursor);
  return params.toString();
}

export const movementApi = {
  list: (filters: MovementFilters, cursor?: string) =>
    authenticatedRequest<MovementPage>(`/movements?${query(filters, cursor)}`),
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
} as const;
