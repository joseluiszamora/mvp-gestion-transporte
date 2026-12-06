# TASK-011 — Finanzas móvil offline
Estado: En implementación
Dependencias: 007,008,009,010

## Objetivo y entregables
Formularios, historial, outbox, estados, edición local antes de envío, adjuntos diferidos.

## Criterios de aceptación
Modo avión registra, reinicio conserva, reconexión sincroniza una vez; rechazo visible.

## Validación y cierre
Ejecutar pruebas aplicables según AGENTS.md; agregar pruebas de regresión y documentar comandos/resultados. Actualizar roadmap y CHANGELOG. No cerrar si faltan criterios o hay bloqueo. PR con resumen, riesgos y evidencia.

## Avance
- La app ya conserva el outbox cifrado por usuario y empresa; el trabajo agrega el snapshot y los cambios de movimientos, la pantalla de historial/registro y la carga de comprobantes después de confirmar cada movimiento.
- TASK-010 es dependencia porque aporta el endpoint privado de comprobantes; los importes se mantienen como strings decimales y el servidor conserva la autorización por sesión.
- Validación automatizada: `npm run lint`, `npm run typecheck`, `npm run build`, `npm test --workspace=@transporte/api` (3/3), la integración de sync en PostgreSQL local, `flutter analyze --no-pub` y `flutter test --no-pub` pasaron. `flutter build apk --debug --target-platform=android-x64` generó el APK de depuración para el emulador.
- Neon recibió `20261205160000_financial_movement_sync`; `prisma migrate status` confirmó 11 migraciones aplicadas y ningún pendiente. Antes de aplicar, el dump se restauró en una instancia PostgreSQL aislada y la migración pasó allí.
- Falta la prueba de dispositivo de modo avión, reinicio y reconexión: ADB llega a detectar el emulador como `device`, pero Android no inicia `system_server` ni publica Package Manager; `adb install` falla con `Can't find service: package`. Mantener la tarea en implementación hasta completar esos criterios.
