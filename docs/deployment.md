# Despliegue y operación
Para levantar PostgreSQL local y los procesos de desarrollo, sigue el [README](../README.md). Compose conserva los datos en el volumen `postgres_data` y publica el puerto en loopback. El volumen de archivos privados se incorporará con TASK-007. En las tareas con integración móvil, Android deberá apuntar a una dirección accesible desde el dispositivo.

Producción: Neon PostgreSQL con TLS, backup y restauración verificadas según plan contratado; backend en hosting por definir con disco persistente, HTTPS, reverse proxy, límites de carga y secretos fuera de Git. Admin web estático o servido por proxy. Migraciones deploy desde CI autorizado con conexión de migración y backup previo; no migrate dev/seed de pruebas en producción. Provisionar empresa y primer admin mediante proceso seguro. Configurar CORS, zona horaria, volumen y monitoreo de espacio. Backup coordinado de archivos y DB, cifrado y copia externa; RPO/RTO y retención pendientes de acuerdo. Validar restauración y smoke tests antes de activar usuarios. APK Android firmado con clave custodiada; canal de distribución por decidir. No se ha desplegado nada.


## Conexión y migraciones en Neon

Usa [la plantilla de entorno](../.env.neon.example) para preparar `.env.neon` con permisos `0600`. Usa el endpoint con pool en `DATABASE_URL` para la API y el endpoint directo en `DATABASE_MIGRATION_URL` para Prisma Migrate. [Guía de Prisma en Neon](https://neon.com/docs/guides/prisma).

Desde la raíz, comprueba el estado y aplica las migraciones versionadas después de confirmar la base de destino.

```bash
env -u DATABASE_URL -u DATABASE_MIGRATION_URL node --env-file=.env.neon \
  node_modules/prisma/build/index.js migrate status --config apps/api/prisma.config.ts

env -u DATABASE_URL -u DATABASE_MIGRATION_URL node --env-file=.env.neon \
  node_modules/prisma/build/index.js migrate deploy --config apps/api/prisma.config.ts
```

Para comprobar la API local con Neon, genera el cliente y arranca la API con el archivo de entorno de Neon.

```bash
npm run db:generate -w @transporte/api
env -u DATABASE_URL -u DATABASE_MIGRATION_URL node --env-file=.env.neon \
  --import tsx apps/api/src/server.ts
```

Consulta `GET /api/v1/ready` para comprobar el acceso a PostgreSQL. El aprovisionamiento de la empresa y del primer administrador en Neon requiere el procedimiento de producción. El seed de desarrollo exige una base local.
