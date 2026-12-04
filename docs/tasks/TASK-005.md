# TASK-005 — Catálogos y configuración

Estado: validada en desarrollo

Dependencias: TASK-003

## Implementación

- Siete catálogos para categorías financieras, métodos de pago, unidades, combustibles, tipos de vehículo, tipos de documento y proveedores.
- Alta, edición, baja lógica y reactivación en el panel **Mi perfil → Catálogos y configuración**, con el permiso `catalogs.manage`. El mismo panel edita la identidad y el contacto de la empresa.
- Las categorías validan la empresa, el tipo, la ascendencia y la ausencia de ciclos. Las unidades activas en uso y las categorías con subcategorías activas bloquean su desactivación. Los registros inactivos siguen consultables por ID.
- El seed local es repetible y conserva cambios de nombre o estado. Incluye 17 categorías, 5 métodos de pago y las unidades litro, unidad y kilogramo.
- La descarga autenticada de catálogos activos queda disponible para TASK-008. La caché y la sincronización móvil se incorporan en esa tarea.

## Validación

La migración `20261204190000_catalogs` se aplicó en las bases locales `transporte_test` y `transporte_dev`. Dos corridas del seed en `transporte_dev` dejaron 17 categorías, 5 métodos de pago y 3 unidades. Se comprobó que el administrador existente recibió `catalogs.manage` y que la API compilada pudo consultar la configuración y la instantánea de catálogos.

Pasaron lint, comprobación de tipos, compilación de API y web, las pruebas HTTP de OpenAPI y las integraciones de autenticación, tenencia y catálogos.

Para repetir, aplica las migraciones a la base temporal `transporte_test` y ejecuta `npm run test:catalogs -w @transporte/api` con `TENANCY_TEST_DATABASE_URL` configurada. La integración comprueba permisos, aislamiento, jerarquías concurrentes, baja lógica, paginación, seed y configuración.

En Chromium Headless con Playwright se verificó el alta, la edición, la baja lógica y la consulta de registros inactivos desde el panel. La configuración se guardó y se volvió a leer al recargar. No se observó desbordamiento horizontal a 375 px. Una cuenta sin permiso quedó sin acceso a las opciones administrativas. El recorrido usó una copia aislada de la base local.

Se aplicó `20261204190000_catalogs` en Neon y se confirmó en modo lectura que el historial registró la migración y que el pool accede a las tablas de catálogos y configuración. La sincronización de catálogos en Android corresponde a TASK-008.
