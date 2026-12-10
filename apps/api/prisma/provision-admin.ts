import { vehiclePermissions } from '../src/modules/vehicles/vehicle-input.js';
import { z } from 'zod';
import { createDatabase } from '../src/infrastructure/database.js';
import { isLocalDatabase } from '../src/infrastructure/local-database.js';
import { auditAuth } from '../src/modules/auth/auth-repository.js';
import { manageCatalogsPermission } from '../src/modules/catalogs/catalog-definition.js';
import { resetPasswordPermission } from '../src/modules/auth/auth-service.js';
import { movementPermissions } from '../src/modules/movements/movement-permissions.js';
import { importPermissions } from '../src/modules/imports/import-service.js';
import { hashPassword } from '../src/modules/auth/credentials.js';
import { randomUUID } from 'node:crypto';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl || process.env.NODE_ENV !== 'development' || !isLocalDatabase(databaseUrl, 'transporte_dev')) {
  throw new Error('El aprovisionamiento local requiere NODE_ENV=development y la base local transporte_dev.');
}

const input = z.object({
  companyId: z.uuid(),
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  name: z.string().trim().min(1).max(150),
  password: z.string().min(12).max(128),
}).safeParse({
  companyId: process.env.BOOTSTRAP_COMPANY_ID,
  email: process.env.BOOTSTRAP_ADMIN_EMAIL,
  name: process.env.BOOTSTRAP_ADMIN_NAME,
  password: process.env.BOOTSTRAP_ADMIN_PASSWORD,
});
if (!input.success) throw new Error('Verifica las variables BOOTSTRAP_COMPANY_ID y BOOTSTRAP_ADMIN_*.');
const { companyId, email, name, password } = input.data;

const db = createDatabase(databaseUrl);
try {
  const passwordHash = await hashPassword(password);
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${companyId}::uuid FOR UPDATE`;
    const company = await tx.company.findUniqueOrThrow({ where: { id: companyId, active: true } });
    if (await tx.companyUser.count({ where: { companyId: company.id } })) {
      throw new Error('La empresa ya tiene miembros.');
    }

    const user = await tx.user.create({ data: { emailNormalized: email, name, passwordHash } });
    const membership = await tx.companyUser.create({ data: { companyId: company.id, userId: user.id } });
    const permission = await tx.permission.upsert({
      where: { code: 'roles.read' },
      create: { code: 'roles.read', description: 'Consultar roles de la empresa' },
      update: {},
    });
    const role = await tx.role.upsert({
      where: { companyId_code: { companyId, code: 'ADMIN' } },
      create: { companyId, code: 'ADMIN', name: 'Administrador' },
      update: {},
    });
    const resetPermission = await tx.permission.upsert({
      where: { code: resetPasswordPermission },
      create: { code: resetPasswordPermission, description: 'Cambiar contraseñas de usuarios de la empresa' },
      update: {},
    });
    const catalogPermission = await tx.permission.upsert({
      where: { code: manageCatalogsPermission },
      create: { code: manageCatalogsPermission, description: 'Administrar catálogos y configuración de la empresa' },
      update: {},
    });
    const vehicleGrants = await tx.permission.findMany({
      where: { code: { in: [vehiclePermissions.manage, vehiclePermissions.readAll, movementPermissions.readAll, movementPermissions.create, movementPermissions.manage, importPermissions.manage] } },
      select: { id: true },
    });
    await tx.rolePermission.createMany({
      data: [permission, resetPermission, catalogPermission, ...vehicleGrants].map(({ id }) => ({ roleId: role.id, permissionId: id })),
      skipDuplicates: true,
    });
    await tx.userRole.create({ data: { companyId, userId: user.id, roleId: role.id } });
    await auditAuth(tx, membership, 'AUTH_ADMIN_PROVISIONED', 'user', user.id, randomUUID());
  });
  console.info('Administrador local registrado.');
} catch {
  console.error('No se pudo registrar el administrador. Verifica la empresa activa y el correo disponible.');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
