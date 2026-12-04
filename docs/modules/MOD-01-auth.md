# MOD-01 Autenticación (AUTH)

## Reglas y alcance
Login por correo y contraseña, cambio de contraseña por un administrador, CRUD de usuarios, roles/permisos, sesiones web/móvil simultáneas, revocación. Admin gestiona accesos. Conductor limitado a asignaciones; consulta solo lectura. Acceso 15 min, refresh 30 días rotativo. Offline 7 días desde validación, desbloqueo local, nunca login inicial sin red.

## Criterios de aceptación
Login y refresh válidos; reutilización refresh revoca familia; usuario desactivado no sincroniza; pruebas de permisos y empresas cruzadas; vencimiento local probado.

## Contratos y dependencias
Consultar docs/data-model.md, docs/api/contracts.md y docs/roadmap.md. Toda operación respeta empresa, rol y auditoría según AGENTS.md. Pruebas unitarias, integración y UI según superficie aplicable.
