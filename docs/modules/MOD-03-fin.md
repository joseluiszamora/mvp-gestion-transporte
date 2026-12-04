# MOD-03 Ingresos y egresos (FIN)

## Reglas y alcance
Movimiento central BOB; ingreso por servicio o jornada, egreso general o vehicular. Categoría, fecha, importe positivo, método pago; referencia, descripción y comprobante opcionales. No aprobación; admin/supervisor corrigen online con motivo, versión y auditoría; anulación lógica. Evitar doble conteo jornada/servicios según D14. Importación histórica en módulo IMP.

## Criterios de aceptación
Crear y consultar ambos modos; gasto general; conflicto versión 409; anulación excluida; intento de duplicar consolidado rechazado; conductor no modifica sincronizado.

## Contratos y dependencias
Consultar docs/data-model.md, docs/api/contracts.md y docs/roadmap.md. Toda operación respeta empresa, rol y auditoría según AGENTS.md. Pruebas unitarias, integración y UI según superficie aplicable.
