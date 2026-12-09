# TASK-011 — Finanzas móvil offline
Estado: Validada en desarrollo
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
- Correcciones de defectos y regresiones cubiertas en Flutter (`apps/mobile`):
  - `SyncEngine._uploadPendingAttachments`: validaba un campo `checksum` que el contrato OpenAPI de `POST /movements/{id}/attachments` no devuelve (`{id, mime, size, createdAt}`), provocando error en toda carga diferida. Ahora valida `id`, `mime`, `size` (y `checksum` solo si viene presente).
  - `MovementFormScreen`: filtra categorías activas por `kind == 'GENERAL'` (coherente con web y D32), aísla los `DropdownButtonFormField` con claves por tipo y restringe "Sin vehículo" cuando el rol requiere vehículo obligatorio.
  - `_MovementCard`: muestra correctamente `Vehículo: código · placa` en lugar de buscar un campo `name` inexistente.
  - `AuthCubit.reconnectIfOffline`, `MovementCubit` y `SyncScreen`: al refrescar o reintentar comprobante desde `AuthPhase.offline`, reintenta renovar la sesión y sincronizar directamente sin exigir salir de la pantalla.
- Validación automatizada final: `npm run lint`, `npm run typecheck`, `npm run build`, `npm test` (3/3), las 6 suites de integración en PostgreSQL 17 local con las 11 migraciones (`test:tenancy`, `test:auth`, `test:catalogs`, `test:vehicles`, `test:sync`, `test:movements` — 8/8), `flutter analyze --no-pub` (Flutter 3.47.6 / Dart 3.13.5, 0 hallazgos), `flutter test --no-pub` (**17/17** pruebas, incluidas regresiones de comprobante diferido sin `checksum`, edición offline previa al envío, reconexión directa, filtro `GENERAL`, placa/código y rechazo visible) y `flutter build apk --debug --no-pub --target-platform=android-x64` pasaron.
- Neon recibió `20261205160000_financial_movement_sync`; `prisma migrate status` confirmó 11 migraciones aplicadas y ningún pendiente. Antes de aplicar, el dump se restauró en una instancia PostgreSQL aislada y la migración pasó allí.
- Validación en emulador Android (`Medium_Phone`, API 37 x86_64, arranque en frío con `-no-window -no-snapshot -gpu swiftshader_indirect -memory 2048` y `adb` 37.0.1 del SDK contra API local y PostgreSQL 17 aislado con datos sintéticos):
  - Inicio de sesión como `CONDUCTOR` (`conductor.qa@example.invalid`) con registro de dispositivo verificado en `devices`.
  - En modo avión y sin túnel `adb reverse`: el selector de categorías solo mostró categorías `GENERAL`; se registró un egreso de `42.50 BOB` (`Vehículo: QA-101 · 1010QAA`, `Pendiente de enviar`), se editó localmente antes de enviar a `45.75 BOB` y se confirmó `0` filas en PostgreSQL.
  - Tras `am force-stop` y relanzar la app aún en modo avión, bloqueó el acceso con **Acceso sin conexión**, se desbloqueó con el PIN local `1234` y conservó `45.75 BOB` en **Finanzas** (`Pendiente de enviar`).
  - Al desactivar modo avión, restaurar `adb reverse` y pulsar **Actualizar movimientos** dos veces desde **Finanzas**, sincronizó `45.75 BOB` (`Sincronizado`) dejando exactamente `1` fila en `financial_movements` y `1` operación `APPLIED` en `sync_operations` (cero duplicados).
  - Con un ingreso `Jornada diaria` (`50.00 BOB`) ya sincronizado para `09/12/2026`, se registró en modo avión un ingreso `Por servicio` (`80.00 BOB`) en conflicto para el mismo vehículo y fecha; al reconectar y sincronizar, la app mostró el rechazo visible (`Requiere revisión` + mensaje de rechazo del servidor) y PostgreSQL conservó únicamente los 2 movimientos válidos (`45.75` y `50.00`).
