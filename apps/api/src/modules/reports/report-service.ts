import ExcelJS from 'exceljs';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import { hasTenantPermission } from '../auth/auth-repository.js';
import type { Actor } from '../auth/auth-service.js';
import { neutralizeSpreadsheetCell } from '../imports/import-service.js';
import { movementPermissions } from '../movements/movement-permissions.js';

export class ReportError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

const denied = () => new ReportError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');

export type ReportFilters = {
  from?: Date;
  to?: Date;
  vehicleId?: string;
  categoryId?: string;
  paymentMethodId?: string;
  periodId?: string;
  createdBy?: string;
};

const ZERO = new Prisma.Decimal(0);

function dateOnly(value: Date) {
  return value.toISOString().slice(0, 10);
}

function pdfEscape(text: string) {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7e]/g, '?')
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

export function buildSimplePdf(lines: string[]): Buffer {
  const pageLines = lines.slice(0, 52);
  const contentParts = ['BT', '/F1 10 Tf', '40 760 Td', '14 TL'];
  for (let i = 0; i < pageLines.length; i += 1) {
    const escaped = pdfEscape(pageLines[i]);
    contentParts.push(i === 0 ? `(${escaped}) Tj` : `T* (${escaped}) Tj`);
  }
  contentParts.push('ET');
  const stream = contentParts.join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n',
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
    `5 0 obj\n<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream\nendobj\n`,
  ];

  let pdf = '%PDF-1.4\n';
  const offsets: number[] = [0];
  for (const obj of objects) {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += obj;
  }
  const xrefStart = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

