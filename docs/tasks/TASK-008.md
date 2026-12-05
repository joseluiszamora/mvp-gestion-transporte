# TASK-008 — Infraestructura offline
Estado: Validada en desarrollo
Dependencias: 004,005,006

## Objetivo y entregables
Drift, caché, outbox transaccional, dispositivos, pull cursor, push idempotente, reintentos y centro de sincronización.

## Criterios de aceptación
Reinicio y modo avión conservan datos; permisos cambiados limpian caché; pruebas de replay.

## Validación y cierre
Ejecutar pruebas aplicables según AGENTS.md; agregar pruebas de regresión y documentar comandos/resultados. Actualizar roadmap y CHANGELOG. No cerrar si faltan criterios o hay bloqueo. PR con resumen, riesgos y evidencia.

## Avance verificado
- La migración `20261205130000_sync_infrastructure` añade dispositivos, idempotencia, registro transaccional de cambios y sus triggers. Se aplicó en Neon después de una copia previa y de restaurar esa copia en PostgreSQL 18 aislado. Las ocho migraciones quedaron aplicadas.
- En PostgreSQL 17 temporal, `prisma migrate deploy` aplicó desde cero las ocho migraciones y pasaron las cinco pruebas de integración de API (`auth`, `catalogs`, `sync`, `tenancy` y `vehicles`) en serie.
- `npm run lint`, `npm run typecheck --workspace=@transporte/api`, `npm run build --workspace=@transporte/api`, `flutter analyze` y `flutter test` pasaron con Flutter 3.47.6. Las nueve pruebas móviles cubren cifrado y autenticación de alcance, tombstones, persistencia al reabrir SQLite, partición por empresa, conservación del outbox, recuperación de caché al perder red e invalidación al cambiar permisos.
- Se corrigió el flujo donde una sincronización fallida dejaba la sesión online con el alcance local sin validar: ante un error de red, la sesión entra en modo offline dentro de la ventana válida y la pantalla vuelve a leer la caché cifrada.
- El APK debug x86_64 se compiló con Flutter 3.47.6 y se instaló en `emulator-5554`. Con una API y PostgreSQL 17 aislados con datos sintéticos, el dispositivo inició sesión, registró un dispositivo y sincronizó un vehículo de prueba.
- En modo avión, la actualización mostró el estado sin conexión y el vehículo sincronizado siguió visible. Después de forzar el cierre y volver a abrir la app sin red, el acceso quedó bloqueado hasta validar el PIN local del emulador; al validarlo, se pudo volver a abrir el vehículo desde la caché.
- En el emulador, se revocó `vehicles.read_all` del rol QA y se inició sesión otra vez. El perfil se actualizó y dejó de ofrecer la consulta de vehículos. La prueba móvil también comprobó que el snapshot anterior se vacía antes de sincronizar y que el outbox permanece intacto.
- Tras alinear las ramas TASK-006, TASK-007 y TASK-008, `npm run lint`, `npm run typecheck`, `npm run build`, `npm test` (3/3 pruebas API) y `flutter analyze --no-pub` pasaron. `flutter test --no-pub` no pudo iniciar con el SDK instalado (Flutter 3.47.3/Dart 3.13.3): el proyecto requiere Flutter 3.47.6/Dart 3.13.5 y el hook de `objective_c` terminó con `Invalid SDK hash`. Repetir la suite móvil con el SDK del README.
- Esta prueba cubre reinicio del proceso de la app, no reinicio del sistema operativo. Según D23, un cambio de arranque del dispositivo exige una validación en línea.
- TASK-008 queda validada en desarrollo. El manejador de operaciones de movimientos se mantiene para TASK-009; el API conserva la operación como reintentable sin consumir la clave de idempotencia mientras no haya un manejador.
