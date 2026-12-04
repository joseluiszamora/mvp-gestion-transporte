# MOD-04 Combustibles (FUEL)

## Reglas y alcance
Detalle 1:1 con egreso; vehículo y combustible admitido, cantidad, unidad, precio, km, fecha, tanque lleno opcional, estación opcional. Calcular total exacto y registrar lectura en misma transacción. Litros o m³ según catálogo. No atribuir km a cada combustible dual sin medición.

## Criterios de aceptación
Carga GNV y gasolina; importe igual al egreso; anulación no deja lectura vigente; no duplicar en reportes; costo/km solo con distancia válida.

## Contratos y dependencias
Consultar docs/data-model.md, docs/api/contracts.md y docs/roadmap.md. Toda operación respeta empresa, rol y auditoría según AGENTS.md. Pruebas unitarias, integración y UI según superficie aplicable.
