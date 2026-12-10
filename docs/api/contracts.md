# Contratos REST preliminares
Base /api/v1; JSON, UUID, dinero string decimal, fechas YYYY-MM-DD y timestamps ISO8601 con offset. Bearer access; refresh según cliente. No aceptar company_id como autorización. Listados con cursor/limit (máx 100 propuesto), filtros permitidos; respuesta {data, nextCursor}; errores {code,message,details,requestId}. 400 esquema, 401 sesión, 403 permiso, 404 recurso fuera de alcance, 409 conflicto/idempotencia, 422 negocio, 429 límite.

| Método y ruta | Uso |
|---|---|
| POST /auth/login, /auth/refresh, /auth/logout | sesión |
| GET /auth/me, /auth/sessions | perfil/sesiones |
| DELETE /auth/sessions/:id | revocar |
| GET /users, PATCH /users/:id/password | consultar usuarios y cambiar contraseñas con permiso administrativo |
| POST /users, PATCH /users/:id | gestión general de usuarios prevista |
| GET/POST /roles, PATCH /roles/:id | permisos |
| GET/POST /vehicles, GET/PATCH /vehicles/:id | vehículos |
| GET/POST /vehicles/:id/assignments | asignaciones |
| DELETE /vehicles/:id/assignments/:userId | revocar asignación |
| GET/POST /vehicles/:id/odometer, /vehicles/:id/documents | historial/documentos |
| GET/POST /vehicles/:id/documents/:documentId/content | descarga/carga de un archivo privado del documento |
| GET/POST /vehicles/:id/photo | descarga/carga de la foto privada del vehículo |
| GET/POST /catalogs/:catalog, PATCH /catalogs/:catalog/:id | allowlist de catálogos |
| GET/PATCH /settings/company | configuración |
| GET/POST /movements, GET/PATCH /movements/:id | registro central con detalle opcional |
| POST /movements/:id/void | motivo y expectedVersion |
| GET /fuel-records, /part-purchases | proyecciones financieras |
| POST /sync/push, GET /sync/pull | outbox y cambios |
| POST /sync/devices | registrar instalación móvil de la sesión |
| POST /movements/:id/attachments | archivo binario privado, encabezado `X-Attachment-Id` UUID estable |
| GET /attachments/:id/content | descarga autorizada |
| POST /imports/movements/preview | multipart .xlsx |
| GET /imports/:id | resultado validación |
| POST /imports/:id/commit | lote validado e idempotente |
| GET /reports/:report | allowlist de reportes, filtros |
| GET /reports/:report/export?format=xlsx | xlsx/pdf |
| GET /audit | consulta autorizada |

## Crear movimiento
```json
{"id":"<uuid>","type":"EXPENSE","vehicleId":"<uuid>","categoryId":"<uuid>","paymentMethodId":"<uuid>","amount":"68.25","description":"Gasto general","operationDate":"2026-12-04","occurredAt":"2026-12-04T07:30:00-04:00"}
```
Ejemplo ficticio. `amount` debe ser string decimal positivo de hasta 12 enteros y 2 decimales; no se aceptan JSON numbers. Para un ingreso se requiere `incomeMode` (`SERVICE` o `DAILY`) y `vehicleId`. Las categorías, métodos de pago y vehículos deben pertenecer a la empresa activa. Un conductor solo puede registrar movimientos propios para vehículos con asignación vigente. Categorías `FUEL` y `PART` devuelven 422 hasta que TASK-012 y TASK-013 incorporen sus detalles atómicos.

`POST /movements` toma el ID UUID estable del cliente como clave de reintento. Mismo actor, ID y contenido devuelve 200 con el registro original; reutilizar ese ID con otros datos devuelve 409. El primer registro devuelve 201 y `version: 1`.

`GET /movements` admite `type`, `status`, `from`, `to`, `vehicleId`, `categoryId`, `paymentMethodId`, `limit` y `cursor`; por defecto excluye anulados. `movements.read_all` consulta la empresa. `movements.read_own` limita al actor y sus vehículos asignados vigentes.

`PATCH /movements/{id}` requiere permiso `movements.manage`, `expectedVersion` y `reason`. Cada corrección incrementa la versión y guarda before/after en auditoría. `POST /movements/{id}/void` recibe `expectedVersion` y `reason`, conserva el registro como `VOIDED` y lo excluye de la consulta predeterminada. Una versión obsoleta devuelve 409 con la versión y el estado actuales.

