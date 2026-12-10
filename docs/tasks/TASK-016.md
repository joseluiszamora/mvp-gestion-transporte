# TASK-016 — Auditoría y hardening
Estado: validada en desarrollo
Dependencias: 015

## Objetivo y entregables
- API de auditoría de solo lectura `GET /api/v1/audit-logs` (`audit-service.ts` y `audit-router.ts`): Admin (`roles.read`) consulta toda la bitácora de su empresa, Supervisor (`movements.manage`) consulta solo eventos `financial-movement`, Conductor/Consulta reciben `403`, sin endpoints de edición/borrado, con redacción defensiva de claves sensibles (`password`, `token`, `secret`, `hash`, `cookie`).
- Hardening HTTP global en `apps/api/src/create-app.ts`: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin` y `Permissions-Policy`.
- Visor web accesible `AuditPanel` en `apps/admin` y suite negativa/integración `test:audit` añadida a CI.

## Criterios de aceptación
- Sin secretos expuestos; pruebas negativas de autorización y solo lectura en verde; auditoría consistente por empresa y rol.

## Validación y cierre
- `npm run lint`, `npm run typecheck`, `npm test` (5/5), `npm run build` y `test:audit` en PostgreSQL 17 (14/14 migraciones) en verde.
- Pendiente de autorización del usuario: push/merge de `feature/TASK-016-auditoria-hardening` a `main` (sin cambios de esquema).
