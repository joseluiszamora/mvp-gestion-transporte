# MOD-07 Sincronización (SYNC)

## Reglas y alcance
Drift, caché de asignaciones/catálogos, outbox durable, UUID, push idempotente y pull incremental. Estados pending/syncing/synced/error y adjuntos pendientes. Reintentos red/5xx, conflictos y permisos rechazados visibles. Local edit solo antes de envío incierto. Offline login local máximo 7 días.

## Criterios de aceptación
Modo avión, reinicio, pérdida respuesta tras commit, doble envío concurrente, revocación, cambio catálogo, sesión expirada, adjunto fallido; cero pérdida silenciosa y cero duplicados.

## Contratos y dependencias
Consultar docs/data-model.md, docs/api/contracts.md y docs/roadmap.md. Toda operación respeta empresa, rol y auditoría según AGENTS.md. Pruebas unitarias, integración y UI según superficie aplicable.
