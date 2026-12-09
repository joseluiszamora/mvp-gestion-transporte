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

## Administrador web en Vercel

El panel estático (`apps/admin`) se despliega en Vercel usando [apps/admin/vercel.json](../apps/admin/vercel.json) con **Root Directory** `apps/admin`, **Framework** `Vite`, **Output Directory** `dist`, **Node.js** `24.x` y `sourceFilesOutsideRootDirectory` habilitado para el lockfile del monorepo.

- La API (`apps/api`) no debe alojarse en disco efímero serverless por el almacenamiento de archivos privados (`FILE_STORAGE_DIR`).
- Como la cookie de refresh web usa `SameSite=Strict`, al conectar la API desplegada se debe usar una de estas opciones:
  1. **Proxy en el mismo origen desde Vercel**: añadir un rewrite de `/api/v1/:path*` hacia `https://<tu-api>/api/v1/:path*` en `apps/admin/vercel.json`, mantener `VITE_API_BASE_URL=/api/v1` y registrar el origen web en `WEB_ALLOWED_ORIGINS` de la API.
  2. **Mismo dominio raíz**: `admin.tudominio.com` en Vercel y `api.tudominio.com` en el hosting de la API, definiendo `VITE_API_BASE_URL=https://api.tudominio.com/api/v1` en Vercel y `WEB_ALLOWED_ORIGINS=https://admin.tudominio.com` en la API.

## Archivos privados

Configura `FILE_STORAGE_DIR` con la ruta absoluta de un volumen persistente de la API. La cuenta que ejecuta la API necesita acceso de escritura y lectura. Mantén este directorio fuera del webroot y de cualquier ubicación servida por el proxy. Los archivos se guardan como `<UUID de empresa>/<UUID de archivo>`. Neon conserva los metadatos. Si `FILE_STORAGE_DIR` está vacío, la API responde `503` en las rutas de carga y descarga.

Para un respaldo consistente, detén los procesos de la API que escriben en la base y el volumen. Conserva juntos un dump de PostgreSQL y una copia del directorio completo bajo el mismo identificador de respaldo. Para restaurar, carga ambos en un entorno aislado, apunta la API de prueba al volumen restaurado y descarga un documento y una foto con una cuenta autorizada. Verifica que el tamaño y SHA-256 coincidan con los metadatos de `vehicle_document_files` y `vehicle_photos` y que una cuenta de otra empresa reciba `404`.

Durante el mantenimiento, con todos los procesos de escritura detenidos, concilia los archivos del volumen con los pares `company_id` e `id` de `vehicle_document_files` y `vehicle_photos`. Conserva los archivos recientes y los que tengan metadatos. Revisa los temporales o archivos sin referencia con antigüedad superior a 24 horas después de verificar el respaldo. Un registro sin archivo indica que se debe recuperar el contenido desde un respaldo y no se trata como un huérfano.
## Cursor de sincronización

Configura `SYNC_CURSOR_SECRET` con al menos 32 bytes aleatorios y conserva el mismo valor entre reinicios de la API. Si se omite, el servidor usa una clave aleatoria de proceso; los cursores móviles se invalidan al reiniciar y cada cliente deberá descargar un snapshot nuevo. No registrar este secreto ni guardarlo en Git.
