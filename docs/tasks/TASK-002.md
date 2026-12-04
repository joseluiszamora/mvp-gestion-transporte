# TASK-002 — Tenencia y esquema base

Estado: validada

Dependencias: TASK-001

## Implementación

- Prisma con una migración transaccional para `companies`, `users` y `company_users`. Los IDs son UUID, los instantes usan `TIMESTAMPTZ` y la membresía tiene una clave única por empresa y usuario.
- Seed local repetible de la empresa inicial. El registro se identifica por un UUID fijo. El aprovisionamiento de usuarios y sus credenciales corresponde a TASK-003.
- El middleware recibe un lector de sesiones validadas. Comprueba la misma pareja empresa y usuario en la base y entrega el contexto solo con membresía, empresa y usuario activos. La validación de tokens y la conexión del middleware a las rutas de negocio corresponden a TASK-003.
- Readiness HTTP para PostgreSQL con respuesta 503 cuando la consulta falla.

## Validación

La migración `20261204160000_tenancy_base` se aplicó en Neon sobre el esquema `public`, que no tenía tablas de aplicación. Prisma confirmó el historial al día. La API devolvió `200` en `/api/v1/ready` usando la conexión con pool y consultó las tres tablas. Las tablas de aplicación quedaron vacías en Neon. En PostgreSQL 14 aislado, se aplicó la migración a una base vacía, se ejecutó dos veces el seed y se confirmó una sola empresa. Pasó la prueba de aislamiento entre dos empresas sintéticas.

Para preparar la base aislada destinada a la prueba de integración, usar un proyecto Compose distinto con un puerto dedicado.

```bash
POSTGRES_DB=transporte_test POSTGRES_PORT=55432 docker compose \
  --project-name transporte-tenancy-test --env-file .env.example \
  -f infra/docker/compose.yaml up -d --wait

export DATABASE_URL=postgresql://transporte_dev:transporte_local_only@127.0.0.1:55432/transporte_test
export DATABASE_MIGRATION_URL="$DATABASE_URL"
export TENANCY_TEST_DATABASE_URL="$DATABASE_URL"
npm run db:migrate -w @transporte/api
npm run test:tenancy -w @transporte/api
```

La suite crea dos empresas y dos usuarios sintéticos, valida accesos autorizados y rechazados y elimina los registros que crea. Para verificar el seed, ejecutarlo dos veces con `NODE_ENV=test npm run db:seed -w @transporte/api` sobre la misma base después de la suite. Confirmar que hay exactamente una empresa y que conserva su UUID. En CI, la base `transporte_test` vive en el contenedor del job.
