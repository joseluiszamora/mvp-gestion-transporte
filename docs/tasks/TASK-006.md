# TASK-006 — Vehículos y asignaciones

Estado: en validación

Dependencias: TASK-004 y TASK-005

## Implementación

- Panel web **Mi perfil → Vehículos**, con búsqueda, alta, edición, estados y varios combustibles por vehículo. Las placas y códigos son únicos dentro de la empresa.
- Listado y revocación de asignaciones a conductores activos de la empresa. Las asignaciones revocadas quedan en el historial.
- Metadatos de documentos y lecturas históricas de kilometraje. La lectura se valida contra los valores vecinos y la fecha de vencimiento de un documento se valida contra la de emisión.
- Consulta en línea desde **Mi perfil → Consultar vehículos** en Android. La API devuelve al conductor los vehículos con asignación vigente. Las fotos y adjuntos corresponden a TASK-007 y la sincronización offline a TASK-008.

## Validación

Para repetir la integración, aplicar las migraciones a la base aislada `transporte_test` y ejecutar `npm run test:vehicles -w @transporte/api` con `TENANCY_TEST_DATABASE_URL`. La prueba verifica combustible dual, la normalización de placas, el aislamiento entre empresas, la revocación y el registro de una lectura intermedia, incluidos rechazos y reintentos.

La migración `20261204200000_vehicles` se aplicó en PostgreSQL local de desarrollo y de pruebas. En Chromium se comprobó el alta y la edición con dos combustibles, el registro de metadatos de documentos, la validación del kilometraje y la pérdida de acceso del conductor después de revocar la asignación. Pasaron el análisis Flutter, sus tres pruebas automatizadas y la compilación del APK de depuración. También pasaron lint, comprobación de tipos, compilación de API/web y validación de OpenAPI.

La validación de esta pantalla en un teléfono físico sigue pendiente. El recorrido en emulador se detalla más abajo.

## Revalidación local del 4 de diciembre de 2026

- Se aplicaron las cinco migraciones a una base aislada `transporte_test` en PostgreSQL 17.11. Pasaron `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`. También se ejecutaron siete pruebas HTTP y de integración con Node y `tsx`, todas correctas.
- En una copia sin cliente Prisma generado, `npm test` fallaba al cargar la API. El workspace de la API ahora genera el cliente antes de iniciar las pruebas.
- Se añadieron pruebas de widget para comprobar que, al volver a la app, desaparece un vehículo revocado y que se puede reintentar una consulta tras perder conexión. Para ejecutarlas con el SDK fijado, usar `flutter test test/vehicle_screen_test.dart` desde `apps/mobile`.
- ADB detectó el teléfono físico. La preparación de Flutter 3.47.6 quedó interrumpida por la lentitud de la descarga. El equipo tenía Flutter 3.47.3 con Dart 3.13.3. Quedaron pendientes las nuevas pruebas de widget y el recorrido con el APK en el teléfono.

## Migración en Neon

Se generó un respaldo lógico antes del cambio y se probó su restauración en PostgreSQL 18 aislado, omitiendo en la copia de restauración el parámetro de columna `pg_attver` propio de Neon. Prisma aplicó `20261204200000_vehicles` desde la conexión directa. A través del pool se verificaron las cinco migraciones, las cinco tablas de flota, los tres permisos de vehículos, los dos índices únicos parciales y la respuesta `200` de `/api/v1/ready` de la API local.

## Validación Android del 5 de diciembre de 2026

Una prueba de widget reprodujo que, al volver a primer plano con una carga pendiente, la pantalla conservaba la consulta inicial y omitía la actualización de asignaciones. La pantalla ahora descarta esa respuesta y vuelve a consultar después de que termine la solicitud en curso. La regresión falló antes del cambio y pasó con el cambio.

Se ejecutaron `flutter test --no-pub --concurrency=1` y `flutter analyze --no-pub`. Pasaron las seis pruebas y el análisis quedó sin observaciones. Se usó una copia temporal con Flutter 3.47.3 y Dart 3.13.3 por la lentitud de descarga de Flutter 3.47.6. Se conservaron las versiones de los paquetes de `pubspec.lock` y el repositorio mantiene el SDK fijado.

Se compiló e instaló el APK de depuración x86_64 en el emulador temporal `Transporte_QA` con Android 17 (API 37). Se usó una API local con las cinco migraciones y una base aislada con dos empresas sintéticas. Android se conectó a la API mediante `adb reverse` por el puerto 3019.

- El conductor inició sesión y vio el vehículo asignado, sus dos combustibles y la lectura de 1200 km. La lista excluyó un vehículo sin asignación de su empresa y otro de una empresa distinta.
- Con la app en segundo plano, se revocó la asignación mediante la API. Al volver a primer plano, el vehículo desapareció y se mostró la lista vacía sin tocar **Actualizar**.
- Al detener la API, **Actualizar** mostró el error de conexión. Después de volver a iniciar la API y restaurar la asignación sintética, **Reintentar** recuperó la lista y retiró el error.
