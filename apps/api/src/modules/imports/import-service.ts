import { createHash, randomUUID } from 'node:crypto';
import { ensureFinancialPeriod } from '../catalogs/financial-period-helper.js';
import ExcelJS from 'exceljs';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { hasTenantPermission } from '../auth/auth-repository.js';
import type { Actor } from '../auth/auth-service.js';

export const importPermissions = {
  manage: 'imports.manage',
} as const;

export const maxImportFileSize = 4 * 1024 * 1024;
export const maxImportRows = 5000;

export const templateColumns = [
  'external_id',
  'tipo',
  'modalidad',
  'fecha',
  'placa',
  'categoria',
  'metodo_pago',
  'importe_bob',
  'referencia',
  'descripcion',
] as const;

export class ImportError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }
}

const denied = () => new ImportError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');
const notFound = () => new ImportError(404, 'IMPORT_BATCH_NOT_FOUND', 'Lote de importación no encontrado.');

type NormalizedImportPayload = {
  type: 'INCOME' | 'EXPENSE';
  incomeMode: 'SERVICE' | 'DAILY' | null;
  operationDate: string;
  vehicleId: string | null;
  vehicleLabel: string | null;
  categoryId: string;
  categoryName: string;
  categoryKind: 'GENERAL' | 'FUEL' | 'PART';
  paymentMethodId: string;
  paymentMethodName: string;
  amount: string;
  reference: string | null;
  description: string | null;
  externalId: string | null;
  importedWithoutDetail: boolean;
};

export function neutralizeSpreadsheetCell(value: string) {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

function normalizeLookup(value: string) {
  return value.trim().normalize('NFC').toLowerCase().replace(/\s+/g, ' ');
}

function normalizePlate(value: string) {
  return value.trim().toUpperCase().replace(/[\s-]+/g, '');
}

function cellToScalar(value: ExcelJS.CellValue): unknown {
  if (value === null || value === undefined) return null;
  if (typeof value === 'object') {
    if (value instanceof Date) return value;
    if ('formula' in value) {
      throw new Error('FORMULA_NOT_ALLOWED');
    }
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('');
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text;
    }
  }
  return value;
}

