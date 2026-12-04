# TASK-003 — Autenticación backend

Estado: en validación

Dependencias: TASK-002

## Alcance implementado

- Login Argon2id, sesiones web y móvil, refresh rotativo, revocación y cambio administrativo de contraseñas.
- Roles y permisos por empresa, con una ruta protegida para listar roles. La migración usa claves foráneas compuestas para impedir asignaciones de roles entre empresas.
- Auditoría de inicio, rotación, reuso, cierre, revocación y cambio de contraseña. Los eventos guardan actor, empresa, identificador de solicitud y entidad.
- Límites por IP en login, refresh, logout y cambio de contraseña. El almacenamiento de límites es por proceso. Una instalación detrás de un proxy requiere configurar explícitamente la confianza en su topología y validar el límite en ese entorno.
- El acceso web usa una cookie segura y una lista de orígenes. Para desarrollo con navegador, usar el mismo hostname de sitio en ambos servicios, por ejemplo `localhost` para web y API. El acceso web, el acceso Android y el panel de contraseñas corresponden a TASK-004.

## Administrador de desarrollo

Después de aplicar las migraciones y el seed local, define `BOOTSTRAP_COMPANY_ID`, `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_NAME` y `BOOTSTRAP_ADMIN_PASSWORD` mediante el entorno local. El UUID del seed es `9c6d4eec-0693-4d3a-af5a-9163bc611eaf`. Usa una contraseña de 12 a 128 caracteres.

```bash
npm run db:provision-admin -w @transporte/api
```

El comando exige `NODE_ENV=development` y PostgreSQL local en la base `transporte_dev`. Crea el primer miembro, su rol ADMIN y los permisos `roles.read`, `users.password.reset` y `catalogs.manage` dentro de una transacción. El aprovisionamiento de producción sigue pendiente.

## Cambio administrativo de contraseña

La versión actual prescinde del correo. El panel permite listar a los usuarios activos de la empresa y cambiar sus contraseñas con el permiso `users.password.reset`. El cambio y la revocación de sesiones se guardan en una sola transacción junto con el evento de auditoría.

## Validación

En PostgreSQL 14 temporal y aislado se aplicaron las migraciones y pasaron las pruebas de tenencia y autenticación. La suite cubrió login web y móvil, protección CSRF, roles, acceso cruzado, expiración, rotación concurrente con revocación por reuso, cierre, cambio administrativo de contraseñas y límite de solicitudes. El cambio se verificó con un usuario propio, con el mismo administrador y con rechazos por falta de permiso, empresa ajena y cuenta compartida.

También pasaron lint, comprobación de tipos, las tres pruebas HTTP y compilación de API y web. Se comprobó el arranque de la API compilada, el login del administrador aprovisionado y el listado protegido de roles.

Para repetir la validación, prepara `transporte_test` siguiendo [TASK-002](TASK-002.md) y ejecuta `npm run test:auth -w @transporte/api`. Las migraciones `20261204170000_auth_base` y `20261204180000_admin_password_reset` se aplicaron en Neon. Se verificaron el historial y el permiso administrativo a través del pool. Neon sigue sin usuarios. El aprovisionamiento de producción sigue pendiente. Las pruebas en dispositivo móvil se harán más adelante según lo acordado.
