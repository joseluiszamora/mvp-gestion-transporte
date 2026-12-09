# TASK-012 — Combustible
Estado: Validada en desarrollo
Dependencias: 009,010,011

## Objetivo y entregables
Detalle 1:1, cálculo decimal, km transaccional, formularios web/móvil offline.

## Criterios de aceptación
Gasolina y GNV, cantidad/unidad correctas, anulación coherente, sin duplicar gasto.

## Validación y cierre
Ejecutar pruebas aplicables según AGENTS.md; agregar pruebas de regresión y documentar comandos/resultados. Actualizar roadmap y CHANGELOG. No cerrar si faltan criterios o hay bloqueo. PR con resumen, riesgos y evidencia.

## Avance verificado
- Migración aditiva `20261209120000_fuel_records`: crea `fuel_records` (FK compuestas por empresa, `DECIMAL(14,4)` para cantidad/precio, `odometer_km >= 0`, `UNIQUE(company_id, movement_id)`) y añade `source_movement_id` con índice único parcial activo en `vehicle_odometer_logs`.
- Seed repetible actualizado en `seed-catalogs.ts` con unidad `M3` (`Metro cúbico`) y combustibles `Gasolina` (`L`) y `GNV` (`M3`).
- API (`movement-input.ts`, `movement-service.ts`, `fuel-router.ts`, `openapi.json`): alta, corrección versionada, anulación y `CREATE_MOVEMENT` por sync con detalle 1:1 de combustible, validación exacta *half-up*, validación de combustible admitido por vehículo, odómetro cronológico en la misma transacción, reversión de lectura al anular y proyección `GET /api/v1/fuel-records` con `distanceKm`/`costPerKm` seguros (sin división por cero ni atribución indebida en vehículos bicombustible).
- Web (`apps/admin`) y móvil offline (`apps/mobile`): habilitan categorías `FUEL`, selector de combustibles del vehículo con su unidad (`L`/`M3`), cálculo decimal exacto con `BigInt` (*half-up*, sin flotantes), kilometraje, tanque lleno y estación.
- Validación automatizada local:
  - `npm run lint`, `npm run typecheck`, `npm test` (3/3 incluido OpenAPI 3.1 con 34 rutas), `npm run build` pasaron.
  - En PostgreSQL 17 local aislado se aplicaron las 12 migraciones desde cero y pasaron las 7 suites de integración (`test:tenancy`, `test:auth`, `test:catalogs`, `test:vehicles`, `test:sync`, `test:movements`, `test:fuel` — 9/9 pruebas). `test:fuel` se incorporó también a `.github/workflows/node.yml`.
  - Con Flutter 3.47.6 / Dart 3.13.5 pasaron `flutter analyze --no-pub` (0 hallazgos), `flutter test --no-pub` (18/18 pruebas, incluidas regresiones de aritmética decimal exacta `BigInt` y formulario móvil de combustible) y `flutter build apk --debug --no-pub --target-platform=android-x64`.
- Migración en Neon (9 de diciembre de 2026): se generó el respaldo privado `neondb-before-task012-20261209.dump` (101 624 bytes, con SHA-256 guardado en `<LOCALAPPDATA>/GestionTransporte/NeonBackups`), se restauró en PostgreSQL 18 aislado (31 tablas previas → 32 tras `20261209120000_fuel_records`) y se verificó `prisma migrate status` al día antes de desplegar. Luego se aplicó `20261209120000_fuel_records` en Neon (`prisma migrate deploy` y `prisma migrate status`: 12 migraciones aplicadas, 0 pendientes) y se comprobó a través del pool la tabla `fuel_records`, la columna `vehicle_odometer_logs.source_movement_id`, sus 4 índices (incluido el índice único parcial activo) y `GET /api/v1/ready` devolviendo `200 {"status":"ready"}`.
