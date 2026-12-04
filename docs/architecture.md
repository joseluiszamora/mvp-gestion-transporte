# Arquitectura
Monolito modular REST /api/v1. Web React/Vite/Tailwind/shadcn, móvil Flutter Android/BLoC, SQLite Drift con repositorios locales y outbox, API Express TS y Prisma/PostgreSQL. Contratos OpenAPI independientes de los modelos Prisma. Una DB central es fuente de verdad; cliente móvil muestra copia local con fecha de actualización.

## Estructura del monorepo
```
apps/api/src/modules/{auth,vehicles,finance,fuel,parts,catalogs,sync,reports,audit,files,imports}
apps/api/prisma/
apps/admin/src/{features,components,lib}
apps/mobile/lib/{core,features}
packages/contracts/
packages/shared/
infra/{docker,nginx,scripts}/
docs/{modules,tasks,api}/
```
npm workspaces para TS; Flutter con pubspec propio. CI separado por paths, PostgreSQL de prueba aislado. PostgreSQL local en Docker; Neon producción con TLS, credenciales separadas para runtime/migraciones y conexión adecuada para cada uso. Las versiones y los comandos de arranque están en el [README](../README.md). Los directorios de módulos y el esquema Prisma se incorporan en sus tareas correspondientes.

## Tenencia y seguridad
Una empresa inicial, membresías por empresa y roles; sesión fija empresa activa. Filtros obligatorios por company_id y pertenencia de recursos relacionados, FK compuestas donde corresponda. RBAC servidor con asignación vehicular vigente; pruebas negativas por tenant. No UI de multiempresa v1. Web cookie de refresh segura y protección CSRF, access en memoria; móvil secure storage, refresh rotativo y revocación. Contraseñas con hash Argon2id y límites de solicitudes. Los administradores con permiso pueden cambiar contraseñas de usuarios de su empresa y revocar sus sesiones. El cambio se registra en auditoría. No secrets en logs. HTTPS, CORS allowlist y validación de esquema.

## Offline
Guardar movimiento y outbox atómicamente en SQLite; UUID de movimiento y operación persistentes. Enviar por orden de dependencia; reintentos con backoff/jitter y distinguir errores de red/5xx de rechazo permanente. Si respuesta se pierde, repetir mismo ID y payload; backend retorna resultado previo. No editar payload de una operación ya enviada de resultado incierto: reconciliar primero. Actualizar catálogos/asignaciones con cursor opaco y tombstones; usar snapshot si cursor expira. No sobrescribir pendientes al descargar. Acceso local 7 días desde validación online, proteger ante retroceso del reloj en lo posible; exigir online si reloj inconsistente. Aislar datos por cuenta/empresa, cifrar almacenamiento local sensible y proteger claves. No borrar pendientes en logout; permitir recuperar con misma cuenta autorizada. Adjuntos se cargan después de confirmar movimiento, con IDs estables. Rechazo por permisos/vehículo inactivo se muestra y conserva, sin bypass. Sincronizar en foreground, reconexión y manual; background Android solo best effort.

## Archivos
Directorio persistente fuera del webroot, nombres UUID, acceso mediante API autorizada, validación MIME real/extensión/tamaño, impedir traversal, checksum, escritura temporal y rename atómico; limpieza de huérfanos con periodo de gracia. No servir estáticamente por URL pública. Backup consistente de DB y volumen, prueba de restauración. Neon no almacena estos archivos. VPS/hosting aún no elegido; evitar disco efímero.

## Observabilidad
Logs estructurados sin secretos, request_id, métricas de errores, latencia, cola y espacio de disco; endpoints liveness/readiness sin exponer datos. Auditoría transaccional. UTC para instantes, America/La_Paz para fecha de negocio. Configuración por entorno.
