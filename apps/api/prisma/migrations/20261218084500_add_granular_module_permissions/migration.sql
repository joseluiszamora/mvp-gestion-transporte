-- Add granular permissions for all modules
INSERT INTO "permissions" ("code", "description")
VALUES
  ('trips.read', 'Consultar salidas, viajes y clientes'),
  ('trips.manage', 'Crear, editar y cambiar estado de salidas, viajes y clientes'),
  ('maintenance.read', 'Consultar mantenimientos, planes preventivos, órdenes y reportes de fallas'),
  ('maintenance.manage', 'Gestionar mantenimientos, planes, talleres, órdenes y reportes de fallas'),
  ('audit.read', 'Consultar registros de auditoría del sistema'),
  ('roles.manage', 'Crear y editar roles y sus permisos'),
  ('themes.manage', 'Crear, importar y definir temas corporativos de la aplicación')
ON CONFLICT ("code") DO UPDATE SET "description" = EXCLUDED."description";

-- Grant all new permissions to ADMIN roles
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r.id, p.id
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r.code = 'ADMIN'
  AND p.code IN (
    'trips.read', 'trips.manage',
    'maintenance.read', 'maintenance.manage',
    'audit.read', 'roles.manage', 'themes.manage'
  )
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- Grant operational permissions to SUPERVISOR roles
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r.id, p.id
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r.code = 'SUPERVISOR'
  AND p.code IN (
    'trips.read', 'trips.manage',
    'maintenance.read', 'maintenance.manage',
    'audit.read'
  )
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- Grant read permissions to CONDUCTOR roles
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r.id, p.id
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r.code = 'CONDUCTOR'
  AND p.code IN ('trips.read', 'maintenance.read')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- Grant read-only permissions to CONSULTA roles
INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r.id, p.id
FROM "roles" r
CROSS JOIN "permissions" p
WHERE r.code = 'CONSULTA'
  AND p.code IN ('trips.read', 'maintenance.read', 'audit.read')
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
