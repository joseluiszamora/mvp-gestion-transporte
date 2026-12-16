import { authenticatedRequest } from '../auth/api';

export type TripServiceType = 'CONTRACT' | 'DISTRIBUTION' | 'CRATE_PICKUP';
export type TripMode = 'ONE_WAY' | 'ROUND_TRIP';
export type TripStatus = 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';

export type ClientRecord = {
  id: string;
  name: string;
  nit: string | null;
  contactName: string | null;
  phone: string | null;
  address: string | null;
  active?: boolean;
};

export type TripLookups = {
  clients: ClientRecord[];
  vehicles: { id: string; code: string; plate: string; brand: string; model: string }[];
  users: { id: string; name: string; email: string; roles: string[] }[];
};

export type TripFinancials = {
  incomeTotal: string;
  expenseTotal: string;
  netMargin: string;
  movementsCount: number;
};

export type TripItem = {
  id: string;
  code: string;
  serviceType: TripServiceType;
  tripMode: TripMode | null;
  status: TripStatus;
  departureDate: string;
  returnDate: string | null;
  origin: string | null;
  destination: string | null;
  routeName: string | null;
  deliveryPointsCount: number | null;
  collectedAmount: string | null;
  crateCount: number | null;
  agreedAmount: string | null;
  startOdometerKm: number | null;
  endOdometerKm: number | null;
  cargoDescription: string | null;
  notes: string | null;
  cancelReason: string | null;
  client: { id: string; name: string } | null;
  vehicle: { id: string; code: string; plate: string; brand: string; model: string };
  driver: { id: string; name: string };
  helper: { id: string; name: string } | null;
  financials: TripFinancials;
};

export type TripDetail = TripItem & {
  movements: {
    id: string;
    type: 'INCOME' | 'EXPENSE';
    operationDate: string;
    amount: string;
    description: string | null;
    reference: string | null;
    categoryName: string;
  }[];
};

export type TripFilters = {
  serviceType?: TripServiceType;
  status?: TripStatus;
  clientId?: string;
  vehicleId?: string;
};

export const tripsApi = {
  lookups: () => authenticatedRequest<TripLookups>('/trips/lookups'),

  list: (filters: TripFilters = {}) => {
    const params = new URLSearchParams();
    if (filters.serviceType) params.set('serviceType', filters.serviceType);
    if (filters.status) params.set('status', filters.status);
    if (filters.clientId) params.set('clientId', filters.clientId);
    if (filters.vehicleId) params.set('vehicleId', filters.vehicleId);
    const qs = params.toString();
    return authenticatedRequest<{ data: TripItem[] }>(`/trips${qs ? `?${qs}` : ''}`);
  },

  detail: (id: string) => authenticatedRequest<TripDetail>(`/trips/${id}`),

  create: (body: Record<string, unknown>) =>
    authenticatedRequest<{ id: string; code: string }>('/trips', {
      method: 'POST',
      body,
    }),

  update: (id: string, body: Record<string, unknown>) =>
    authenticatedRequest<{ id: string; code: string; status: TripStatus }>(`/trips/${id}`, {
      method: 'PATCH',
      body,
    }),

  listClients: () => authenticatedRequest<{ data: ClientRecord[] }>('/trips/clients'),

  createClient: (body: { name: string; nit?: string; contactName?: string; phone?: string; address?: string }) =>
    authenticatedRequest<ClientRecord>('/trips/clients', {
      method: 'POST',
      body,
    }),

  updateClient: (
    id: string,
    body: { name?: string; nit?: string; contactName?: string; phone?: string; address?: string; active?: boolean },
  ) =>
    authenticatedRequest<ClientRecord>(`/trips/clients/${id}`, {
      method: 'PATCH',
      body,
    }),
};
