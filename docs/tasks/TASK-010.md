# TASK-010 — Finanzas web
Estado: Validada en desarrollo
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
- Comprobación visual e interactiva en navegador (`http://localhost:5174` contra PostgreSQL 17 local aislado con cuentas sintéticas):
  - **Admin**: alta de egreso (`125.50 BOB`), rechazo visible de validación servidor (`HTTP 400` con `10.123` de 3 decimales), carga y descarga de comprobante privado PNG, ingreso `DAILY` (`350.00 BOB`) y conflicto servidor visible (`HTTP 409`) al intentar mezclar `SERVICE` en mismo vehículo/fecha, corrección versionada a `130.75 BOB` (versión 2) y anulación con motivo (versión 3) comprobando filtros `Activos`/`Anulados`.
  - **Conductor**: aislado a sus propios registros y al único vehículo asignado (`QA-101 · 1010QAA`), sin botones de corrección ni anulación.
  - **Consulta**: lectura de todos los movimientos activos sin acciones de alta, edición, anulación ni carga de comprobantes.
  - **Responsive y correcciones UI**: la prueba inicial a `375x812` detectó desbordamiento horizontal por falta de `min-w-0` en `.auth-card` y `.finance-panel`, así como estiramiento vertical del botón `Aplicar filtros` y persistencia de estado de anulación/adjunto pendiente al cambiar de movimiento. Tras corregirlo (`apps/admin/src/index.css` y `MovementPanel.tsx`), se revalidó `375x812` con cero desbordamiento horizontal a nivel de página (tabla desplazable dentro de `.finance-table-scroll`) y alineación correcta en `1280x900`.
  - **CI y scripts**: se añadió `test:sync` en `apps/api/package.json` y se incorporaron `test:sync` y `test:movements` en `.github/workflows/node.yml`. Tras los cambios finales pasaron `npm run lint`, `npm run typecheck`, `npm test` (3/3), `npm run build` y las seis suites de integración (8/8 pruebas).