Las respuestas de movimientos incluyen `attachments` con metadatos. `POST /movements/{id}/attachments` envía el archivo sin compresión HTTP y `X-Attachment-Id` con UUID estable. Se admiten PDF, JPEG, PNG y WebP hasta 4 MiB. El autor puede adjuntar a sus movimientos mientras conserva la asignación vigente; `movements.manage` habilita adjuntar a movimientos de la empresa. El mismo ID y contenido devuelve 200; contenido diferente devuelve 409. `GET /attachments/{id}/content` vuelve a comprobar el alcance de lectura del movimiento y verifica SHA-256 antes de descargar el contenido privado.

Los ingresos `SERVICE` se pueden registrar varias veces por vehículo y fecha. Un ingreso `DAILY` no se puede combinar con servicios activos de ese vehículo y fecha; solo puede existir un `DAILY` activo. La validación se serializa por empresa dentro de una transacción. No DELETE financiero.

## Sync
`POST /sync/devices` recibe `{installationId}` con UUID estable de esta instalación. La empresa y el usuario se resuelven desde la sesión. Repetirlo actualiza `lastSeenAt` del mismo dispositivo.

`GET /sync/pull?cursor=...` devuelve un snapshot autorizado cuando falta el cursor, su firma ya no es válida o cambiaron los permisos o vehículos asignados. El cursor opaco firmado queda ligado a empresa, usuario y alcance. En los demás casos devuelve cambios ordenados, `cursor` y `hasMore`. Las páginas contienen hasta 100 cambios. El snapshot incluye `financialMovements` solo con `movements.read_all` o `movements.read_own`; los cambios incrementales usan `entityType: "financial-movements"` y aplican la misma autorización por empresa, usuario y asignación. Crear, corregir o anular un movimiento registra su cambio en la misma transacción financiera.

`POST /sync/push` recibe `operations[{operationId,entityId,action:"CREATE_MOVEMENT",payload}]`, con un máximo de 50. Cada operación se procesa en una transacción independiente y guarda el resultado con una clave única por empresa, actor e ID de operación. Repetir los mismos datos devuelve `REPLAYED`; reutilizar el ID con otro payload devuelve `CONFLICT`. Si el manejador de la operación aún no está disponible, devuelve `RETRY` sin consumir el ID. `CREATE_MOVEMENT` aplica las mismas reglas de permiso, referencia e idempotencia del alta en línea. Un rechazo definitivo queda guardado y la cola del dispositivo no se descarta. No aceptar `company_id` del cliente como autorización.

La API publica el [contrato OpenAPI base](../../packages/contracts/openapi.json) en `GET /api/v1/openapi.json`.

`GET /api/v1/health` devuelve `200` con `{"status":"ok"}` cuando responde el proceso HTTP.

`GET /api/v1/ready` devuelve `200` con `{"status":"ready"}` si la API puede consultar PostgreSQL y `503` con `{"status":"unavailable"}` en caso contrario. Los endpoints de negocio de la tabla corresponden a las tareas de cada módulo.

## Autenticación implementada

| Ruta | Solicitud y respuesta |
|---|---|
| `POST /auth/login` | JSON con `email`, `password` y `client` igual a `web` o `mobile`. Devuelve access y vencimientos. |
| `POST /auth/refresh` | Web envía `{"client":"web"}`; móvil agrega `refreshToken` al cuerpo. Devuelve la nueva generación de tokens. |
| `POST /auth/logout` | Misma entrada que refresh. Revoca la familia y devuelve 204. |
| `GET /auth/me` | Bearer access. Devuelve usuario, empresa, roles y permisos efectivos. |
| `GET /auth/sessions` | Bearer access. Hasta 100 familias activas de la sesión actual, con `id` estable y marca `current`. |
| `DELETE /auth/sessions/{id}` | Bearer access. Revoca una familia propia y devuelve 204. Los IDs fuera del alcance devuelven 404. |
| `GET /users` | Bearer access y permiso `users.password.reset`. Pagina los usuarios activos de la empresa con `cursor` y `limit`. |
| `PATCH /users/{id}/password` | Bearer access, permiso `users.password.reset`, origen web autorizado y `X-CSRF-Protection: 1`. Recibe `password` de 12 a 128 caracteres. Devuelve 204 tras cambiarla y revocar las sesiones. |
| `GET /roles` | Bearer access y permiso `roles.read`. Listado de la empresa activa con `cursor` y `limit`. |

