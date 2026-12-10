# Changelog

## En validación — TASK-017 (Preparación producción)

- Runbook de producción y procedimientos de respaldo/restauración/rollback documentados en `docs/deployment.md`.
- Smoke tests en producción verificados contra `https://mvp-gestion-transporte.vercel.app` (`GET /api/v1/health` y `GET /api/v1/ready` en `200 OK`, región `cle1`) y Neon PostgreSQL (14/14 migraciones).
- Pendiente bajo custodia humana: firma del APK Android release con keystore privado y aprobación final de salida a producción.

## Validada en desarrollo — TASK-016 (Auditoría y hardening)

- Endpoint de auditoría de solo lectura `GET /api/v1/audit-logs` con alcance por empresa y rol (Admin completo, Supervisor solo `financial-movement`, Conductor/Consulta `403`), redacción defensiva de claves sensibles y cabeceras HTTP de seguridad globales en `apps/api`.
- Panel web `AuditPanel` en `apps/admin` y suite de pruebas negativas `test:audit` añadida a CI; validada con `npm run lint`, `typecheck`, `test` (5/5), `build` y `test:audit` en PostgreSQL 17.

## Validada en desarrollo — TASK-015 (Dashboard y reportes)

- Endpoints `/api/v1/reports/dashboard` y `/api/v1/reports/export` (`xlsx`/`pdf`) con conciliación exacta (`Prisma.Decimal`), solo movimientos `ACTIVE`, gastos generales separados sin distribución automática, margen `null` ante ingresos cero, neutralización de fórmulas en XLSX y permisos por rol (`read_all` exporta, `read_own` acotado con `403` en exportación).
- Panel web `DashboardPanel` en `apps/admin` y suite de integración `test:reports` añadida a CI; validada con `npm run lint`, `typecheck`, `test` (5/5), `build` y `test:reports` en PostgreSQL 17.

## Validada en desarrollo — TASK-014 (Importación Excel)

- Migración aditiva `20261209223000_excel_imports`: `import_batches`, `import_rows`, `financial_movements.external_id` (único parcial por empresa), `financial_movements.imported_without_detail` y permiso `imports.manage` (solo `ADMIN`).
- Endpoints `/api/v1/imports` (`GET /template`, `GET /`, `POST /preview`, `POST /:id/commit`) con `exceljs` (máximo 4 MiB / 5000 filas), validación por fila, fechas Excel/ISO, rechazo de fórmulas, deduplicación por `external_id` y `file_hash`, advertencias de similitud, gastos históricos `FUEL`/`PART` marcados sin detalle y confirmación atómica auditada.
- Panel web `ImportPanel` en `apps/admin` y suite de integración `test:imports` añadida a CI; validada con 14 migraciones en PostgreSQL 17, 9 suites de integración (11/11) y `npm run lint`/`typecheck`/`test`/`build`.

## Validada en desarrollo — TASK-013 (Repuestos)

- Migración aditiva `20261209213000_financial_movement_items` y soporte multiítem de compras de repuestos (`kind=PART`) en un único egreso con proveedor opcional, subtotales redondeados *half-up* (`Decimal(14,4)` → `Decimal(14,2)`), idempotencia de reintentos, corrección versionada auditada y anulación que conserva ítems históricos.
- Contrato OpenAPI actualizado (`MovementItem`, `MovementItemInput`), formularios multiítem exactos (`BigInt`) en web (`apps/admin`) y móvil offline (`apps/mobile`), y suite de integración `test:parts` añadida a CI.
- Validada con 13 migraciones en PostgreSQL 17 local, 8 suites de integración (10/10 pruebas, incluida `test:parts`), `npm run lint`, `typecheck`, `test` (5/5), `build`, `flutter analyze` (0 avisos) y `flutter test` (19/19).

## Despliegue en Vercel — Web + API + Vercel Blob privado (D36)

