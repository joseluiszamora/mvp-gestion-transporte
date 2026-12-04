# MOD-02 Vehículos (VEH)

## Reglas y alcance
CRUD web admin/supervisor; consulta móvil asignada; placa/código únicos por empresa; estados ACTIVE/MAINTENANCE/INACTIVE/OUT_OF_SERVICE. Combustibles múltiples, documentos, fotos, asignaciones y kilometraje histórico. Nuevos movimientos de vehículo inactivo/fuera de servicio rechazados; mantenimiento permite gastos.

## Criterios de aceptación
Crear vehículo gasolina/GNV; impedir placa duplicada; asignación restringe conductor; kilometraje atrasado coherente; no borrar vehículo con historial.

## Contratos y dependencias
Consultar docs/data-model.md, docs/api/contracts.md y docs/roadmap.md. Toda operación respeta empresa, rol y auditoría según AGENTS.md. Pruebas unitarias, integración y UI según superficie aplicable.
