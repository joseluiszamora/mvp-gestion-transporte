# MOD-08 Reportes (REP)

## Reglas y alcance
Dashboard ingresos, egresos, flujo neto, margen de caja (null si ingresos cero), vehículos; filtros fecha local, vehículo, categoría, usuario y método. Reportes por servicio/jornada, gastos, combustible, repuestos, kilometraje, crédito. Exportar XLSX/PDF web; gastos generales separados, no distribuir automáticamente. Solo ACTIVE; móvil etiqueta datos locales y pendientes.

## Criterios de aceptación
Totales reconciliados con movimientos; no sumar detalles como egresos; denominador cero N/A; permisos por rol; exportación coincide con filtros.

## Contratos y dependencias
Consultar docs/data-model.md, docs/api/contracts.md y docs/roadmap.md. Toda operación respeta empresa, rol y auditoría según AGENTS.md. Pruebas unitarias, integración y UI según superficie aplicable.
