# TASK-009 — Finanzas backend
Estado: Validada en desarrollo
Dependencias: 005,006,008

## Objetivo y entregables
Movimientos, reglas de jornada/servicio, filtros, versión, anulación, auditoría e idempotencia.

## Criterios de aceptación
Pruebas de dinero exacto, doble envío concurrente, conflicto y exclusión anulados.

## Validación y cierre
Ejecutar pruebas aplicables según AGENTS.md; agregar pruebas de regresión y documentar comandos/resultados. Actualizar roadmap y CHANGELOG. No cerrar si faltan criterios o hay bloqueo. PR con resumen, riesgos y evidencia.

## Avance
- Se implementa el API base de movimientos, los permisos por rol, las reglas SERVICE/DAILY, la corrección con versión, la anulación sin borrado y el registro de auditoría.
- La migración `20261205140000_financial_movements` crea importes `DECIMAL(14,2)`, referencias compuestas por empresa y la unicidad de jornada diaria activa. Es aditiva; se aplicó en Neon junto con la migración de comprobantes de TASK-010 después de validar el respaldo y la restauración aislada.
- Las categorías generales se pueden usar desde este módulo. Las categorías FUEL y PART requieren sus detalles y se habilitan en TASK-012 y TASK-013.
- Validación local: `npm run lint`, `npm run typecheck`, `npm run build`, `npm test` (3/3 pruebas) y `npm run test:movements --workspace=@transporte/api` (1/1 prueba) pasaron.
- La prueba integrada aplicó las nueve migraciones en PostgreSQL 17 local y verificó dinero decimal, idempotencia concurrente, reglas SERVICE/DAILY, versión, anulación, auditoría, sincronización y alcance por empresa/asignación. Esta prueba no usó Neon.
- Flutter no forma parte de este módulo. La prueba de integración no usó Neon; la aplicación remota quedó verificada por `prisma migrate deploy` y `prisma migrate status` en TASK-010.
