# TASK-015 — Dashboard y reportes
Estado: validada en desarrollo
Dependencias: 010,012,013,014

## Objetivo y entregables
- Endpoints `/api/v1/reports/dashboard` y `/api/v1/reports/export` (`format=xlsx|pdf`) con aritmética exacta `Prisma.Decimal`, filtros por fecha/vehículo/categoría/método/usuario, solo movimientos `ACTIVE`, gastos generales separados sin prorrateo automático, margen `null` (`N/A`) cuando ingresos = 0 y exclusión de `imported_without_detail` en métricas de cantidad.
- Exportación XLSX (`exceljs` con neutralización de fórmulas) y PDF 1.4 para roles con `movements.read_all` (Admin/Supervisor/Consulta); conductores (`movements.read_own`) ven su propio dashboard acotado y reciben `403` en exportación.
- Panel web `DashboardPanel` en `apps/admin` y suite de integración `test:reports` añadida a CI.

## Criterios de aceptación
- Totales conciliados con movimientos `ACTIVE`; sin doble conteo de detalles `FUEL`/`PART`; denominador cero manejado como `null`/`N/A`; permisos por rol y aislamiento por empresa verificados.

## Validación y cierre
- `npm run lint`, `npm run typecheck`, `npm test` (5/5), `npm run build` (`tsc` + `vite build`) y `test:reports` en PostgreSQL 17 (14/14 migraciones) en verde.
- Pendiente de autorización del usuario: push/merge de `feature/TASK-015-dashboard-reportes` a `main` (no requiere migración de esquema).
