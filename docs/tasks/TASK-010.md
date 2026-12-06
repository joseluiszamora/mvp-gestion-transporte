# TASK-010 — Finanzas web
Estado: En implementación
Dependencias: 009

## Objetivo y entregables
Listado, formularios ingreso/egreso, detalle, correcciones y anulaciones, filtros y comprobantes.

## Criterios de aceptación
Flujo completo web según rol; validación servidor visible.

## Validación y cierre
Ejecutar pruebas aplicables según AGENTS.md; agregar pruebas de regresión y documentar comandos/resultados. Actualizar roadmap y CHANGELOG. No cerrar si faltan criterios o hay bloqueo. PR con resumen, riesgos y evidencia.

## Avance
- La interfaz web de movimientos se conecta a los permisos `movements.read_all`, `movements.read_own`, `movements.create` y `movements.manage`, con listado, filtros, detalle, alta, corrección versionada, anulación y comprobantes.
- Se añadió la migración aditiva `20261205150000_financial_movement_attachments` y el API privado de comprobantes. La carga usa MIME detectado, UUID estable, límite de 10 MiB, checksum, auditoría y el almacenamiento privado ya configurado para archivos.
- Validación: lint, typecheck, build y `npm test` (3/3) pasaron. En PostgreSQL 17 local, las integraciones de tenencia, autenticación, catálogos, vehículos (3 pruebas), sincronización y movimientos/comprobantes pasaron (8 pruebas).
- Las diez migraciones se aplicaron a bases PostgreSQL locales aisladas para integración y datos sintéticos. Para Neon, se creó un respaldo privado de 102 KB, se restauró en PostgreSQL 18.6 y se aplicaron primero las dos migraciones financieras sobre la copia restaurada. El dump de Neon 18.7 contiene metadatos internos `pg_attver` (197 atributos) que se omitieron solo en el SQL de restauración local; el archivo original permaneció intacto.
- Neon recibió `20261205140000_financial_movements` y `20261205150000_financial_movement_attachments`; `prisma migrate status` confirmó las 10 migraciones aplicadas y ningún pendiente. La prueba financiera cubre UUID reintentable, MIME real, límite de 10 MiB, CORS, auditoría, checksum y acceso tras revocar una asignación.
- Queda pendiente la comprobación visual manual. La skill `computer-use` exige inicializar `node_repl`; el helper falló dos veces con `os error 3` incluso después de reset.
