# MOD-11 Importación Excel (IMP)

## Reglas y alcance
Admin carga .xlsx plantilla de movimientos generales, vista previa, errores por fila, confirmar lote atómico. Columnas external_id, tipo, modalidad, fecha YYYY-MM-DD, placa, categoría, método, importe BOB, referencia, descripción; resolver catálogos por códigos estables; sin creación automática. Histórico combustible/repuestos detallados requiere plantilla especializada posterior; permitir gastos históricos generales en esas categorías con marca importado_sin_detalle y excluir de métricas de cantidad/km. No ejecutar fórmulas ni macros; límites propuestos 5 MB/5000 filas; neutralizar fórmulas al exportar.

## Criterios de aceptación
Errores impiden commit; lote repetido no duplica; external_id repetido bloqueado; advertir similitudes sin ID; confirmación y auditoría; pruebas de fechas Excel, decimales y archivos inválidos.

## Contratos y dependencias
Consultar docs/data-model.md, docs/api/contracts.md y docs/roadmap.md. Toda operación respeta empresa, rol y auditoría según AGENTS.md. Pruebas unitarias, integración y UI según superficie aplicable.
