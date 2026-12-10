# Roadmap de implementación

El orden del backlog sigue las dependencias de cada tarea. Los cambios de esquema incompatibles se ejecutan de forma secuencial.

| Fase | Tareas | Meta verificable |
|---|---|---|
| 0 | 001–002 | Base reproducible y aislamiento |
| 1 | 003–004 | Acceso web y Android seguro |
| 2 | 005–007 | Vehículos, catálogos y archivos |
| 3 | 008 | Infraestructura offline probada |
| 4 | 009–011 | Registro financiero usable web/móvil |
| 5 | 012–014 | Combustible, repuestos e histórico |
| 6 | 015–016 | Reportes y seguridad |
| 7 | 017 | Producción validada |

## Backlog
| ID | Tarea | Dependencias | Estado |
|---|---|---|---|
| TASK-001 | Inicializar monorepo | — | En validación |
| TASK-002 | Tenencia y esquema base | 001 | Validada |
| TASK-003 | Autenticación backend | 002 | En validación |
| TASK-004 | Login web y móvil | 003 | Validada en desarrollo |
| TASK-005 | Catálogos y configuración | 003 | Validada en desarrollo |
| TASK-006 | Vehículos y asignaciones | 004,005 | En validación |
| TASK-007 | Archivos privados | 006 | Validada en desarrollo |
| TASK-008 | Infraestructura offline | 004,005,006 | Validada en desarrollo |
| TASK-009 | Finanzas backend | 005,006,008 | Validada en desarrollo |
| TASK-010 | Finanzas web | 009 | Validada en desarrollo |
| TASK-011 | Finanzas móvil offline | 007,008,009,010 | Validada en desarrollo |
| TASK-012 | Combustible | 009,010,011 | Validada en desarrollo |
| TASK-013 | Repuestos | 009,010,011 | Validada en desarrollo |
| TASK-014 | Importación Excel | 009,012,013 | Validada en desarrollo |
| TASK-015 | Dashboard y reportes | 010,012,013,014 | Validada en desarrollo |
| TASK-016 | Auditoría y hardening | 015 | Validada en desarrollo |
| TASK-017 | Preparación producción | 016 | En validación |

## Evidencia reciente

TASK-008 quedó validada en desarrollo. La migración offline quedó aplicada en Neon con backup y restauración verificados; el API pasó sus pruebas de integración y el emulador Android validó sincronización inicial, modo avión, reinicio del proceso con acceso desde caché y revocación de permisos. El manejador de operaciones financieras pertenece a TASK-009.

TASK-009 quedó validada en desarrollo con pruebas locales de API e integración contra PostgreSQL 17. La migración financiera de TASK-009 y la de comprobantes de TASK-010 se aplicaron a Neon después de respaldar y restaurar la base en un contenedor aislado; Prisma confirmó las diez migraciones sin pendientes.

TASK-010 quedó validada en desarrollo con listado, formularios, corrección/anulación, filtros, comprobantes privados y verificación visual/interactiva en navegador para Admin, Conductor y Consulta (incluyendo corrección de desbordamiento a `375 px` y alta de `test:sync` y `test:movements` en CI).

TASK-011 quedó validada en desarrollo tras corregir la validación de respuesta de comprobantes diferidos, el filtro de categorías `GENERAL`, la etiqueta de vehículo y la reconexión directa desde modo offline. Pasaron `flutter analyze`, `flutter test` (17/17 con Flutter 3.47.6), las 6 integraciones API (8/8 con las 11 migraciones) y el recorrido E2E en emulador Android (modo avión, creación y edición local, reinicio forzado con PIN, reconexión sin duplicados y rechazo visible).

TASK-012 quedó validada en desarrollo con detalle 1:1 en `fuel_records`, enlace transaccional `vehicle_odometer_logs.source_movement_id`, cálculo exacto *half-up* (`Decimal`/`BigInt`), `GET /api/v1/fuel-records` sin atribución dual ni división por cero, formularios web y móvil offline, 12 migraciones aplicadas en PostgreSQL 17 local y en Neon (con respaldo y restauración aislada en PostgreSQL 18 verificados), 7 suites de integración (9/9) y Flutter 3.47.6 (`analyze`, 18/18 tests y APK debug).

TASK-013 quedó validada en desarrollo con migración aditiva `20261209213000_financial_movement_items`, compras multiítem de repuestos (`kind=PART`) en un único egreso con proveedor opcional, subtotales y total exactos *half-up* (`Decimal`/`BigInt`), idempotencia de reintentos, corrección versionada auditada, anulación histórica y formularios web y móvil offline. Verificada con 13 migraciones en PostgreSQL 17 local, 8 suites de integración (10/10, incluida `test:parts` en CI), `npm run lint`/`typecheck`/`test`/`build` y Flutter 3.47.6 (`analyze` 0 avisos, 19/19 pruebas); integrada en `main` y migrada a Neon (13/13).

TASK-014 quedó validada en desarrollo con migración aditiva `20261209223000_excel_imports` (`import_batches`, `import_rows`, `external_id`, `imported_without_detail`, permiso `imports.manage`), endpoints `/api/v1/imports` (`template`, `preview`, `commit`, listado), panel web `ImportPanel` y suite `test:imports` en CI. Verificada con 14 migraciones en PostgreSQL 17 local, 9 suites de integración (11/11) y `npm run lint`/`typecheck`/`test`/`build`; integrada en `main` y migrada a Neon (14/14).

TASK-015 quedó validada en desarrollo con `/api/v1/reports/dashboard` y `/api/v1/reports/export` (`xlsx`/`pdf`), conciliación exacta con `Prisma.Decimal`, gastos generales separados, margen `null` sin división por cero, panel web `DashboardPanel` y suite `test:reports` en CI (sin cambios de esquema). Verificada con `npm run lint`/`typecheck`/`test`/`build` y `test:reports` en PostgreSQL 17; integrada en `main`.

TASK-016 quedó validada en desarrollo con `GET /api/v1/audit-logs` de solo lectura (Admin completo, Supervisor solo `financial-movement`, Conductor/Consulta `403`, redacción defensiva de secretos), cabeceras de seguridad globales en Express, panel web `AuditPanel` y suite negativa `test:audit` en CI. Verificada con `npm run lint`/`typecheck`/`test`/`build` y `test:audit` en PostgreSQL 17; integrada en `main`.

TASK-017 dejó desplegada y verificada la infraestructura de producción (Vercel Web + API `cle1`, Neon 14/14 migraciones con respaldos/restauración verificados, Vercel Blob privado, smoke tests `health`/`ready`/`auth` en `200` y runbook en `docs/deployment.md`). Queda en **En validación** únicamente por la firma del APK Android release con keystore custodiado por el usuario y la aprobación final de salida a producción.

Primer piloto: después de TASK-011 con entorno controlado y backups; operación real solo tras revisión de producción. Estimaciones previas de semanas son orientativas y no compromisos.
