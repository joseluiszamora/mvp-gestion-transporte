# MOD-02 Vehículos (VEH)

## Reglas y alcance
CRUD web admin/supervisor; consulta móvil asignada; placa/código únicos por empresa; estados ACTIVE/MAINTENANCE/INACTIVE/OUT_OF_SERVICE. Combustibles múltiples, metadatos de documentos, asignaciones y kilometraje histórico. Fotos y adjuntos corresponden a TASK-007. La consulta Android de TASK-006 requiere conexión; la sincronización offline corresponde a TASK-008. Nuevos movimientos de vehículo inactivo/fuera de servicio rechazados; mantenimiento permite gastos.

## Criterios de aceptación
Crear vehículo gasolina/GNV; impedir placa duplicada; asignación restringe conductor; kilometraje atrasado coherente; no borrar vehículo con historial.

## Contratos y dependencias
Consultar docs/data-model.md, docs/api/contracts.md y docs/roadmap.md. Toda operación respeta empresa, rol y auditoría según AGENTS.md. Pruebas unitarias, integración y UI según superficie aplicable.
