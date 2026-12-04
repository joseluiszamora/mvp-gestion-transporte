import type { Prisma } from '../src/generated/prisma/client.js';
import { vehiclePermissions } from '../src/modules/vehicles/vehicle-input.js';

const defaults = [
  { code: 'SUPERVISOR', name: 'Supervisor', grants: [vehiclePermissions.manage, vehiclePermissions.readAll] },
  { code: 'CONDUCTOR', name: 'Conductor', grants: [vehiclePermissions.readAssigned] },
  { code: 'CONSULTA', name: 'Consulta', grants: [vehiclePermissions.readAll] },
];

export async function seedVehicleRoles(tx: Prisma.TransactionClient, companyId: string) {
  const roles = await tx.role.createManyAndReturn({
    data: defaults.map(({ code, name }) => ({ companyId, code, name })),
    skipDuplicates: true,
    select: { id: true, code: true },
  });
  const permissions = await tx.permission.findMany({
    where: { code: { in: Object.values(vehiclePermissions) } },
    select: { id: true, code: true },
  });
  const grants = roles.flatMap((role) => {
    const codes: readonly string[] = defaults.find(({ code }) => code === role.code)?.grants ?? [];
    return permissions.filter(({ code }) => codes.includes(code)).map(({ id }) => ({ roleId: role.id, permissionId: id }));
  });
  if (grants.length) await tx.rolePermission.createMany({ data: grants, skipDuplicates: true });
}
