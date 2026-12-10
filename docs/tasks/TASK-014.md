# TASK-014 — Importación Excel
Estado: validada en desarrollo
Dependencias: 009,012,013

## Objetivo y entregables
- Migración aditiva `20261209223000_excel_imports`: columnas `external_id` (único parcial por empresa) e `imported_without_detail` en `financial_movements`, tablas `import_batches` e `import_rows`, y permiso `imports.manage` asignado a `ADMIN`.
- Endpoints `/api/v1/imports` (`GET /template`, `GET /`, `POST /preview`, `POST /:id/commit`) con `exceljs`, validación por fila, fechas seriales Excel e ISO, decimales exactos, rechazo de fórmulas, deduplicación por `external_id` y `file_hash`, advertencias de similitud sin `external_id`, marca `imported_without_detail` en `FUEL`/`PART` históricos y confirmación atómica auditada (`IMPORT_COMMITTED`).
- UI web en `apps/admin` (`ImportPanel.tsx`, visible solo para `imports.manage`) y suite de integración `test:imports` añadida a CI.

## Criterios de aceptación
- Errores por fila impiden commit (`422`); lote repetido o `file_hash` repetido no duplica (`200 alreadyCommitted`); `external_id` repetido bloqueado; gastos históricos sin detalle identificados y excluidos de `fuel_records`.

## Validación y cierre
- `npm run lint`, `npm run typecheck`, `npm test` (5/5) y `npm run build` (`tsc` + `vite build`) en verde.
- PostgreSQL 17 local (Docker Compose): 14/14 migraciones aplicadas y 9 suites de integración en verde (`test:tenancy`, `test:auth`, `test:catalogs`, `test:vehicles`, `test:sync`, `test:movements`, `test:fuel`, `test:parts`, `test:imports` — 11/11 pruebas).
- Pendiente de autorización del usuario: push/merge a `main` y aplicación de la migración `20261209223000_excel_imports` en Neon.
