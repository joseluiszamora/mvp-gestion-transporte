import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { hasTenantPermission } from '../auth/auth-repository.js';
import type { Actor } from '../auth/auth-service.js';
import { catalogNames, manageCatalogsPermission } from './catalog-definition.js';
import type { CatalogCreate, CatalogName, CatalogPatch, CompanyUpdate } from './catalog-definition.js';
import { findCatalog, insertCatalog, listCatalog, updateCatalog } from './catalog-repository.js';
import type { CatalogRecord } from './catalog-repository.js';
import { ensureFinancialPeriod } from './financial-period-helper.js';

export class CatalogError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
  }
}

const adapterDuplicate = z.object({
  driverAdapterError: z.object({ cause: z.object({ originalCode: z.literal('23505') }) }),
});

const missing = () => new CatalogError(404, 'CATALOG_NOT_FOUND', 'Registro de catálogo no encontrado.');
const dependency = (message: string) => new CatalogError(422, 'CATALOG_DEPENDENCY', message);

async function validateCategory(tx: Prisma.TransactionClient, companyId: string, value: CatalogRecord) {
  const { id, parentId, active, type, kind } = value;
  if (type === 'INCOME' && kind !== 'GENERAL') {
    throw dependency('Una categoría de ingreso debe ser general.');
  }
  if (parentId) {
    const parent = await findCatalog(tx, 'financial-categories', companyId, parentId);
    if (!parent || parent.type !== type || (active && !parent.active)) {
      throw dependency('Selecciona una categoría superior válida del mismo tipo.');
    }
    const [result] = await tx.$queryRaw<{ cycle: boolean }[]>`
      WITH RECURSIVE parents(id, parent_id) AS (
        SELECT id, parent_id FROM financial_categories
          WHERE company_id = ${companyId}::uuid AND id = ${parentId}::uuid
        UNION
        SELECT ancestor.id, ancestor.parent_id
        FROM financial_categories ancestor
        JOIN parents ON ancestor.id = parents.parent_id
        WHERE ancestor.company_id = ${companyId}::uuid
      )
      SELECT EXISTS(SELECT 1 FROM parents WHERE id = ${id}::uuid) AS cycle
    `;
    if (result.cycle) throw dependency('La categoría superior crearía un ciclo.');
  }
  if (!active && await tx.financialCategory.count({ where: { companyId, parentId: id, active: true } })) {
    throw dependency('Desactiva primero las subcategorías activas.');
  }
}

async function validateCatalog(tx: Prisma.TransactionClient, catalog: CatalogName, companyId: string, value: CatalogRecord) {
  if (catalog === 'financial-categories') await validateCategory(tx, companyId, value);
  if (catalog === 'fuel-types') {
    const unit = value.unitId && await findCatalog(tx, 'units', companyId, value.unitId);
    if (!unit || (value.active && !unit.active)) throw dependency('Selecciona una unidad válida y activa.');
  }
  if (catalog === 'units' && !value.active &&
      await tx.fuelType.count({ where: { companyId, unitId: value.id, active: true } })) {
    throw dependency('Desactiva primero los combustibles que usan esta unidad.');
  }
}

