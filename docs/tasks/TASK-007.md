# TASK-007 — Archivos privados
Estado: en implementación
Dependencias: 006

## Objetivo y entregables
Volumen persistente, validación, descarga autorizada, checksum, adjuntos vehículos y movimientos.

El alcance vehicular incluye un archivo opcional por documento y una foto privada por vehículo, con carga, descarga y vista de la foto en el panel web. La asociación de comprobantes financieros se completa con los movimientos de TASK-009. La validación física de la consulta Android de TASK-006 sigue registrada en esa tarea.

## Criterios de aceptación
Acceso cruzado/traversal rechazado; upload repetido no duplica; backup documentado.

## Validación y cierre

- Las seis migraciones se aplicaron a `transporte_test` en PostgreSQL 17. Pasaron lint, tipos, compilación y las ocho pruebas HTTP y de integración. La suite cubre límites de tamaño, UUID inválido, tipo declarado y contenido incoherentes, carga concurrente, rechazo de otra empresa y de un conductor, encabezados de descarga y rechazo de un archivo alterado.
- Con datos sintéticos, se restauró un dump de PostgreSQL junto con una copia del volumen. La API conectada a la base restaurada devolvió los mismos bytes a un usuario autorizado y respondió `404` a un usuario de otra empresa. El procedimiento está descrito en la [guía de despliegue](../deployment.md#archivos-privados).
- Con la migración `20261205010000_vehicle_photos`, se aplicaron siete migraciones en PostgreSQL 17. Pasaron lint, tipos, compilación y las nueve pruebas HTTP y de integración. La prueba de fotos cubre cargas concurrentes, rechazo de PDF, descargas autorizadas, aislamiento entre empresas y pérdida de acceso al revocar una asignación.
- En el panel local se cargó una foto sintética, se comprobó que la vista previa la renderizó y se adjuntó el PNG a un documento de prueba. El SHA-256 de la descarga del navegador coincidió con el archivo original. Una restauración aislada de PostgreSQL y del volumen devolvió los mismos bytes en ambas rutas privadas.
- El 5 de diciembre de 2026 se aplicaron a Neon las migraciones `20261204210000_vehicle_document_files` y `20261205010000_vehicle_photos`. Prisma confirmó siete migraciones aplicadas; las dos tablas y sus índices únicos se verificaron en PostgreSQL.
- Antes del cambio se guardó un dump de Neon en `<LOCALAPPDATA>/GestionTransporte/NeonBackups` y se restauró en una instancia PostgreSQL 18 aislada. La restauración verificó 24 tablas y las cinco migraciones previas. El archivo y su SHA-256 se conservan fuera del repositorio.
- Quedan pendientes los comprobantes vinculados a movimientos financieros.
