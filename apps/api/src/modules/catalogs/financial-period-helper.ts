import type { Prisma } from '../../generated/prisma/client.js';

const MONTHS_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
] as const;

export function boliviaMonthCode(date?: Date): { code: string; name: string } {
  // America/La_Paz is fixed UTC-04:00 (no DST).
  const target = date ?? new Date(Date.now() - 4 * 60 * 60 * 1000);
  const year = target.getUTCFullYear();
  const monthIndex = target.getUTCMonth();
  const code = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const name = `${MONTHS_ES[monthIndex]} ${year}`;
  return { code, name };
}

export async function ensureFinancialPeriod(
  db: Pick<Prisma.TransactionClient, 'financialPeriod'>,
  companyId: string,
  date?: Date,
) {
  const { code, name } = boliviaMonthCode(date);
  return db.financialPeriod.upsert({
    where: { companyId_code: { companyId, code } },
    update: {},
    create: { companyId, code, name, active: true },
    select: { id: true, code: true, name: true, active: true },
  });
}
