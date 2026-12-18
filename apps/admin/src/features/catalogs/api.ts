import { authenticatedRequest } from '../auth/api';

export const catalogLabels = {
  'financial-categories': 'Categorías financieras',
  'financial-periods': 'Periodos financieros',
  'payment-methods': 'Métodos de pago',
  units: 'Unidades de medida',
  'fuel-types': 'Combustibles',
  'vehicle-types': 'Tipos de vehículo',
  'document-types': 'Tipos de documento',
  'maintenance-categories': 'Mantenimientos y reparaciones',
  'maintenance-types': 'Tipos de mantenimiento',
  suppliers: 'Proveedores',
} as const;

export type CatalogKey = keyof typeof catalogLabels;
export const catalogs = Object.keys(catalogLabels) as CatalogKey[];

export type Entry = {
  id: string;
  name: string;
  active: boolean;
  type?: 'INCOME' | 'EXPENSE';
  kind?: 'GENERAL' | 'FUEL' | 'PART';
  parentId?: string | null;
  unitId?: string;
  defaultPrice?: string | null;
  code?: string;
  contact?: string | null;
  description?: string | null;
};

export type CompanySettings = {
  name: string;
  legalName: string;
  nit: string | null;
  timezone: string;
  settings: { contact: string | null } | null;
};

type Page = { data: Entry[]; nextCursor: string | null };

export const catalogApi = {
  list: (catalog: CatalogKey, includeInactive: boolean, cursor?: string) => {
    const query = new URLSearchParams({ limit: '30', includeInactive: String(includeInactive) });
    if (cursor) query.set('cursor', cursor);
    return authenticatedRequest<Page>(`/catalogs/${catalog}?${query}`);
  },
  options: () => authenticatedRequest<{ catalogs: Record<CatalogKey, Entry[]> }>('/catalogs'),
  save: (catalog: CatalogKey, body: Partial<Omit<Entry, 'id'>>, id?: string) =>
    authenticatedRequest<Entry>(`/catalogs/${catalog}${id ? `/${encodeURIComponent(id)}` : ''}`, {
      body, method: id ? 'PATCH' : 'POST',
    }),
  company: () => authenticatedRequest<CompanySettings>('/settings/company'),
  saveCompany: (body: { name: string; legalName: string; nit: string | null; contact: string | null }) =>
    authenticatedRequest<CompanySettings>('/settings/company', { body, method: 'PATCH' }),
};
