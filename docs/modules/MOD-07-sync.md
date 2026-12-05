# MOD-07 Sincronización (SYNC)

## Reglas y alcance
Drift guarda snapshots de vehículos y catálogos y un outbox durable. La instalación móvil se registra con UUID. La carga usa cursores firmados ligados al usuario, empresa, permisos y vehículos visibles. Cambiar el alcance requiere reemplazar el snapshot. La cola y la caché guardan payload cifrado AES-GCM con claves en almacenamiento seguro; sus particiones se derivan del endpoint, empresa y usuario. Estados pending/sending/synced/rejected, reintentos con backoff y rechazo visible. El logout no elimina la cola. Offline login local máximo 7 días.

## Criterios de aceptación
Modo avión, reinicio, pérdida respuesta tras commit, doble envío concurrente, revocación, cambio catálogo, sesión expirada, adjunto fallido; cero pérdida silenciosa y cero duplicados.

## Contratos y dependencias
Consultar docs/data-model.md, docs/api/contracts.md y docs/roadmap.md. Toda operación respeta empresa, rol y auditoría según AGENTS.md. El manejador de movimientos del push corresponde a TASK-009 y la creación de movimientos móviles a TASK-011. Pruebas unitarias, integración, Android y UI según superficie aplicable.
