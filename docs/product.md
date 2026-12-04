# Producto y alcance
## Objetivo
Registrar cobros y pagos reales y consultar resultado de caja por vehículo y empresa. Primera empresa: Transportes Zamora SRL. No equivale a contabilidad formal ni saldo bancario.
## Usuarios
Administrador: configuración, seguridad, vehículos, finanzas, importación y auditoría. Supervisor: vehículos, registros, correcciones y reportes. Conductor: registro y consulta propios, vehículos asignados. Consulta: reportes y lectura sin cambios.
## Alcance
AUTH, VEH, FIN, FUEL, PART, CAT, SYNC, REP, AUD y archivos privados; importación Excel como extensión FIN. Web online; móvil Android offline-first para operación. Comprobantes opcionales. BOB único. Ingreso SERVICE o DAILY, egreso general o vehicular; no aprobación.
## Exclusiones
SaaS comercial, selector y alta de empresas, inventario, viajes, clientes/contratos, nómina, GPS, mantenimiento programado, crédito con amortización, cuentas por cobrar/pagar, caja/bancos, facturación y contabilidad formal. iOS fuera de v1.
## Éxito del MVP
Registrar gasto/ingreso web y móvil, sobrevivir cierre/reinicio sin red, sincronizar una sola vez aun con respuesta perdida, consultar resultado sin anulados ni duplicados, importar histórico validado y auditar cambios. Operadores no acceden a vehículos ajenos. Restauración comprobada de DB y archivos antes de operar datos reales.