En web, login, refresh y logout requieren un `Origin` de la lista autorizada y `X-CSRF-Protection: 1`. Usar `credentials: 'include'` para recibir y enviar la cookie `Secure`, `HttpOnly` y `SameSite=Strict`. El access se mantiene en memoria. En móvil, el refresh se recibe en el cuerpo y debe almacenarse con el almacenamiento seguro de la plataforma en TASK-004.

El access dura hasta 15 minutos y la familia vence a los 30 días desde el login. La rotación invalida la generación anterior. Repetir un refresh consumido revoca la familia, por lo que el cliente debe serializar los refrescos.

El cambio de contraseña devuelve 404 para usuarios fuera del alcance y 409 para cuentas con membresías en varias empresas. Si el administrador cambia su propia contraseña, vuelve a iniciar sesión.

## Catálogos y configuración

Toda consulta usa el Bearer access y la empresa de la sesión. Los catálogos admitidos son `financial-categories`, `payment-methods`, `units`, `fuel-types`, `vehicle-types`, `document-types` y `suppliers`.

| Ruta | Comportamiento |
|---|---|
| `GET /catalogs` | Instantánea de los siete catálogos activos para sincronización posterior. Omite contactos de proveedores. |
| `GET /catalogs/{catalog}` | Página de registros activos con `cursor` y `limit`. El permiso `catalogs.manage` habilita `includeInactive=true`. |
| `GET /catalogs/{catalog}/{id}` | Registro de la empresa, incluso si está inactivo. El contacto de proveedor exige `catalogs.manage`. |
| `POST /catalogs/{catalog}` | Crea un registro. Requiere `catalogs.manage`. |
| `PATCH /catalogs/{catalog}/{id}` | Edita o cambia `active`. Requiere `catalogs.manage`. |
| `GET/PATCH /settings/company` | Consulta o edita nombre, razón social, NIT y contacto. Requiere `catalogs.manage`. La zona horaria se devuelve para consulta. |

Las escrituras web requieren origen permitido y `X-CSRF-Protection: 1`. La API rechaza campos ajenos al catálogo. Los combustibles requieren `unitId`. Las unidades requieren `code`. Las categorías requieren `type` al crearse y admiten `kind` y `parentId`. El tipo y la clase de una categoría se fijan al crearla. Las dependencias inválidas devuelven 422 y los nombres o códigos duplicados devuelven 409. Las bajas dejan el registro consultable por ID.

## Vehículos y asignaciones

- `GET /vehicles` admite paginación, búsqueda por placa o código y filtro por estado. `GET /vehicles/{id}` devuelve el detalle visible para la sesión. Un conductor con `vehicles.read_assigned` solo ve los vehículos de sus asignaciones vigentes. `vehicles.read_all` habilita la consulta de la flota de la empresa.
- `POST /vehicles` y `PATCH /vehicles/{id}` requieren `vehicles.manage`. El servidor normaliza placa y código, valida tipos y combustibles de la misma empresa y devuelve los importes y capacidades decimales como strings. Los estados se editan sin borrar el vehículo.
- `GET /vehicles/assignable-users` lista conductores activos de la empresa para el administrador de flota. `POST /vehicles/{id}/assignments` recibe `userId` y devuelve la asignación vigente si se repite. `DELETE /vehicles/{id}/assignments/{userId}` devuelve 204 y conserva el historial.
- `POST /vehicles/{id}/documents` recibe UUID `id`, `documentTypeId`, `number` y fechas opcionales `issuedOn` y `expiresOn`. `POST /vehicles/{id}/odometer` recibe UUID `id`, `km` entero y `occurredAt` con zona horaria. Repetir una operación con el mismo UUID y datos devuelve el registro existente. Cambiar datos para ese mismo UUID devuelve 409.
- `GET /vehicles/{id}/odometer` pagina del instante más reciente al más antiguo. Una lectura histórica debe respetar los kilometrajes inmediatamente anterior y posterior. `GET /vehicles/{id}/documents` se limita a quienes tienen permiso para consultar la flota completa.
- Las escrituras web requieren origen permitido y `X-CSRF-Protection: 1`.

## Archivos de documentos vehiculares