function parseExcelDate(raw: unknown): string | null {
  if (raw instanceof Date && Number.isFinite(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw === 'number' && Number.isFinite(raw) && raw > 0 && raw < 2_958_466) {
    // Excel serial date (1900 epoch with Lotus 1-2-3 leap-year offset: 1899-12-30 UTC).
    const ms = Math.round((raw - 25569) * 86_400_000);
    const parsed = new Date(ms);
    if (Number.isFinite(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
    return null;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      const parsed = new Date(`${trimmed}T00:00:00.000Z`);
      if (Number.isFinite(parsed.getTime()) && parsed.toISOString().startsWith(trimmed)) {
        return trimmed;
      }
    }
  }
  return null;
}

function parseMoneyString(raw: unknown): string | null {
  let candidate: string;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    candidate = raw.toFixed(2);
  } else if (typeof raw === 'string') {
    candidate = raw.trim().replace(',', '.');
  } else {
    return null;
  }
  if (!/^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$/.test(candidate)) return null;
  const decimal = new Prisma.Decimal(candidate);
  if (!decimal.gt(0)) return null;
  return decimal.toFixed(2);
}

function parseType(raw: unknown): 'INCOME' | 'EXPENSE' | null {
  if (typeof raw !== 'string') return null;
  const norm = normalizeLookup(raw);
  if (norm === 'income' || norm === 'ingreso') return 'INCOME';
  if (norm === 'expense' || norm === 'egreso') return 'EXPENSE';
  return null;
}

function parseIncomeMode(raw: unknown): 'SERVICE' | 'DAILY' | null {
  if (raw === null || raw === undefined || (typeof raw === 'string' && !raw.trim())) return null;
  if (typeof raw !== 'string') return null;
  const norm = normalizeLookup(raw);
  if (norm === 'service' || norm === 'servicio' || norm === 'por servicio') return 'SERVICE';
  if (norm === 'daily' || norm === 'jornada') return 'DAILY';
  return null;
}

function asText(raw: unknown, maxLength: number): { value: string | null; tooLong: boolean } {
  if (raw === null || raw === undefined) return { value: null, tooLong: false };
  const text = String(raw).trim();
  if (!text) return { value: null, tooLong: false };
  if (text.length > maxLength) return { value: null, tooLong: true };
  return { value: text, tooLong: false };
}

function isZipSignature(bytes: Buffer) {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

function batchSummaryJson(batch: {
  id: string;
  filename: string;
  fileHash: string;
  status: string;
  rowCount: number;
  errorCount: number;
  warningCount: number;
  committedAt: Date | null;
  createdAt: Date;
}) {
  return {
    id: batch.id,
    filename: batch.filename,
    fileHash: batch.fileHash,
    status: batch.status,
    rowCount: batch.rowCount,
    errorCount: batch.errorCount,
    warningCount: batch.warningCount,
    committedAt: batch.committedAt?.toISOString() ?? null,
    createdAt: batch.createdAt.toISOString(),
  };
}

export async function generateImportTemplateBuffer() {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Movimientos');
  sheet.addRow([...templateColumns]);
  sheet.addRow([
    'HIST-2026-0001',
    'EXPENSE',
    '',
    '2026-12-01',
    '1234ABC',
    'Administración',
    'Efectivo',
    '150.00',
    'REC-001',
    neutralizeSpreadsheetCell('Ejemplo de egreso histórico'),
  ]);
  const output = await workbook.xlsx.writeBuffer();
  return Buffer.from(output);
}

export function createImportService(db: PrismaClient) {
  async function authorize(tx: Prisma.TransactionClient | PrismaClient, actor: Actor) {
    if (!await hasTenantPermission(tx, actor, importPermissions.manage)) throw denied();
  }

  return {
    async template(actor: Actor) {
      await authorize(db, actor);
      return generateImportTemplateBuffer();
    },

    async list(actor: Actor) {
      await authorize(db, actor);
      const rows = await db.importBatch.findMany({
        where: { companyId: actor.companyId },
        orderBy: { createdAt: 'desc' },
        take: 25,
      });
      return { data: rows.map(batchSummaryJson) };
    },

    async preview(actor: Actor, bytes: Buffer, filename: string) {
      await authorize(db, actor);
      if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
        throw new ImportError(400, 'EMPTY_IMPORT_FILE', 'Selecciona un archivo Excel (.xlsx).');
      }
      if (bytes.length > maxImportFileSize) {
        throw new ImportError(413, 'IMPORT_FILE_TOO_LARGE', 'El archivo supera los 4 MiB.');
      }
      if (!isZipSignature(bytes)) {
        throw new ImportError(415, 'INVALID_IMPORT_FILE', 'El archivo no es un libro .xlsx válido.');
      }

      const fileHash = createHash('sha256').update(bytes).digest('hex');
      const existingCommitted = await db.importBatch.findFirst({
        where: { companyId: actor.companyId, fileHash, status: 'COMMITTED' },
        include: { rows: { orderBy: { rowNumber: 'asc' } } },
      });
      if (existingCommitted) {
        return {
          batch: batchSummaryJson(existingCommitted),
          alreadyCommitted: true,
          rows: existingCommitted.rows.map((row) => ({
            rowNumber: row.rowNumber,
            externalId: row.externalId,
            normalized: row.normalizedPayload,
            errors: row.errors as string[],
            warnings: row.warnings as string[],
            movementId: row.movementId,
          })),
        };
      }

      const workbook = new ExcelJS.Workbook();
      try {
        await workbook.xlsx.load(bytes as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
      } catch {
        throw new ImportError(400, 'INVALID_IMPORT_FILE', 'No se pudo leer el archivo .xlsx.');
      }

      const sheet = workbook.worksheets[0];
      if (!sheet) {
        throw new ImportError(400, 'EMPTY_IMPORT_WORKBOOK', 'El archivo no contiene hojas de cálculo.');
      }

      const headerRow = sheet.getRow(1);
      const columnIndex = new Map<string, number>();
      headerRow.eachCell((cell, colNumber) => {
        const text = String(cell.value ?? '').trim().toLowerCase();
        if (text) columnIndex.set(text, colNumber);
      });
      const missingHeaders = templateColumns.filter((col) => !columnIndex.has(col));
      if (missingHeaders.length > 0) {
        throw new ImportError(
          400,
          'INVALID_IMPORT_HEADERS',
          `Faltan columnas obligatorias en la plantilla: ${missingHeaders.join(', ')}.`,
        );
      }

      const [categories, paymentMethods, vehicles, existingExternalIds, activeMovements] = await Promise.all([
        db.financialCategory.findMany({
          where: { companyId: actor.companyId },
          select: { id: true, name: true, type: true, kind: true, active: true },
        }),
        db.paymentMethod.findMany({
          where: { companyId: actor.companyId },
          select: { id: true, name: true, active: true },
        }),
        db.vehicle.findMany({
          where: { companyId: actor.companyId },
          select: { id: true, code: true, plate: true },
        }),
        db.financialMovement.findMany({
          where: { companyId: actor.companyId, externalId: { not: null } },
          select: { externalId: true },
        }),
        db.financialMovement.findMany({
          where: { companyId: actor.companyId, status: 'ACTIVE' },
          select: {
            id: true,
            type: true,
            incomeMode: true,
            vehicleId: true,
            categoryId: true,
            amount: true,
            operationDate: true,
          },
        }),
      ]);

      const categoryByKey = new Map(categories.map((c) => [`${c.type}:${normalizeLookup(c.name)}`, c]));
      const paymentByKey = new Map(paymentMethods.map((p) => [normalizeLookup(p.name), p]));
      const vehicleByPlate = new Map(vehicles.map((v) => [normalizePlate(v.plate), v]));
      const existingExternals = new Set(existingExternalIds.map((r) => r.externalId!).filter(Boolean));
      const seenExternals = new Set<string>();

      const activeDailySet = new Set<string>();
      const activeServiceSet = new Set<string>();
      const similaritySet = new Set<string>();
      for (const m of activeMovements) {
        const day = m.operationDate.toISOString().slice(0, 10);
        if (m.type === 'INCOME' && m.vehicleId && m.incomeMode === 'DAILY') {
          activeDailySet.add(`${m.vehicleId}:${day}`);
        }
        if (m.type === 'INCOME' && m.vehicleId && m.incomeMode === 'SERVICE') {
          activeServiceSet.add(`${m.vehicleId}:${day}`);
        }
        similaritySet.add(`${m.type}:${day}:${m.amount.toFixed(2)}:${m.categoryId}:${m.vehicleId ?? ''}`);
      }

      const batchDailySet = new Set<string>();
      const batchServiceSet = new Set<string>();

      const parsedRows: Array<{
        rowNumber: number;
        externalId: string | null;
        normalized: NormalizedImportPayload | null;
        errors: string[];
        warnings: string[];
      }> = [];

      const totalRows = sheet.rowCount;
      for (let rowNumber = 2; rowNumber <= totalRows; rowNumber += 1) {
        const row = sheet.getRow(rowNumber);
        const rawMap: Record<string, unknown> = {};
        let hasAnyValue = false;
        let hasFormula = false;

        for (const col of templateColumns) {
          const idx = columnIndex.get(col)!;
          try {
            const val = cellToScalar(row.getCell(idx).value);
            rawMap[col] = val;
            if (val !== null && val !== undefined && String(val).trim() !== '') {
              hasAnyValue = true;
            }
          } catch (error) {
            if (error instanceof Error && error.message === 'FORMULA_NOT_ALLOWED') {
              hasFormula = true;
              hasAnyValue = true;
            } else {
              throw error;
            }
          }
        }
        if (!hasAnyValue) continue;
        if (parsedRows.length >= maxImportRows) {
          throw new ImportError(413, 'IMPORT_TOO_MANY_ROWS', `El archivo supera el límite de ${maxImportRows} filas.`);
        }

        const errors: string[] = [];
        const warnings: string[] = [];
        if (hasFormula) {
          errors.push('No se admiten fórmulas en las celdas; pega solo valores.');
        }

        const ext = asText(rawMap.external_id, 120);
        if (ext.tooLong) errors.push('external_id supera los 120 caracteres.');
        if (ext.value) {
          if (existingExternals.has(ext.value)) {
            errors.push(`external_id "${ext.value}" ya existe en la empresa.`);
          } else if (seenExternals.has(ext.value)) {
            errors.push(`external_id "${ext.value}" está duplicado dentro del archivo.`);
          } else {
            seenExternals.add(ext.value);
          }
        }

        const type = parseType(rawMap.tipo);
        if (!type) errors.push('Tipo inválido; usa INCOME/INGRESO o EXPENSE/EGRESO.');

        const rawMode = rawMap.modalidad;
        const modeText = rawMode === null || rawMode === undefined ? '' : String(rawMode).trim();
        const incomeMode = parseIncomeMode(rawMode);
        if (type === 'INCOME' && !incomeMode) {
          errors.push('Un ingreso requiere modalidad SERVICE/SERVICIO o DAILY/JORNADA.');
        }
        if (type === 'EXPENSE' && modeText) {
          errors.push('Un egreso no admite modalidad de ingreso.');
        }

        const operationDate = parseExcelDate(rawMap.fecha);
        if (!operationDate) errors.push('Fecha inválida; usa YYYY-MM-DD o formato fecha Excel.');

        const amount = parseMoneyString(rawMap.importe_bob);
        if (!amount) errors.push('Importe inválido; debe ser mayor a cero con hasta 2 decimales.');

        const plateText = asText(rawMap.placa, 32).value;
        let vehicle: { id: string; code: string; plate: string } | undefined;
        if (plateText) {
          vehicle = vehicleByPlate.get(normalizePlate(plateText));
          if (!vehicle) errors.push(`Vehículo con placa "${plateText}" no encontrado en la empresa.`);
        } else if (type === 'INCOME') {
          errors.push('Un ingreso requiere indicar la placa del vehículo.');
        }

        const catText = asText(rawMap.categoria, 120).value;
        const category = type && catText ? categoryByKey.get(`${type}:${normalizeLookup(catText)}`) : undefined;
        if (!category) {
          errors.push(`Categoría "${catText ?? ''}" no existe para este tipo en la empresa.`);
        } else if (!category.active) {
          warnings.push(`Categoría "${category.name}" está inactiva (se permite en importación histórica de admin).`);
        }

        const payText = asText(rawMap.metodo_pago, 120).value;
        const paymentMethod = payText ? paymentByKey.get(normalizeLookup(payText)) : undefined;
        if (!paymentMethod) {
          errors.push(`Método de pago "${payText ?? ''}" no existe en la empresa.`);
        } else if (!paymentMethod.active) {
          warnings.push(`Método de pago "${paymentMethod.name}" está inactivo.`);
        }

        const ref = asText(rawMap.referencia, 120);
        if (ref.tooLong) errors.push('La referencia supera los 120 caracteres.');
        const desc = asText(rawMap.descripcion, 500);
        if (desc.tooLong) errors.push('La descripción supera los 500 caracteres.');

        let importedWithoutDetail = false;
        if (type === 'EXPENSE' && category && (category.kind === 'FUEL' || category.kind === 'PART')) {
          importedWithoutDetail = true;
          warnings.push('Gasto histórico importado sin detalle de combustible/repuestos (excluido de métricas de cantidad/km).');
        }

        if (type === 'INCOME' && vehicle && operationDate && incomeMode) {
          const dayKey = `${vehicle.id}:${operationDate}`;
          if (incomeMode === 'DAILY') {
            if (activeDailySet.has(dayKey) || batchDailySet.has(dayKey)) {
              errors.push('Ya existe un ingreso DAILY activo para ese vehículo y fecha.');
            } else if (activeServiceSet.has(dayKey) || batchServiceSet.has(dayKey)) {
              errors.push('No se puede combinar jornada DAILY con servicios SERVICE en la misma fecha y vehículo.');
            } else {
              batchDailySet.add(dayKey);
            }
          } else {
            if (activeDailySet.has(dayKey) || batchDailySet.has(dayKey)) {
              errors.push('No se puede combinar servicio SERVICE con jornada DAILY en la misma fecha y vehículo.');
            } else {
              batchServiceSet.add(dayKey);
            }
          }
        }

        if (!ext.value && type && operationDate && amount && category) {
          const simKey = `${type}:${operationDate}:${amount}:${category.id}:${vehicle?.id ?? ''}`;
          if (similaritySet.has(simKey)) {
            warnings.push('Posible duplicado: ya existe un movimiento activo con la misma fecha, importe, categoría y vehículo.');
          }
        }

        const normalized: NormalizedImportPayload | null = errors.length === 0 && type && operationDate && amount && category && paymentMethod
          ? {
            type,
            incomeMode: type === 'INCOME' ? incomeMode : null,
            operationDate,
            vehicleId: vehicle?.id ?? null,
            vehicleLabel: vehicle ? `${vehicle.code} · ${vehicle.plate}` : null,
            categoryId: category.id,
            categoryName: category.name,
            categoryKind: category.kind,
            paymentMethodId: paymentMethod.id,
            paymentMethodName: paymentMethod.name,
            amount,
            reference: ref.value,
            description: desc.value,
            externalId: ext.value,
            importedWithoutDetail,
          }
          : null;

        parsedRows.push({
          rowNumber,
          externalId: ext.value,
          normalized,
          errors,
          warnings,
        });
      }

      if (parsedRows.length === 0) {
        throw new ImportError(400, 'EMPTY_IMPORT_ROWS', 'El archivo no contiene filas de datos para importar.');
      }

      const errorCount = parsedRows.filter((row) => row.errors.length > 0).length;
      const warningCount = parsedRows.filter((row) => row.warnings.length > 0).length;

      const batch = await db.$transaction(async (tx) => {
        const createdBatch = await tx.importBatch.create({
          data: {
            companyId: actor.companyId,
            createdBy: actor.userId,
            filename: filename.slice(0, 200) || 'importacion.xlsx',
            fileHash,
            status: 'PREVIEW',
            rowCount: parsedRows.length,
            errorCount,
            warningCount,
          },
        });
        await tx.importRow.createMany({
          data: parsedRows.map((row) => ({
            companyId: actor.companyId,
            batchId: createdBatch.id,
            rowNumber: row.rowNumber,
            externalId: row.externalId,
            normalizedPayload: row.normalized === null ? Prisma.JsonNull : (row.normalized as unknown as Prisma.InputJsonValue),
            errors: row.errors as unknown as Prisma.InputJsonValue,
            warnings: row.warnings as unknown as Prisma.InputJsonValue,
          })),
        });
        return createdBatch;
      });

      return {
        batch: batchSummaryJson(batch),
        alreadyCommitted: false,
        rows: parsedRows.map((row) => ({
          rowNumber: row.rowNumber,
          externalId: row.externalId,
          normalized: row.normalized,
          errors: row.errors,
          warnings: row.warnings,
          movementId: null,
        })),
      };
    },

    async commit(actor: Actor, batchId: string, requestId: string) {
      return db.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM companies WHERE id = ${actor.companyId}::uuid FOR UPDATE`;
        await authorize(tx, actor);

        const batch = await tx.importBatch.findUnique({
          where: { companyId_id: { companyId: actor.companyId, id: batchId } },
          include: { rows: { orderBy: { rowNumber: 'asc' } } },
        });
        if (!batch) throw notFound();

        if (batch.status === 'COMMITTED') {
          return { batch: batchSummaryJson(batch), committedCount: batch.rowCount, alreadyCommitted: true };
        }

        const duplicateBatch = await tx.importBatch.findFirst({
          where: { companyId: actor.companyId, fileHash: batch.fileHash, status: 'COMMITTED' },
        });
        if (duplicateBatch) {
          return { batch: batchSummaryJson(duplicateBatch), committedCount: duplicateBatch.rowCount, alreadyCommitted: true };
        }

        if (batch.errorCount > 0) {
          throw new ImportError(422, 'IMPORT_HAS_ERRORS', 'Corrige los errores por fila antes de confirmar el lote.');
        }

        const now = new Date();
        let committedCount = 0;

        for (const row of batch.rows) {
          const payload = row.normalizedPayload as NormalizedImportPayload | null;
          if (!payload) {
            throw new ImportError(422, 'IMPORT_HAS_ERRORS', `La fila ${row.rowNumber} no tiene datos válidos.`);
          }
          if (payload.externalId) {
            const exists = await tx.financialMovement.findFirst({
              where: { companyId: actor.companyId, externalId: payload.externalId },
              select: { id: true },
            });
            if (exists) {
              throw new ImportError(409, 'IMPORT_EXTERNAL_ID_CONFLICT', `El external_id "${payload.externalId}" ya fue importado.`);
            }
          }

          const movementId = randomUUID();
          const opDate = new Date(`${payload.operationDate}T00:00:00.000Z`);
          const period = await ensureFinancialPeriod(tx, actor.companyId, opDate);
          const hash = createHash('sha256')
            .update(`import:${batch.id}:${row.rowNumber}:${JSON.stringify(payload)}`)
            .digest('hex');

          await tx.financialMovement.create({
            data: {
              id: movementId,
              companyId: actor.companyId,
              type: payload.type,
              incomeMode: payload.incomeMode,
              vehicleId: payload.vehicleId,
              categoryId: payload.categoryId,
              paymentMethodId: payload.paymentMethodId,
              periodId: period.id,
              amount: new Prisma.Decimal(payload.amount),
              description: payload.description,
              reference: payload.reference,
              operationDate: opDate,
              createdBy: actor.userId,
              creationHash: hash,
              externalId: payload.externalId,
              importedWithoutDetail: payload.importedWithoutDetail,
            },
          });

          await tx.importRow.update({
            where: { id: row.id },
            data: { movementId },
          });

          await tx.syncChange.create({
            data: {
              companyId: actor.companyId,
              entityType: 'financial-movements',
              entityId: movementId,
              operation: 'UPSERT',
            },
          });
          committedCount += 1;
        }

        const updatedBatch = await tx.importBatch.update({
          where: { companyId_id: { companyId: actor.companyId, id: batch.id } },
          data: { status: 'COMMITTED', committedAt: now },
        });

        await tx.auditLog.create({
          data: {
            companyId: actor.companyId,
            actorId: actor.userId,
            action: 'IMPORT_COMMITTED',
            entityType: 'import-batch',
            entityId: batch.id,
            requestId,
            afterData: {
              filename: batch.filename,
              fileHash: batch.fileHash,
              rowCount: committedCount,
              warningCount: batch.warningCount,
            },
          },
        });

        return { batch: batchSummaryJson(updatedBatch), committedCount, alreadyCommitted: false };
      }, { maxWait: 10_000, timeout: 60_000 });
    },
  };
}

export type ImportService = ReturnType<typeof createImportService>;
