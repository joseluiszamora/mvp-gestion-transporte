# MOD-06 Catálogos (CAT)

## Reglas y alcance
Admin gestiona categorías/subcategorías por tipo, métodos de pago, unidades, combustibles, tipos de vehículo/documento, proveedores y configuración de empresa. Seeds iniciales: ingresos transporte/distribución/fletes/otros; gastos combustible/repuestos/lubricantes/mantenimiento/neumáticos/personal/crédito/seguros/impuestos/viaje/administración/servicios/otros. Métodos efectivo/QR/transferencia/tarjeta/otros. La baja lógica conserva el registro para consultas históricas. La API publica una descarga de registros activos por empresa. La sincronización de esa descarga en Android corresponde a TASK-008.

## Criterios de aceptación
Catálogo descargable offline; no ciclos ni categorías cruzadas; desactivado visible en historial y no seleccionable para registros nuevos.

## Contratos y dependencias
Consultar docs/data-model.md, docs/api/contracts.md y docs/roadmap.md. Toda operación respeta empresa, rol y auditoría según AGENTS.md. Pruebas unitarias, integración y UI según superficie aplicable.