- `POST /vehicles/{id}/documents/{documentId}/content` requiere `vehicles.manage`, origen autorizado y `X-CSRF-Protection: 1`. Recibe el archivo binario de hasta 4 MiB sin compresión HTTP. Se admite PDF, JPEG, PNG y WebP. El servidor verifica el formato con las firmas del contenido y acepta `application/octet-stream` cuando el cliente desconoce el MIME.
- La primera carga devuelve `201` y `{id, mime, size}`. Repetir el contenido para el mismo documento devuelve `200` con los mismos metadatos. Un contenido distinto devuelve `409`. Un formato inválido devuelve `415` y un cuerpo demasiado grande devuelve `413`.
- `GET /vehicles/{id}/documents/{documentId}/content` requiere `vehicles.read_all` y valida empresa, vehículo y documento. Verifica SHA-256 antes de responder con descarga y `Cache-Control: no-store`. El listado de documentos incluye `attachment` con los metadatos públicos del archivo o `null`.

## Foto privada del vehículo

- `POST /vehicles/{id}/photo` requiere `vehicles.manage`, origen autorizado y `X-CSRF-Protection: 1`. Recibe una imagen JPEG, PNG o WebP de hasta 4 MiB. Devuelve `201` con `{id, mime, size}` en la primera carga, `200` al repetir los mismos bytes y `409` si el vehículo ya tiene una foto distinta.
- `GET /vehicles/{id}/photo` requiere acceso al vehículo de la empresa activa. Un conductor pierde acceso cuando se revoca su asignación. La ruta verifica SHA-256 y devuelve los bytes con `Cache-Control: no-store` y nombre de descarga generado por el servidor. El listado y detalle de vehículos incluyen `photo` con sus metadatos o `null`.

## Combustibles (TASK-012)

- Las categorías de egreso con `kind=FUEL` requieren `vehicleId` y el objeto `fuel: {fuelTypeId, quantity, unitPrice, odometerKm, fullTank?, station?}` en `POST /movements`, `PATCH /movements/{id}` y `POST /sync/push` (`CREATE_MOVEMENT`).
- `quantity` y `unitPrice` viajan como strings decimales positivos de hasta 4 decimales (`Decimal(14,4)`). El servidor exige `amount === round_half_up(quantity × unitPrice, 2)`, que `fuelTypeId` esté activo y habilitado para el vehículo en `vehicle_fuel_types`, y que `odometerKm` respete el orden cronológico frente a las lecturas vecinas.
- La creación registra el egreso, `fuel_records` y `vehicle_odometer_logs` (`source_movement_id`) en una sola transacción; la corrección versionada reemplaza la lectura mediante historial (`voided_at`) y la anulación revierte la lectura vigente sin borrar datos.
- `GET /fuel-records` proyecta cargas de combustible filtrables por `vehicleId`, `fuelTypeId`, `from`, `to`, `status` (por defecto `ACTIVE`), `cursor` y `limit`, respetando permisos y asignación. Devuelve `dualFuel`, `distanceKm` y `costPerKm` (solo cuando hay distancia positiva válida y el vehículo usa un único combustible).

## Repuestos (TASK-013)

- Las categorías de egreso con `kind=PART` requieren `items` (de 1 a 100 ítems) en `POST /movements`, `PATCH /movements/{id}` y `POST /sync/push` (`CREATE_MOVEMENT`), generando un único egreso con proveedor opcional (`supplierId`) y vehículo obligatorio si el rol es conductor o si algún ítem registra `installedOn` o `installationKm`.
- Cada ítem recibe `name`, `quantity` (`Decimal(14,4) > 0`), `unitPrice` (`Decimal(14,4) >= 0`), `subtotal` opcional (`Decimal(14,2)`, si se envía debe igualar `round_half_up(quantity × unitPrice, 2)`), `brand?`, `warrantyUntil?`, `installedOn?` e `installationKm?`. El servidor exige `amount === sum(item.subtotal)` y rechaza combinaciones con `fuel` o categorías distintas de `PART`.
- Los reintentos incluyen `items` en el hash de idempotencia (`200`/`REPLAYED` con contenido idéntico, `409`/`CONFLICT` si varía); `PATCH /movements/{id}` reemplaza los ítems atómicamente con auditoría `before`/`after` y `POST /movements/{id}/void` conserva los ítems históricos.
