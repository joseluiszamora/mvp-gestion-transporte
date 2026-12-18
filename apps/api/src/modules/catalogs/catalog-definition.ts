import { z } from 'zod';

export const manageCatalogsPermission = 'catalogs.manage';
const name = z.string().trim().min(1).max(120);
const common = { name, active: z.boolean() };
const uuid = z.uuid();
const contact = z.string().trim().min(1).max(250).nullable();
const code = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{0,15}$/);
const price = z.string().trim().regex(/^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?$/).nullable();
const financial = {
  ...common,
  type: z.enum(['INCOME', 'EXPENSE']),
  kind: z.enum(['GENERAL', 'FUEL', 'PART']),
  parentId: uuid.nullable(),
};

export const definitions = {
  'financial-categories': {
    table: 'financial_categories',
    fields: { type: 'type', kind: 'kind', parentId: 'parent_id' },
    create: z.strictObject({ ...financial, active: common.active.default(true), kind: financial.kind.default('GENERAL'), parentId: financial.parentId.default(null) }),
    update: z.strictObject(financial).partial(),
  },
  'payment-methods': {
    table: 'payment_methods',
    fields: {},
    create: z.strictObject({ ...common, active: common.active.default(true) }),
    update: z.strictObject(common).partial(),
  },
  'financial-periods': {
    table: 'financial_periods',
    fields: { code: 'code' },
    create: z.strictObject({ ...common, code, active: common.active.default(true) }),
    update: z.strictObject({ ...common, code }).partial(),
  },
  units: {
    table: 'units_of_measure',
    fields: { code: 'code' },
    create: z.strictObject({ ...common, code, active: common.active.default(true) }),
    update: z.strictObject({ ...common, code }).partial(),
  },
  'fuel-types': {
    table: 'fuel_types',
    fields: { unitId: 'unit_id', defaultPrice: 'default_price' },
    create: z.strictObject({ ...common, unitId: uuid, defaultPrice: price.default(null), active: common.active.default(true) }),
    update: z.strictObject({ ...common, unitId: uuid, defaultPrice: price }).partial(),
  },
  'vehicle-types': {
    table: 'vehicle_types',
    fields: {},
    create: z.strictObject({ ...common, active: common.active.default(true) }),
    update: z.strictObject(common).partial(),
  },
  'document-types': {
    table: 'document_types',
    fields: {},
    create: z.strictObject({ ...common, active: common.active.default(true) }),
    update: z.strictObject(common).partial(),
  },
  'maintenance-categories': {
    table: 'maintenance_categories',
    fields: {},
    create: z.strictObject({ ...common, active: common.active.default(true) }),
    update: z.strictObject(common).partial(),
  },
  'maintenance-types': {
    table: 'maintenance_types',
    fields: { description: 'description' },
    create: z.strictObject({ ...common, description: contact.default(null), active: common.active.default(true) }),
    update: z.strictObject({ ...common, description: contact }).partial(),
  },
  suppliers: {
    table: 'suppliers',
    fields: { contact: 'contact' },
    create: z.strictObject({ ...common, contact: contact.default(null), active: common.active.default(true) }),
    update: z.strictObject({ ...common, contact }).partial(),
  },
} as const;

export type CatalogName = keyof typeof definitions;
export const catalogNames = Object.keys(definitions) as CatalogName[];
export const catalogName = z.enum(catalogNames);

export const companyUpdate = z.strictObject({
  name,
  legalName: z.string().trim().min(1).max(160),
  nit: z.string().trim().min(1).max(40).nullable(),
  contact,
}).partial();

export type CatalogPatch = z.output<(typeof definitions)[CatalogName]['update']>;
export type CatalogCreate = z.output<(typeof definitions)[CatalogName]['create']>;
export type CompanyUpdate = z.output<typeof companyUpdate>;
