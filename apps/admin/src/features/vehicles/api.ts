import { authenticatedRequest } from '../auth/api';

export const vehicleStates = {
  ACTIVE: 'Activo',
  MAINTENANCE: 'Mantenimiento',
  INACTIVE: 'Inactivo',
  OUT_OF_SERVICE: 'Fuera de servicio',
} as const;

export const vehicleOwnerships = {
  OWN: 'Propio',
  ASSOCIATED: 'Asociado',
} as const;

export type VehicleOwnership = keyof typeof vehicleOwnerships;
export type VehicleStatus = keyof typeof vehicleStates;
export type Vehicle = {
  id: string;
  code: string;
  plate: string;
  brand: string;
  model: string;
  ownershipType: VehicleOwnership;
  ownerName?: string | null;
  ownerContact?: string | null;
  year: number | null;
  color: string | null;
  chassis?: string | null;
  engine?: string | null;
  capacityKg: string | null;
  purchasedOn?: string | null;
  purchaseAmount?: string | null;
  purchaseSupplier?: string | null;
  status: VehicleStatus;
  notes?: string | null;
  vehicleType: { id: string; name: string; active: boolean };
  photo: VehiclePhoto | null;
  fuelTypes: { id: string; name: string; active: boolean; defaultPrice?: string | null; unit: { code: string } }[];
  latestOdometer: { km: number; occurredAt: string } | null;
};

export type Assignment = {
  id: string; userId: string; assignedAt: string; revokedAt: string | null; revokeReason?: string | null;
  membership: { user: { name: string } };
};
export type Document = {
  id: string; number: string; issuedOn: string | null; expiresOn: string | null;
  documentType: { id: string; name: string; active: boolean };
  attachment: DocumentFile | null;
};
type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';
type VehiclePhoto = { id: string; mime: ImageMime; size: number };
export type DocumentFile = { id: string; mime: 'application/pdf' | ImageMime; size: number };
export type OdometerSource =
  | 'FUEL'
  | 'TRIP_START'
  | 'TRIP_END'
  | 'INSPECTION'
  | 'WORKSHOP_ENTRY'
  | 'WORKSHOP_EXIT'
  | 'MANUAL'
  | 'GPS';

export const odometerSourceLabels: Record<OdometerSource, string> = {
  FUEL: 'Combustible',
  TRIP_START: 'Inicio de viaje',
  TRIP_END: 'Fin de viaje',
  INSPECTION: 'Inspección',
  WORKSHOP_ENTRY: 'Ingreso a taller',
  WORKSHOP_EXIT: 'Salida de taller',
  MANUAL: 'Manual',
  GPS: 'GPS',
};

export type Reading = {
  id: string;
  km: number;
  occurredAt: string;
  source?: OdometerSource;
  isReplacement?: boolean;
  anomalyFlag?: boolean;
  notes?: string | null;
};
type Driver = { id: string; name: string; emailNormalized: string };
type Page<T> = { data: T[]; nextCursor: string | null };
type Input = Record<string, unknown>;

function pathWithCursor(path: string, cursor?: string, search?: string, ownershipType?: VehicleOwnership) {
  const params = new URLSearchParams({ limit: '25' });
  if (cursor) params.set('cursor', cursor);
  if (search) params.set('search', search);
  if (ownershipType) params.set('ownershipType', ownershipType);
  return `${path}?${params}`;
}

export const vehicleApi = {
  list: (cursor?: string, search?: string, ownershipType?: VehicleOwnership) =>
    authenticatedRequest<Page<Vehicle>>(pathWithCursor('/vehicles', cursor, search, ownershipType)),
  detail: (id: string) => authenticatedRequest<Vehicle>(`/vehicles/${encodeURIComponent(id)}`),
  uploadPhoto: (id: string, file: File) => authenticatedRequest<VehiclePhoto>(`/vehicles/${id}/photo`, { body: file }),
  downloadPhoto: (id: string) => authenticatedRequest<Blob>(`/vehicles/${id}/photo`, { download: true }),
  save: (data: Input, id?: string) => authenticatedRequest<Vehicle>(
    id ? `/vehicles/${encodeURIComponent(id)}` : '/vehicles',
    { method: id ? 'PATCH' : 'POST', body: data },
  ),
  assignments: (id: string, cursor?: string) => authenticatedRequest<Page<Assignment>>(pathWithCursor(`/vehicles/${id}/assignments`, cursor)),
  drivers: (cursor?: string) => authenticatedRequest<Page<Driver>>(pathWithCursor('/vehicles/assignable-users', cursor)),
  assign: (id: string, userId: string, assignedAt?: string) =>
    authenticatedRequest<unknown>(`/vehicles/${id}/assignments`, { body: { userId, ...(assignedAt ? { assignedAt } : {}) } }),
  revoke: (id: string, userId: string, data: { revokedAt?: string; reason: string }) =>
    authenticatedRequest<void>(`/vehicles/${id}/assignments/${userId}`, { method: 'DELETE', body: data }),
  documents: (id: string, cursor?: string) => authenticatedRequest<Page<Document>>(pathWithCursor(`/vehicles/${id}/documents`, cursor)),
  document: (id: string, data: Input) => authenticatedRequest<Document>(`/vehicles/${id}/documents`, { body: data }),
  uploadDocumentFile: (id: string, documentId: string, file: File) => authenticatedRequest<DocumentFile>(
    `/vehicles/${id}/documents/${documentId}/content`, { body: file },
  ),
  downloadDocumentFile: (id: string, documentId: string) => authenticatedRequest<Blob>(
    `/vehicles/${id}/documents/${documentId}/content`, { download: true },
  ),
  odometer: (id: string, cursor?: string) => authenticatedRequest<Page<Reading>>(pathWithCursor(`/vehicles/${id}/odometer`, cursor)),
  readOdometer: (id: string, data: Input) => authenticatedRequest<Reading>(`/vehicles/${id}/odometer`, { body: data }),
  voidOdometer: (id: string, readingId: string, reason: string) =>
    authenticatedRequest<void>(`/vehicles/${id}/odometer/${readingId}/void`, { method: 'POST', body: { reason } }),
};
