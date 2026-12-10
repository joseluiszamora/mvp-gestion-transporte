# TASK-013 — Repuestos
Estado: validada en desarrollo
Dependencias: 009,010,011

## Objetivo y entregables
- Migración aditiva `20261209213000_financial_movement_items` y modelo `FinancialMovementItem` con FK compuesta por empresa/movimiento y orden determinista (`position`).
- Validación y persistencia multiítem en `apps/api` (`POST /movements`, `PATCH /movements/{id}`, `POST /movements/{id}/void`, `POST /sync/push`, `GET /sync/pull`), cálculo exacto *half-up*, proveedor opcional, idempotencia y auditoría `before`/`after`.
- Contrato OpenAPI actualizado (`MovementItem`, `MovementItemInput` en `packages/contracts/openapi.json`).
- Formularios multiítem con aritmética exacta `BigInt` en panel web (`apps/admin`) y móvil offline (`apps/mobile`).
- Suite de integración `apps/api/test/integration/parts.test.mjs` (`test:parts`) añadida a CI (`.github/workflows/node.yml`).

## Criterios de aceptación
- Suma exacta de subtotales redondeados *half-up*, único egreso por compra multiítem, reintentos idempotentes, corrección versionada y anulación histórica correctos.

## Validación y cierre
- `npm run lint`, `npm run typecheck`, `npm test` (5/5, incluye SwaggerParser OpenAPI) y `npm run build` (`tsc` + `vite build`) en verde.
- PostgreSQL 17 local (Docker Compose): 13/13 migraciones aplicadas (`20261209213000_financial_movement_items` incluida) y 8 suites de integración en verde (`test:tenancy`, `test:auth`, `test:catalogs`, `test:vehicles`, `test:sync`, `test:movements`, `test:fuel`, `test:parts` — 10/10 pruebas).
- Flutter 3.47.6: `flutter analyze` (0 avisos) y `flutter test` (19/19 pruebas en verde).
- Pendiente de autorización del usuario: push/merge a `main` y aplicación de la migración `20261209213000_financial_movement_items` en Neon.
