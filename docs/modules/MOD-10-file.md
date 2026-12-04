# MOD-10 Archivos privados (FILE)

## Reglas y alcance
Comprobantes opcionales y documentos vehiculares; archivos en volumen persistente, API autenticada, MIME real, tamaño 10 MB propuesto, UUID/checksum, upload independiente idempotente, asociación autorizada; backups y limpieza de huérfanos.

## Criterios de aceptación
Rechazar traversal, tipo/tamaño inválido y acceso cruzado; reintentar upload sin duplicar; restaurar archivo con metadatos.

## Contratos y dependencias
Consultar docs/data-model.md, docs/api/contracts.md y docs/roadmap.md. Toda operación respeta empresa, rol y auditoría según AGENTS.md. Pruebas unitarias, integración y UI según superficie aplicable.
