import { createHash } from 'node:crypto';
import type { Prisma } from '../src/generated/prisma/client.js';

function seedId(companyId: string, namespace: string, key: string) {
  const bytes = createHash('sha256').update(`${companyId}/${namespace}/${key}`).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x80;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString('hex');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
}

const incomeNames = ['Transporte', 'Distribución', 'Fletes', 'Otros'];
const expenseNames = [
  'Combustible', 'Repuestos', 'Lubricantes', 'Mantenimiento', 'Neumáticos', 'Personal',
  'Crédito', 'Seguros', 'Impuestos', 'Viaje', 'Administración', 'Servicios', 'Otros',
];
const paymentNames = ['Efectivo', 'QR', 'Transferencia', 'Tarjeta', 'Otros'];
const units = [
  { code: 'L', name: 'Litro' },
  { code: 'M3', name: 'Metro cúbico' },
  { code: 'UN', name: 'Unidad' },
  { code: 'KG', name: 'Kilogramo' },
];
const fuels = [
  { name: 'Gasolina', unitCode: 'L' },
  { name: 'GNV', unitCode: 'M3' },
  { name: 'Diésel', unitCode: 'L' },
];
export const defaultVehicleTypeNames = [
  'Camión',
  'Tractocamión',
  'Camioneta',
  'Furgón',
  'Volqueta',
  'Bus',
  'Minibús',
  'Automóvil',
  'Motocicleta',
  'Remolque',
];

export const defaultMaintenanceCategoryNames = [
  'Motor',
  'Sistema de lubricación',
  'Sistema de refrigeración',
  'Sistema eléctrico',
  'Sistema de frenos',
  'Suspensión',
  'Dirección',
  'Transmisión',
  'Neumáticos',
  'Carrocería',
  'Sistema de combustible',
  'Sistema GNV',
  'Furgón',
  'Accesorios',
  'Otros',
];

export const defaultMaintenanceTypes = [
  { name: 'Preventivo', description: 'Intervención programada para prevenir fallas (ej. Cambio de aceite)' },
  { name: 'Correctivo programado', description: 'Falla detectada cuya reparación puede programarse (ej. Reparación de aire acondicionado)' },
  { name: 'Correctivo de emergencia', description: 'Avería que requiere atención inmediata (ej. Rotura de una manguera durante un viaje)' },
  { name: 'Predictivo', description: 'Intervención determinada por indicadores de desgaste o diagnóstico (ej. Sustitución por desgaste medido)' },
  { name: 'Inspección', description: 'Evaluación del estado del vehículo (ej. Revisión general)' },
  { name: 'Mejora o modificación', description: 'Incorporación o modificación de componentes (ej. Instalación de GNV)' },
];

export async function seedCatalogs(tx: Prisma.TransactionClient, companyId: string) {
  await tx.financialCategory.createMany({
    skipDuplicates: true,
    data: [
      ...incomeNames.map((name) => ({
        id: seedId(companyId, 'INCOME', name),
        companyId,
        name,
        type: 'INCOME' as const,
        kind: 'GENERAL' as const,
      })),
      ...expenseNames.map((name) => ({
        id: seedId(companyId, 'EXPENSE', name),
        companyId,
        name,
        type: 'EXPENSE' as const,
        kind: name === 'Combustible' ? 'FUEL' as const : name === 'Repuestos' ? 'PART' as const : 'GENERAL' as const,
      })),
    ],
  });
  await tx.paymentMethod.createMany({
    skipDuplicates: true,
    data: paymentNames.map((name) => ({ id: seedId(companyId, 'payment', name), companyId, name })),
  });
  await tx.unitOfMeasure.createMany({
    skipDuplicates: true,
    data: units.map((unit) => ({ id: seedId(companyId, 'unit', unit.code), companyId, ...unit })),
  });
  await tx.fuelType.createMany({
    skipDuplicates: true,
    data: fuels.map((fuel) => ({
      id: seedId(companyId, 'fuel', fuel.name),
      companyId,
      name: fuel.name,
      unitId: seedId(companyId, 'unit', fuel.unitCode),
    })),
  });
  await tx.vehicleType.createMany({
    skipDuplicates: true,
    data: defaultVehicleTypeNames.map((name) => ({
      id: seedId(companyId, 'vehicle-type', name),
      companyId,
      name,
    })),
  });
  await tx.maintenanceCategory.createMany({
    skipDuplicates: true,
    data: defaultMaintenanceCategoryNames.map((name) => ({
      id: seedId(companyId, 'maintenance-category', name),
      companyId,
      name,
    })),
  });
  await tx.maintenanceTypeCatalog.createMany({
    skipDuplicates: true,
    data: defaultMaintenanceTypes.map((item) => ({
      id: seedId(companyId, 'maintenance-type', item.name),
      companyId,
      name: item.name,
      description: item.description,
    })),
  });
}
