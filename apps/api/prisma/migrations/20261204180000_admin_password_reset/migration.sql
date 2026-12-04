BEGIN;

INSERT INTO permissions (code, description)
VALUES ('users.password.reset', 'Cambiar contraseñas de usuarios de la empresa')
ON CONFLICT (code) DO NOTHING;

INSERT INTO role_permissions (role_id, permission_id)
SELECT roles.id, permissions.id
FROM roles
CROSS JOIN permissions
WHERE roles.code = 'ADMIN' AND permissions.code = 'users.password.reset'
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
