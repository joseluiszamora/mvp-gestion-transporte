import { Prisma } from '../../generated/prisma/client.js';
import { definitions } from './catalog-definition.js';
import type { CatalogCreate, CatalogName, CatalogPatch } from './catalog-definition.js';

type QueryClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
type CatalogFields = Partial<{
  code: string;
  type: 'INCOME' | 'EXPENSE';
  kind: 'GENERAL' | 'FUEL' | 'PART';
  parentId: string | null;
  unitId: string;
  defaultPrice: string | null;
  description: string | null;
  contact: string | null;
}>;
export type CatalogRecord = CatalogFields & { id: string; name: string; active: boolean };

function columns(catalog: CatalogName, showContact = true) {
  const fields = Object.entries(definitions[catalog].fields)
    .filter(([field]) => showContact || field !== 'contact')
    .map(([field, column]) => Prisma.raw(`"${column}" AS "${field}"`));
  return Prisma.join([Prisma.sql`id`, Prisma.sql`name`, Prisma.sql`active`, ...fields]);
}

function table(catalog: CatalogName) {
  return Prisma.raw(`"${definitions[catalog].table}"`);
}

export function listCatalog(db: QueryClient, catalog: CatalogName, companyId: string, options: {
  includeInactive: boolean;
  showContact: boolean;
  cursor?: string;
  take?: number;
}) {
  const { includeInactive, showContact, cursor, take } = options;
  return db.$queryRaw<CatalogRecord[]>(Prisma.sql`
    SELECT ${columns(catalog, showContact)} FROM ${table(catalog)}
    WHERE company_id = ${companyId}::uuid
      ${includeInactive ? Prisma.empty : Prisma.sql`AND active`}
      ${cursor ? Prisma.sql`AND id > ${cursor}::uuid` : Prisma.empty}
    ORDER BY id
    ${take ? Prisma.sql`LIMIT ${take}` : Prisma.empty}
  `);
}

export async function findCatalog(db: QueryClient, catalog: CatalogName, companyId: string, id: string) {
  const [row] = await db.$queryRaw<CatalogRecord[]>(Prisma.sql`
    SELECT ${columns(catalog)} FROM ${table(catalog)}
    WHERE company_id = ${companyId}::uuid AND id = ${id}::uuid
  `);
  return row;
}

const casts: Readonly<Record<string, string>> = {
  parentId: 'uuid',
  unitId: 'uuid',
  defaultPrice: 'numeric(14,4)',
  type: '"FinancialType"',
  kind: '"FinancialKind"',
};

function entries(catalog: CatalogName, input: CatalogCreate | CatalogPatch) {
  const fields: Record<string, string> = { name: 'name', active: 'active', ...definitions[catalog].fields };
  return Object.entries(input).flatMap(([field, value]) => {
    const column = fields[field];
    if (!Object.hasOwn(fields, field) || column === undefined || value === undefined) return [];
    const expression = casts[field] ? Prisma.sql`${value}::${Prisma.raw(casts[field])}` : Prisma.sql`${value}`;
    return [{ column: Prisma.raw(`"${column}"`), expression }];
  });
}

export async function insertCatalog(db: QueryClient, catalog: CatalogName, companyId: string, id: string, input: CatalogCreate) {
  const pairs = entries(catalog, input);
  const [row] = await db.$queryRaw<CatalogRecord[]>(Prisma.sql`
    INSERT INTO ${table(catalog)} (company_id, id, ${Prisma.join(pairs.map(({ column }) => column))})
    VALUES (${companyId}::uuid, ${id}::uuid, ${Prisma.join(pairs.map(({ expression }) => expression))})
    RETURNING ${columns(catalog)}
  `);
  return row;
}

export async function updateCatalog(db: QueryClient, catalog: CatalogName, companyId: string, id: string, input: CatalogPatch) {
  const assignments = entries(catalog, input).map(({ column, expression }) => Prisma.sql`${column} = ${expression}`);
  const [row] = await db.$queryRaw<CatalogRecord[]>(Prisma.sql`
    UPDATE ${table(catalog)}
    SET ${Prisma.join([...assignments, Prisma.sql`updated_at = NOW()`])}
    WHERE company_id = ${companyId}::uuid AND id = ${id}::uuid
    RETURNING ${columns(catalog)}
  `);
  return row;
}
