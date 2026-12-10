# Despliegue y operación
Para levantar PostgreSQL local y los procesos de desarrollo, sigue el [README](../README.md). Compose conserva los datos en el volumen `postgres_data` y publica el puerto en loopback. En las tareas con integración móvil, Android deberá apuntar a una dirección accesible desde el dispositivo.

Producción: Neon PostgreSQL con TLS, backup y restauración verificadas según plan contratado; backend en hosting por definir con disco persistente, HTTPS, reverse proxy, límites de carga y secretos fuera de Git. Admin web estático o servido por proxy. Migraciones deploy desde CI autorizado con conexión de migración y backup previo; no migrate dev/seed de pruebas en producción. Provisionar empresa y primer admin mediante proceso seguro. Configurar CORS, zona horaria, volumen y monitoreo de espacio. Backup coordinado de archivos y DB, cifrado y copia externa; RPO/RTO y retención pendientes de acuerdo. Validar restauración y smoke tests antes de activar usuarios. APK Android firmado con clave custodiada; canal de distribución por decidir. Las diez migraciones de esquema se aplicaron en Neon; API, admin y APK aún no se desplegaron.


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

## Administrador web y API en Vercel

El panel estático (`apps/admin`) se despliega en el proyecto Vercel `mvp-gestion-transporte` usando [apps/admin/vercel.json](../apps/admin/vercel.json) con **Root Directory** `apps/admin`, **Framework** `Vite`, **Output Directory** `dist`, **Node.js** `24.x` y `sourceFilesOutsideRootDirectory` habilitado para el lockfile del monorepo.

La API (`apps/api`) se despliega en el proyecto Vercel `mvp-gestion-transporte-api` usando [apps/api/vercel.json](../apps/api/vercel.json) (`src/index.ts`, **Root Directory** `apps/api`, **Framework** `Express`, **Node.js** `24.x`, `sourceFilesOutsideRootDirectory` habilitado):

- **Base de datos**: `DATABASE_URL` apunta al endpoint con pool (`-pooler`) de Neon. Las migraciones siguen ejecutándose con `DATABASE_MIGRATION_URL` (endpoint directo) tras respaldo verificado.
- **Archivos privados (D36)**: en Vercel usa un store privado de **Vercel Blob** (`access: 'private'`) mediante `BLOB_READ_WRITE_TOKEN` o OIDC + `BLOB_STORE_ID`. En local/CI sigue funcionando `FILE_STORAGE_DIR`. El límite de carga directa es **4 MiB** por archivo (compatible con el tope de 4.5 MB de Vercel Functions).
- **Cookie `SameSite=Strict` y mismo origen**: [apps/admin/vercel.json](../apps/admin/vercel.json) reescribe `/api/v1/:path*` hacia `https://mvp-gestion-transporte-api.vercel.app/api/v1/:path*`, manteniendo `VITE_API_BASE_URL=/api/v1` en el navegador y `WEB_ALLOWED_ORIGINS=https://mvp-gestion-transporte.vercel.app` en la API.
- **Proxy y rate limit**: en Vercel (`VERCEL=1`), Express activa `trust proxy = 1` para que `express-rate-limit` use la IP real del cliente.

## Archivos privados

En desarrollo o despliegue autoalojado, configura `FILE_STORAGE_DIR` con la ruta absoluta de un volumen persistente de la API fuera del webroot. En Vercel, conecta un store privado de Vercel Blob (`BLOB_READ_WRITE_TOKEN` o `BLOB_STORE_ID` con OIDC). Los archivos se guardan como `<UUID de empresa>/<UUID de archivo>` y Neon conserva sus metadatos y SHA-256. Si no se configura ni `FILE_STORAGE_DIR` ni Vercel Blob, la API responde `503` en las rutas de carga y descarga.

Para un respaldo consistente, detén los procesos de la API que escriben en la base y el volumen. Conserva juntos un dump de PostgreSQL y una copia del directorio completo bajo el mismo identificador de respaldo. Para restaurar, carga ambos en un entorno aislado, apunta la API de prueba al volumen restaurado y descarga un documento y una foto con una cuenta autorizada. Verifica que el tamaño y SHA-256 coincidan con los metadatos de `vehicle_document_files` y `vehicle_photos` y que una cuenta de otra empresa reciba `404`.

Durante el mantenimiento, con todos los procesos de escritura detenidos, concilia los archivos del volumen con los pares `company_id` e `id` de `vehicle_document_files` y `vehicle_photos`. Conserva los archivos recientes y los que tengan metadatos. Revisa los temporales o archivos sin referencia con antigüedad superior a 24 horas después de verificar el respaldo. Un registro sin archivo indica que se debe recuperar el contenido desde un respaldo y no se trata como un huérfano.
## Cursor de sincronización

Configura `SYNC_CURSOR_SECRET` con al menos 32 bytes aleatorios y conserva el mismo valor entre reinicios de la API. Si se omite, el servidor usa una clave aleatoria de proceso; los cursores móviles se invalidan al reiniciar y cada cliente deberá descargar un snapshot nuevo. No registrar este secreto ni guardarlo en Git.

## Runbook de producción (TASK-017)

### Topología activa
- **Admin Web**: Vercel (`mvp-gestion-transporte`, https://mvp-gestion-transporte.vercel.app), proxy `/api/v1/*` hacia la API.
- **API**: Vercel (`mvp-gestion-transporte-api`, https://mvp-gestion-transporte-api.vercel.app), Express sobre Node 24 en región `cle1` (`us-east-2`).
- **Base de datos**: Neon PostgreSQL (`us-east-2`, 14/14 migraciones aplicadas, TLS obligatorio).
- **Archivos privados**: Vercel Blob privado (`mvp-gestion-transporte-files`, `access: private`, región `cle1`, límite 4 MiB por archivo).

### Procedimiento de despliegue y rollback
1. **Respaldo previo obligatorio** antes de cualquier migración:
   `pg_dump -Fc --no-owner --no-acl -f neondb-YYYYMMDD.dump "$DATABASE_MIGRATION_URL"` (guardar SHA-256 fuera de Git).
2. **Prueba de restauración aislada** en PostgreSQL 18 (filtrando líneas internas `SET (pg_attver=` de Neon al restaurar en PostgreSQL estándar) + `prisma migrate deploy`.
3. **Migración en Neon**: ejecutar `prisma migrate deploy` con `DATABASE_MIGRATION_URL` y comprobar `prisma migrate status`.
4. **Despliegue Vercel**: merge a `main` despliega web y API automáticamente; rollback instantáneo desde Vercel Deployments (instant rollback a deployment `READY` previo).
5. **Smoke tests post-despliegue**:
   - `GET https://mvp-gestion-transporte.vercel.app/api/v1/health` → `200 {"status":"ok"}`
   - `GET https://mvp-gestion-transporte.vercel.app/api/v1/ready` → `200 {"status":"ready"}`
   - Login web + `/auth/me` + `/auth/refresh` (cookie `__Secure-transporte_refresh` `SameSite=Strict`) + `/auth/logout`.

### Pendiente operativo bajo custodia humana
- **APK Android release firmado**: generar keystore custodiado fuera de Git, configurar `key.properties` en entorno de firma y compilar `flutter build apk --release --dart-define=API_BASE_URL=https://mvp-gestion-transporte-api.vercel.app/api/v1`.
- **Cambio de contraseña inicial** del administrador aprovisionado y definición formal de retención/RPO/RTO de respaldos.
