# Modelo de datos lógico
Todos los IDs UUID; timestamps timestamptz UTC; fechas operativas date. Campos comunes created_at/updated_at donde corresponda. Tablas de dominio con company_id obligatorio, salvo identidades globales. FK con restricción de borrado; índices por empresa y filtros. La migración de TASK-002 implementa `companies`, `users` y `company_users` en el [esquema Prisma](../apps/api/prisma/schema.prisma). TASK-003 añade sesiones, roles, permisos y la bitácora inicial. TASK-005 añade configuración y catálogos de empresa. TASK-006 implementa vehículos, combustibles de cada vehículo, asignaciones, lecturas y metadatos de documentos. TASK-008 añade dispositivos e infraestructura de cambios e idempotencia para sincronización. Las tablas de los demás módulos se incorporan en sus tareas correspondientes.

| Tabla | Campos principales (además de id) | Restricciones |
|---|---|---|
| companies | name, legal_name, nit, timezone, active | una activa inicialmente |
| company_settings | company_id, contact | company_id es la clave primaria; logo_attachment_id corresponde al módulo de archivos |
| users | email_normalized, password_hash, name, active | email unique |
| company_users | company_id, user_id, active | unique company/user e índice por user_id |
| roles | company_id, code, name | unique company/code |
| permissions | code, description | unique code |
| user_roles | company_id, user_id, role_id | unique triple; FK membresía |
| role_permissions | role_id, permission_id | unique pair |
| sessions | company_id, user_id, access_hash, access_expires_at, refresh_hash, family_id, client, expires_at, consumed_at, revoked_at | una generación vigente por familia; el reuso revoca la familia |
| password_reset_tokens | user_id, token_hash, expires_at, used_at | tabla histórica de la migración de autenticación; el flujo de esta versión no la usa |
| devices | company_id, user_id, installation_id, last_seen_at | unique company/user/installation |
| vehicle_types | company_id, name, active | unique company/name |
| vehicles | company_id, vehicle_type_id, code, plate, brand, model, year, color, chassis, engine, capacity_kg, purchased_on, purchase_amount, status, notes | unique company/plate y code |
| vehicle_users | company_id, vehicle_id, user_id, assigned_at, revoked_at | una asignación activa por pareja |
| fuel_types | company_id, name, unit_id, active | unique company/name |
| vehicle_fuel_types | company_id, vehicle_id, fuel_type_id | unique pareja |
| document_types | company_id, name, active | catálogo |
| vehicle_documents | company_id, vehicle_id, document_type_id, number, issued_on, expires_on | fechas coherentes |
| vehicle_document_files | company_id, document_id, mime, size, checksum, created_at | FK compuesta al documento de la misma empresa, un archivo opcional por documento, UUID como nombre físico y SHA-256 |
| vehicle_photos | company_id, vehicle_id, mime, size, checksum, created_at | FK compuesta al vehículo de la misma empresa, una foto opcional por vehículo, UUID como nombre físico y SHA-256 |
| vehicle_odometer_logs | company_id, vehicle_id, km, occurred_at, created_by, voided_at, source_movement_id? | km >=0; orden cronológico validado; índice único parcial activo por `(company_id, source_movement_id)` |
| financial_categories | company_id, type, parent_id, name, kind, active | parent mismo tipo/empresa, sin ciclos; kind GENERAL/FUEL/PART |
| payment_methods | company_id, name, active | catálogo |
| suppliers | company_id, name, contact, active | opcional |
| units_of_measure | company_id, code, name, active | catálogo |
| financial_movements | company_id, type, income_mode, vehicle_id?, category_id, payment_method_id, supplier_id?, amount, description?, reference?, operation_date, occurred_at?, status, created_by, updated_by?, voided_by?, voided_at?, void_reason?, version, creation_hash | amount >0; ACTIVE/VOIDED; mode SERVICE/DAILY solo ingreso; vehículo obligatorio para ingreso; referencias compuestas por empresa; ID estable e hash para reintentos |
| financial_movement_attachments | company_id, movement_id, created_by, mime, size, checksum, created_at | varios comprobantes privados por movimiento; FK compuesta a movimiento y membresía de la misma empresa; UUID estable, tamaño máximo 10 MiB y SHA-256 |
| financial_movement_items | company_id, movement_id, position, name, quantity, unit_price, subtotal, brand?, warranty_until?, installed_on?, installation_km? | FK compuesta a movimiento por empresa; único `(company_id, movement_id, position)`; qty >0, price >=0, suma subtotales redondeados = movimiento PART |
| fuel_records | company_id, movement_id, fuel_type_id, quantity, unit_price, odometer_km, full_tank, station? | unique movement_id; cantidad >0; combustible admitido; total coherente |
| attachments | company_id, movement_id?, vehicle_id?, storage_key, mime, size, checksum, created_by, status | propietario autorizado; exactamente un propietario lógico salvo logo de empresa |
| sync_operations | company_id, user_id, operation_id, payload_hash, result, received_at | unique company/user/operation_id |
| sync_changes | company_id, entity_type, entity_id, operation, audience_user_id?, created_at | eventos de snapshot/cambios incrementales; `financial-movements` se filtra por permisos de lectura y asignación vigentes |
| sync_changes | company_id, sequence, entity_type, entity_id, operation, version | cursor ordenado; cambios/tombstones transaccionales |
| import_batches | company_id, created_by, file_hash, status, row_count, committed_at | confirmación idempotente |
| import_rows | company_id, batch_id, row_number, normalized_payload, errors, movement_id? | unique batch/row |
| audit_logs | company_id, actor_id?, action, entity_type, entity_id, before?, after?, reason?, request_id, created_at | append-only, sin tokens ni contraseñas |

## Integridad y tipos
- amount y subtotal Decimal(14,2); quantity/unit_price Decimal(14,4); km entero no negativo; cálculos exactos half-up; valores fuera de escala rechazados o normalizados explícitamente.
- Movimiento y detalle FUEL/PART se crean/actualizan juntos, no registros financieros adicionales. Anulación excluye de reportes y revierte el efecto de kilometraje vinculado mediante historial, no borra datos.
- Kilometraje histórico: una lectura atrasada se valida contra lecturas anterior y posterior por fecha; no comparar solo con último valor. Correcciones auditadas. Kilometraje vigente derivado de última lectura válida cronológica.
- Ingresos DAILY y SERVICE no se mezclan por vehículo/fecha para transporte en v1; serializar validación en transacción para evitar carrera. Múltiples servicios permitidos; un consolidado diario activo por vehículo/fecha.
- Estados de negocio ACTIVE/VOIDED distintos de estado local de sincronización. Version inicia en 1, incremento en modificación/anulación; conflicto 409.
- Índices: movimientos(company_id,operation_date,status), (company_id,vehicle_id,operation_date), (company_id,category_id,operation_date), auditoría(company_id,created_at), cambios(company_id,sequence). Índice unique parcial para external_id no nulo por empresa/origen y asignaciones activas; revisar SQL de migración.
- Catálogos desactivados permanecen consultables históricamente; no permitir nuevas operaciones con elementos inactivos salvo importación histórica explícitamente validada por admin.
- TASK-009 implementa el movimiento común y categorías GENERAL. TASK-012 incorpora `fuel_records` (1:1 con `financial_movements`) y `vehicle_odometer_logs.source_movement_id` en una sola transacción. TASK-013 incorpora `financial_movement_items` (`20261209213000_financial_movement_items`) en la misma transacción financiera.