async function withCompanyWrite<T>(db: PrismaClient, actor: Actor, write: (tx: Prisma.TransactionClient) => Promise<T>) {
  try {
    return await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM companies WHERE id = ${actor.companyId}::uuid FOR UPDATE`;
      if (!await hasTenantPermission(tx, actor, manageCatalogsPermission)) {
        throw new CatalogError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');
      }
      return write(tx);
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === 'P2002' || (error.code === 'P2010' && adapterDuplicate.safeParse(error.meta).success))) {
      throw new CatalogError(409, 'CATALOG_DUPLICATE', 'Ya existe un registro con ese nombre o código.');
    }
    throw error;
  }
}

function companySettings(db: Pick<Prisma.TransactionClient, 'company'>, companyId: string) {
  return db.company.findUniqueOrThrow({
    where: { id: companyId, active: true },
    select: { name: true, legalName: true, nit: true, timezone: true, settings: { select: { contact: true } } },
  });
}

export function createCatalogService(db: PrismaClient) {
  return {
    async list(actor: Actor, catalog: CatalogName, options: Parameters<typeof listCatalog>[3]) {
      if (catalog === 'financial-periods') {
        await ensureFinancialPeriod(db, actor.companyId);
      }
      return listCatalog(db, catalog, actor.companyId, options);
    },

    async get(actor: Actor, catalog: CatalogName, id: string, showContact: boolean) {
      const row = await findCatalog(db, catalog, actor.companyId, id);
      if (!row) throw missing();
      if (showContact) return row;
      const result = { ...row };
      delete result.contact;
      return result;
    },

    async snapshot(actor: Actor) {
      await ensureFinancialPeriod(db, actor.companyId);
      return db.$transaction(async (tx) => {
        const catalogs: Partial<Record<CatalogName, CatalogRecord[]>> = {};
        for (const catalog of catalogNames) {
          catalogs[catalog] = await listCatalog(tx, catalog, actor.companyId, { includeInactive: false, showContact: false });
        }
        return { catalogs };
      }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
    },

    create(actor: Actor, catalog: CatalogName, input: CatalogCreate, requestId: string) {
      return withCompanyWrite(db, actor, async (tx) => {
        const id = randomUUID();
        await validateCatalog(tx, catalog, actor.companyId, { id, ...input });
        const row = await insertCatalog(tx, catalog, actor.companyId, id, input);
        await tx.auditLog.create({ data: {
          companyId: actor.companyId, actorId: actor.userId, action: 'CATALOG_CREATED',
          entityType: catalog, entityId: row.id, requestId,
        } });
        return row;
      });
    },

    update(actor: Actor, catalog: CatalogName, id: string, patch: CatalogPatch, requestId: string) {
      return withCompanyWrite(db, actor, async (tx) => {
        const previous = await findCatalog(tx, catalog, actor.companyId, id);
        if (!previous) throw missing();
        const next = { ...previous, ...patch };
        if (catalog === 'financial-categories' && (next.type !== previous.type || next.kind !== previous.kind)) {
          if (await tx.financialMovement.count({ where: { companyId: actor.companyId, categoryId: id } })) {
            throw dependency('No se puede cambiar el tipo o clase de una categoría que ya tiene movimientos registrados.');
          }
          if (next.type !== previous.type && await tx.financialCategory.count({ where: { companyId: actor.companyId, parentId: id } })) {
            throw dependency('No se puede cambiar el tipo de una categoría que tiene subcategorías.');
          }
        }
        await validateCatalog(tx, catalog, actor.companyId, next);
        const updated = await updateCatalog(tx, catalog, actor.companyId, id, patch);
        await tx.auditLog.create({ data: {
          companyId: actor.companyId, actorId: actor.userId,
          action: previous.active === updated.active ? 'CATALOG_UPDATED'
            : updated.active ? 'CATALOG_REACTIVATED' : 'CATALOG_DEACTIVATED',
          entityType: catalog, entityId: id, requestId,
        } });
        return updated;
      });
    },

    getSettings: (actor: Actor) => companySettings(db, actor.companyId),

    updateSettings(actor: Actor, patch: CompanyUpdate, requestId: string) {
      return withCompanyWrite(db, actor, async (tx) => {
        const { contact, ...identity } = patch;
        if (Object.keys(identity).length) {
          await tx.company.update({ where: { id: actor.companyId }, data: identity });
        }
        if (contact !== undefined) {
          await tx.companySettings.upsert({
            where: { companyId: actor.companyId },
            create: { companyId: actor.companyId, contact },
            update: { contact },
          });
        }
        await tx.auditLog.create({ data: {
          companyId: actor.companyId, actorId: actor.userId, action: 'COMPANY_SETTINGS_UPDATED',
          entityType: 'company-settings', entityId: actor.companyId, requestId,
        } });
        return companySettings(tx, actor.companyId);
      });
    },
  };
}

export type CatalogService = ReturnType<typeof createCatalogService>;
