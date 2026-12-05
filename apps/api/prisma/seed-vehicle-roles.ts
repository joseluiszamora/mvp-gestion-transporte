import type { Prisma } from '../src/generated/prisma/client.js';
import { movementPermissions } from '../src/modules/movements/movement-permissions.js';
import { vehiclePermissions } from '../src/modules/vehicles/vehicle-input.js';

const defaults = [
  { code: 'SUPERVISOR', name: 'Supervisor', grants: [
    vehiclePermissions.manage, vehiclePermissions.readAll,
    movementPermissions.readAll, movementPermissions.create, movementPermissions.manage,
  ] },
  { code: 'CONDUCTOR', name: 'Conductor', grants: [
    vehiclePermissions.readAssigned, movementPermissions.readOwn, movementPermissions.create,
  ] },
  { code: 'CONSULTA', name: 'Consulta', grants: [vehiclePermissions.readAll, movementPermissions.readAll] },
];

export async function seedVehicleRoles(tx: Prisma.TransactionClient, companyId: string) {
  await tx.role.createMany({
    data: defaults.map(({ code, name }) => ({ companyId, code, name })),
    skipDuplicates: true,
  });
  const roles = await tx.role.findMany({
    where: { companyId, code: { in: defaults.map(({ code }) => code) } },
    select: { id: true, code: true },
  });
  const permissions = await tx.permission.findMany({
    where: { code: { in: [...Object.values(vehiclePermissions), ...Object.values(movementPermissions)] } },
    select: { id: true, code: true },
  });
  const grants = roles.flatMap((role) => {
    const codes: readonly string[] = defaults.find(({ code }) => code === role.code)?.grants ?? [];
    return permissions.filter(({ code }) => codes.includes(code)).map(({ id }) => ({ roleId: role.id, permissionId: id }));
  });
  if (grants.length) await tx.rolePermission.createMany({ data: grants, skipDuplicates: true });
}
