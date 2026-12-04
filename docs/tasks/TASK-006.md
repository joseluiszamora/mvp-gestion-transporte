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

La migración aplicada en Neon en este turno corresponde a TASK-005. Queda pendiente la prueba funcional de esta pantalla nueva en dispositivo Android.
