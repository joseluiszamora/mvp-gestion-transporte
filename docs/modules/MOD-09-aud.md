# MOD-09 Auditoría (AUD)

## Reglas y alcance
Append-only; registrar eventos de acceso, cambios financieros, permisos, vehículos, configuración e importación. Actor, fecha servidor, entidad, antes/después, motivo y request_id. No almacenar secretos. Admin consulta; supervisor consulta cambios financieros autorizados.

## Criterios de aceptación
Auditoría en misma transacción de modificación; no endpoint de edición/borrado; valores sensibles excluidos.

## Contratos y dependencias
Consultar docs/data-model.md, docs/api/contracts.md y docs/roadmap.md. Toda operación respeta empresa, rol y auditoría según AGENTS.md. Pruebas unitarias, integración y UI según superficie aplicable.