- Adaptador de almacenamiento privado para **Vercel Blob** (`@vercel/blob`, `access: 'private'`) en `apps/api`, manteniendo `FILE_STORAGE_DIR` local para desarrollo y pruebas.
- Entrypoint Express para Vercel (`apps/api/src/index.ts`, `apps/api/vercel.json`) con `trust proxy = 1` en Vercel y límite de carga directa ajustado a **4 MiB** en API, admin web, app móvil y contrato OpenAPI (compatible con el tope de 4.5 MB de Vercel Functions).
- Proxy `/api/v1/:path*` en `apps/admin/vercel.json` hacia `mvp-gestion-transporte-api.vercel.app` para operar cookies `SameSite=Strict` en el mismo origen.

## Validada en desarrollo — TASK-012

- Detalle 1:1 de combustible (`fuel_records`) y enlace transaccional del odómetro (`vehicle_odometer_logs.source_movement_id`) en creación, corrección versionada, anulación y sincronización offline (`CREATE_MOVEMENT`).
- Validación exacta *half-up* (`Decimal(14,4)` → `Decimal(14,2)`) en API, panel web y móvil Android (sin flotantes), combustible habilitado por vehículo (`Gasolina` en `L`, `GNV` en `M3`), reversión histórica de kilometraje al anular y proyección `GET /api/v1/fuel-records` con `costPerKm` seguro (nulo en vehículos bicombustible o sin distancia positiva).
- Validada con 12 migraciones locales en PostgreSQL 17, 7 suites de integración (`test:fuel` añadida a CI), contrato OpenAPI 3.1 y Flutter 3.47.6 (`analyze`, 18/18 pruebas y APK debug).
- Migración `20261209120000_fuel_records` aplicada y verificada en Neon tras respaldo y restauración aislada en PostgreSQL 18 (12/12 migraciones al día y `/api/v1/ready` en `200`).

## Validada en desarrollo — TASK-011

- Finanzas móvil offline sobre el outbox cifrado existente, con sincronización de movimientos, edición local previa al envío, estados y comprobantes diferidos tras confirmar el movimiento en el servidor.
- Correcciones en móvil: validación de metadatos de comprobante diferido alineada con OpenAPI (sin exigir `checksum` en respuesta), filtrado exclusivo de categorías `GENERAL`, visualización de `código · placa` en tarjetas y reconexión directa desde `AuthPhase.offline` al refrescar.
- Validada con Flutter 3.47.6 (`flutter analyze` y 17/17 pruebas automatizadas), 6 integraciones de API en PostgreSQL 17 y prueba E2E en emulador Android x86_64 (modo avión, edición previa al envío, reinicio forzado con PIN local, reconexión idempotente sin duplicados y rechazo visible por conflicto).

## Validada en desarrollo — TASK-010

- Panel web de movimientos con filtros, detalle, alta, corrección versionada, anulación y comprobantes privados.
- El API protege la carga y descarga de comprobantes por empresa, autoría/asignación y permisos, con reintentos UUID y verificación SHA-256. La web conserva el UUID de una carga pendiente para reintentar sin duplicar y limpia estado local al cambiar de movimiento.
- Verificación visual en navegador completada para Admin, Conductor y Consulta (validaciones servidor 400/409, adjuntos, filtros, `375 px` sin desbordamiento horizontal y `1280 px`); CI actualizado para ejecutar `test:sync` y `test:movements`.
- Las migraciones de finanzas y comprobantes se aplicaron en Neon después de validar el respaldo y la restauración aislada; Prisma confirma las diez migraciones al día.

## Validada en desarrollo — TASK-009

- API base para consultar, registrar, corregir y anular movimientos con alcance por empresa, rol y vehículo asignado.
- Importe decimal de dos posiciones, idempotencia de alta, versionado optimista, auditoría de cambios y reglas para no mezclar jornadas con servicios activos.
- El handler `CREATE_MOVEMENT` de sincronización usa las mismas validaciones transaccionales del API.

## Validada en desarrollo — TASK-008

