# Contratos REST preliminares
Base /api/v1; JSON, UUID, dinero string decimal, fechas YYYY-MM-DD y timestamps ISO8601 con offset. Bearer access; refresh según cliente. No aceptar company_id como autorización. Listados con cursor/limit (máx 100 propuesto), filtros permitidos; respuesta {data, nextCursor}; errores {code,message,details,requestId}. 400 esquema, 401 sesión, 403 permiso, 404 recurso fuera de alcance, 409 conflicto/idempotencia, 422 negocio, 429 límite.

| Método y ruta | Uso |
|---|---|
| POST /auth/login, /auth/refresh, /auth/logout | sesión |
| POST /auth/password/forgot, /auth/password/reset | recuperación |
| GET /auth/me, /auth/sessions | perfil/sesiones |
| DELETE /auth/sessions/:id | revocar |
| GET/POST /users, PATCH /users/:id | admin |
| GET/POST /roles, PATCH /roles/:id | permisos |
| GET/POST /vehicles, GET/PATCH /vehicles/:id | vehículos |
| GET/POST /vehicles/:id/assignments | asignaciones |
| DELETE /vehicles/:id/assignments/:userId | revocar asignación |
| GET/POST /vehicles/:id/odometer, /vehicles/:id/documents | historial/documentos |
| GET/POST /catalogs/:catalog, PATCH /catalogs/:catalog/:id | allowlist de catálogos |
| GET/PATCH /settings/company | configuración |
| GET/POST /movements, GET/PATCH /movements/:id | registro central con detalle opcional |
| POST /movements/:id/void | motivo y expectedVersion |
| GET /fuel-records, /part-purchases | proyecciones financieras |
| POST /sync/push, GET /sync/pull | outbox y cambios |
| POST /movements/:id/attachments | multipart privado, attachmentId estable |
| GET /attachments/:id/content | descarga autorizada |
| POST /imports/movements/preview | multipart .xlsx |
| GET /imports/:id | resultado validación |
| POST /imports/:id/commit | lote validado e idempotente |
| GET /reports/:report | allowlist de reportes, filtros |
| GET /reports/:report/export?format=xlsx | xlsx/pdf |
| GET /audit | consulta autorizada |

## Crear movimiento
```json
{"id":"<uuid>","type":"EXPENSE","vehicleId":"<uuid>","categoryId":"<uuid>","paymentMethodId":"<uuid>","amount":"68.25","operationDate":"2026-12-04","occurredAt":"2026-12-04T07:30:00-04:00","fuel":{"fuelTypeId":"<uuid>","quantity":"25.0000","unitPrice":"2.7300","odometerKm":15000,"fullTank":false}}
```
Ejemplo ficticio. Para ingreso usar incomeMode SERVICE/DAILY; para repuestos usar items con name, quantity, unitPrice. Servidor valida total, tipo, asignación, categoría y escala. Respuesta 201 incluye id/version/status y timestamps. PATCH exige expectedVersion y reason; 409 incluye versión actual autorizada. No DELETE financiero.

## Sync
POST /sync/push recibe operations [{operationId,entityId,action:"CREATE_MOVEMENT",payload}]; cada operación transaccional independiente, devuelve [{operationId,status:"APPLIED"|"REPLAYED"|"REJECTED"|"RETRY",entityId,version,error?}]. Mismo ID con payload diferente -> conflicto. Límite inicial 50 operaciones. Pull con cursor opaco devuelve cambios autorizados y nextCursor/hasMore; resetRequired para cursor inválido o cambio de permisos, snapshot filtrado. Revocación de asignaciones elimina caché visible, conserva cola rechazada protegida. No enviar datos de otra empresa ni cambios no autorizados. Idempotencia también en creación online e importación.

OpenAPI ejecutable se genera y valida en TASK-001 y tareas de cada módulo; este documento define el contrato lógico, no promete endpoints ya existentes.