export function createReportService(db: PrismaClient) {
  async function resolveScope(actor: Actor, requireExport: boolean) {
    const readAll = await hasTenantPermission(db, actor, movementPermissions.readAll);
    if (readAll) return { readAll: true };
    if (requireExport) throw denied();
    const readOwn = await hasTenantPermission(db, actor, movementPermissions.readOwn);
    if (!readOwn) throw denied();
    return { readAll: false };
  }

  function buildWhere(actor: Actor, filters: ReportFilters, readAll: boolean): Prisma.FinancialMovementWhereInput {
    const where: Prisma.FinancialMovementWhereInput = {
      companyId: actor.companyId,
      status: 'ACTIVE',
      ...(filters.vehicleId ? { vehicleId: filters.vehicleId } : {}),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
      ...(filters.paymentMethodId ? { paymentMethodId: filters.paymentMethodId } : {}),
      ...(filters.periodId ? { periodId: filters.periodId } : {}),
      ...(filters.from || filters.to
        ? {
          operationDate: {
            ...(filters.from ? { gte: filters.from } : {}),
            ...(filters.to ? { lte: filters.to } : {}),
          },
        }
        : {}),
    };

    if (readAll) {
      if (filters.createdBy) where.createdBy = filters.createdBy;
    } else {
      where.createdBy = actor.userId;
      where.vehicle = {
        is: {
          assignments: {
            some: {
              userId: actor.userId,
              revokedAt: null,
              membership: { active: true },
            },
          },
        },
      };
    }

    return where;
  }

  async function computeReport(actor: Actor, filters: ReportFilters, requireExport = false) {
    const { readAll } = await resolveScope(actor, requireExport);
    const where = buildWhere(actor, filters, readAll);

    const [company, movements] = await Promise.all([
      db.company.findUnique({ where: { id: actor.companyId }, select: { name: true } }),
      db.financialMovement.findMany({
        where,
        orderBy: [{ operationDate: 'desc' }, { createdAt: 'desc' }],
        include: {
          vehicle: { select: { id: true, code: true, plate: true } },
          category: { select: { id: true, name: true, type: true, kind: true } },
          paymentMethod: { select: { id: true, name: true } },
          fuelRecord: { select: { quantity: true, odometerKm: true } },
          _count: { select: { items: true } },
        },
      }),
    ]);

    let totalIncome = ZERO;
    let totalExpense = ZERO;
    let generalExpense = ZERO;
    let vehicleExpense = ZERO;
    let serviceIncome = ZERO;
    let serviceCount = 0;
    let dailyIncome = ZERO;
    let dailyCount = 0;
    let fuelSpend = ZERO;
    let fuelDetailedCount = 0;
    let fuelWithoutDetailCount = 0;
    let fuelQuantityTotal = ZERO;
    let partsSpend = ZERO;
    let partsItemsCount = 0;
    let partsWithoutDetailCount = 0;
    let creditSpend = ZERO;
    let creditCount = 0;

    const categoryMap = new Map<string, { id: string; name: string; type: string; kind: string; total: Prisma.Decimal; count: number }>();
    const paymentMap = new Map<string, { id: string; name: string; incomeTotal: Prisma.Decimal; expenseTotal: Prisma.Decimal; count: number }>();
    const vehicleMap = new Map<string, { id: string; code: string; plate: string; incomeTotal: Prisma.Decimal; expenseTotal: Prisma.Decimal; count: number }>();

    for (const m of movements) {
      if (m.type === 'INCOME') {
        totalIncome = totalIncome.plus(m.amount);
        if (m.incomeMode === 'SERVICE') {
          serviceIncome = serviceIncome.plus(m.amount);
          serviceCount += 1;
        } else if (m.incomeMode === 'DAILY') {
          dailyIncome = dailyIncome.plus(m.amount);
          dailyCount += 1;
        }
      } else {
        totalExpense = totalExpense.plus(m.amount);
        if (m.vehicleId) {
          vehicleExpense = vehicleExpense.plus(m.amount);
        } else {
          generalExpense = generalExpense.plus(m.amount);
        }
        if (m.category.kind === 'FUEL') {
          fuelSpend = fuelSpend.plus(m.amount);
          if (m.importedWithoutDetail || !m.fuelRecord) {
            fuelWithoutDetailCount += 1;
          } else {
            fuelDetailedCount += 1;
            fuelQuantityTotal = fuelQuantityTotal.plus(m.fuelRecord.quantity);
          }
        } else if (m.category.kind === 'PART') {
          partsSpend = partsSpend.plus(m.amount);
          if (m.importedWithoutDetail || m._count.items === 0) {
            partsWithoutDetailCount += 1;
          } else {
            partsItemsCount += m._count.items;
          }
        }
        if (m.category.name.trim().toLowerCase() === 'crédito' || m.category.name.trim().toLowerCase() === 'credito') {
          creditSpend = creditSpend.plus(m.amount);
          creditCount += 1;
        }
      }

      const catEntry = categoryMap.get(m.category.id) ?? {
        id: m.category.id,
        name: m.category.name,
        type: m.category.type,
        kind: m.category.kind,
        total: ZERO,
        count: 0,
      };
      catEntry.total = catEntry.total.plus(m.amount);
      catEntry.count += 1;
      categoryMap.set(m.category.id, catEntry);

      const payEntry = paymentMap.get(m.paymentMethod.id) ?? {
        id: m.paymentMethod.id,
        name: m.paymentMethod.name,
        incomeTotal: ZERO,
        expenseTotal: ZERO,
        count: 0,
      };
      if (m.type === 'INCOME') payEntry.incomeTotal = payEntry.incomeTotal.plus(m.amount);
      else payEntry.expenseTotal = payEntry.expenseTotal.plus(m.amount);
      payEntry.count += 1;
      paymentMap.set(m.paymentMethod.id, payEntry);

      if (m.vehicle) {
        const vehEntry = vehicleMap.get(m.vehicle.id) ?? {
          id: m.vehicle.id,
          code: m.vehicle.code,
          plate: m.vehicle.plate,
          incomeTotal: ZERO,
          expenseTotal: ZERO,
          count: 0,
        };
        if (m.type === 'INCOME') vehEntry.incomeTotal = vehEntry.incomeTotal.plus(m.amount);
        else vehEntry.expenseTotal = vehEntry.expenseTotal.plus(m.amount);
        vehEntry.count += 1;
        vehicleMap.set(m.vehicle.id, vehEntry);
      }
    }

    const netCashFlow = totalIncome.minus(totalExpense);
    const cashMarginPercent = totalIncome.gt(0)
      ? netCashFlow.div(totalIncome).mul(100).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toFixed(2)
      : null;

    const summary = {
      companyName: company?.name ?? 'Empresa',
      scope: readAll ? 'COMPANY' : 'OWN',
      kpis: {
        totalIncome: totalIncome.toFixed(2),
        totalExpense: totalExpense.toFixed(2),
        netCashFlow: netCashFlow.toFixed(2),
        cashMarginPercent,
        generalExpense: generalExpense.toFixed(2),
        vehicleExpense: vehicleExpense.toFixed(2),
        movementsCount: movements.length,
      },
      byIncomeMode: {
        service: { total: serviceIncome.toFixed(2), count: serviceCount },
        daily: { total: dailyIncome.toFixed(2), count: dailyCount },
      },
      fuel: {
        totalSpend: fuelSpend.toFixed(2),
        detailedCount: fuelDetailedCount,
        withoutDetailCount: fuelWithoutDetailCount,
        totalQuantity: fuelQuantityTotal.toFixed(4),
      },
      parts: {
        totalSpend: partsSpend.toFixed(2),
        itemsCount: partsItemsCount,
        withoutDetailCount: partsWithoutDetailCount,
      },
      credit: {
        totalSpend: creditSpend.toFixed(2),
        count: creditCount,
      },
      byCategory: [...categoryMap.values()]
        .sort((a, b) => b.total.comparedTo(a.total))
        .map((c) => ({ ...c, total: c.total.toFixed(2) })),
      byPaymentMethod: [...paymentMap.values()]
        .sort((a, b) => b.count - a.count)
        .map((p) => ({
          ...p,
          incomeTotal: p.incomeTotal.toFixed(2),
          expenseTotal: p.expenseTotal.toFixed(2),
        })),
      byVehicle: [...vehicleMap.values()]
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((v) => ({
          ...v,
          incomeTotal: v.incomeTotal.toFixed(2),
          expenseTotal: v.expenseTotal.toFixed(2),
          netTotal: v.incomeTotal.minus(v.expenseTotal).toFixed(2),
        })),
    };

    return { summary, movements };
  }

  return {
    async dashboard(actor: Actor, filters: ReportFilters) {
      const { summary } = await computeReport(actor, filters, false);
      return summary;
    },

    async exportReport(actor: Actor, filters: ReportFilters, format: 'xlsx' | 'pdf') {
      const { summary, movements } = await computeReport(actor, filters, true);
      if (format === 'xlsx') {
        const workbook = new ExcelJS.Workbook();
        const kpiSheet = workbook.addWorksheet('Resumen');
        kpiSheet.addRow(['Indicador', 'Valor (BOB / %)']);
        kpiSheet.addRow(['Empresa', neutralizeSpreadsheetCell(summary.companyName)]);
        kpiSheet.addRow(['Ingresos totales', summary.kpis.totalIncome]);
        kpiSheet.addRow(['Egresos totales', summary.kpis.totalExpense]);
        kpiSheet.addRow(['Flujo neto', summary.kpis.netCashFlow]);
        kpiSheet.addRow(['Margen de caja (%)', summary.kpis.cashMarginPercent ?? 'N/A']);
        kpiSheet.addRow(['Gastos vehiculares', summary.kpis.vehicleExpense]);
        kpiSheet.addRow(['Gastos generales (no distribuidos)', summary.kpis.generalExpense]);
        kpiSheet.addRow(['Movimientos activos', String(summary.kpis.movementsCount)]);

        const movSheet = workbook.addWorksheet('Movimientos');
        movSheet.addRow(['Fecha', 'Tipo', 'Modalidad', 'Vehículo', 'Categoría', 'Método de pago', 'Importe BOB', 'Sin detalle', 'Referencia', 'Descripción']);
        for (const m of movements) {
          movSheet.addRow([
            dateOnly(m.operationDate),
            m.type,
            m.incomeMode ?? '',
            m.vehicle ? neutralizeSpreadsheetCell(`${m.vehicle.code} · ${m.vehicle.plate}`) : 'General',
            neutralizeSpreadsheetCell(m.category.name),
            neutralizeSpreadsheetCell(m.paymentMethod.name),
            m.amount.toFixed(2),
            m.importedWithoutDetail ? 'SI' : 'NO',
            neutralizeSpreadsheetCell(m.reference ?? ''),
            neutralizeSpreadsheetCell(m.description ?? ''),
          ]);
        }

        const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
        return {
          bytes: buffer,
          mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          filename: 'reporte-financiero.xlsx',
        };
      }

      const lines = [
        `REPORTE FINANCIERO - ${summary.companyName}`,
        `Filtros: desde=${filters.from ? dateOnly(filters.from) : 'inicio'} hasta=${filters.to ? dateOnly(filters.to) : 'hoy'}`,
        `Ingresos: ${summary.kpis.totalIncome} BOB | Egresos: ${summary.kpis.totalExpense} BOB | Flujo neto: ${summary.kpis.netCashFlow} BOB`,
        `Margen de caja: ${summary.kpis.cashMarginPercent ?? 'N/A'}% | Gastos generales: ${summary.kpis.generalExpense} BOB | Movimientos: ${summary.kpis.movementsCount}`,
        '--------------------------------------------------------------------------------',
        'FECHA       | TIPO    | VEHICULO       | CATEGORIA           | IMPORTE BOB',
        ...movements.slice(0, 42).map((m) => (
          `${dateOnly(m.operationDate)}  | ${m.type.padEnd(7)} | ${(m.vehicle?.plate ?? 'General').padEnd(14).slice(0, 14)} | ${m.category.name.padEnd(19).slice(0, 19)} | ${m.amount.toFixed(2)}`
        )),
      ];
      return {
        bytes: buildSimplePdf(lines),
        mime: 'application/pdf',
        filename: 'reporte-financiero.pdf',
      };
    },
  };
}

export type ReportService = ReturnType<typeof createReportService>;