- Cursor firmado por usuario, empresa, permisos y vehículos visibles; triggers transaccionales para cambios de vehículos, asignaciones y catálogos.
- Rutas autenticadas para registrar dispositivos, descargar cambios y recibir operaciones idempotentes por lote. El manejador de movimientos queda para TASK-009.
- Aplicación Flutter con Drift, cifrado AES-GCM de la caché y del outbox, partición por cuenta, persistencia de reintentos y pantalla de estado de sincronización.
- Si una sincronización iniciada en línea pierde conexión, la sesión pasa a offline y la pantalla de vehículos vuelve a cargar la caché cifrada; regresión cubierta por prueba móvil.
- Prueba Android x86_64 en emulador: login y descarga inicial, modo avión con la fila visible y reinicio del proceso con acceso offline validado por PIN local.
- Al revocar `vehicles.read_all` y volver a iniciar sesión, la caché anterior se invalida y la app deja de ofrecer la consulta de vehículos; el outbox local se conserva.
- La pantalla de vehículos comprueba el permiso antes de leer la caché y vuelve a sincronizar si la app se reanuda durante una carga.
- Migración `20261205130000_sync_infrastructure` aplicada en Neon después de backup y restauración verificada.

## Validada en desarrollo — TASK-007

- Carga y descarga autorizada de archivos en documentos vehiculares. Los metadatos y el checksum se registran en PostgreSQL y el contenido reside en un volumen privado de la API.
- Foto privada opcional por vehículo, con vista previa en el panel y acceso limitado a los roles y asignaciones vigentes.
- Las migraciones de archivos y fotos se aplicaron y verificaron en Neon con un respaldo previo restaurado en una instancia aislada.

## En desarrollo — TASK-006

- Gestión web de vehículos y combustibles múltiples, asignación y revocación de conductores, metadatos de documentos y kilometraje histórico.
- Consulta Android en línea de los vehículos visibles para la sesión.
- Al volver a primer plano, Android descarta una respuesta de vehículos iniciada antes de la reanudación y consulta las asignaciones vigentes.
- Migraciones de catálogos y vehículos aplicadas y verificadas en Neon.

## En desarrollo — TASK-005

- Catálogos y configuración de empresa en API y panel web, con administración por permiso, paginación y registro de cambios.
- Baja lógica, jerarquías de categorías validadas y descarga de catálogos activos para la futura sincronización.
- Seed local repetible con categorías financieras, métodos de pago y unidades iniciales.

## En desarrollo — TASK-004

- Login, perfil y cierre de sesión en web y Android. Cambio de contraseña por un administrador desde el panel web, con revocación de sesiones y auditoría.
- Sesión Android en almacenamiento seguro y acceso al perfil sin conexión con verificación local y vencimiento de siete días.

## En desarrollo — TASK-003

- Autenticación web y móvil en la API con Argon2id, rotación de refresh y revocación.
- Permisos por membresía, listado de roles por empresa, auditoría inicial y aprovisionamiento de administrador de desarrollo.
- Migración aditiva y cobertura de integración para sesiones, cambio administrativo de contraseña y aislamiento.

## En desarrollo — TASK-002

- Esquema y migración inicial de empresas, usuarios y membresías con Prisma y PostgreSQL.
- Aprovisionamiento local de la empresa inicial, resolución de empresa desde una sesión validada y endpoint de disponibilidad de PostgreSQL.
- Prueba de integración de aislamiento entre empresas preparada para CI y entornos locales dedicados.

## En desarrollo — TASK-001

- Base del monorepo con API Express y TypeScript, web React con Vite y Tailwind y aplicación Flutter para Android.
- Health HTTP y contrato OpenAPI 3.1 para las rutas iniciales.
- Configuración reproducible de PostgreSQL local con Docker Compose, lockfiles y flujos independientes de GitHub Actions.

## 0.1.0 — especificación inicial

- Decisiones, arquitectura, módulos, contratos y backlog de arranque.
