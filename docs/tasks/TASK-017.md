# TASK-017 — Preparación producción
Estado: en validación (infraestructura web/API/Neon/Blob desplegada y verificada; pendiente firma de APK release con keystore custodiado y aprobación final de salida a producción)
Dependencias: 016

## Objetivo y entregables
- Topología de producción activa: Admin Web en Vercel (`https://mvp-gestion-transporte.vercel.app`), API Express en Vercel (`https://mvp-gestion-transporte-api.vercel.app`, región `cle1`), Neon PostgreSQL (`us-east-2`, 14/14 migraciones aplicadas) y Vercel Blob privado (`mvp-gestion-transporte-files`, `access: private`, `cle1`).
- Respaldos de Neon verificados con SHA-256 (`neondb-before-task012`, `neondb-before-task013`, `neondb-before-task014`) y restauración aislada probada en PostgreSQL 18.
- Runbook operativo documentado en `docs/deployment.md` (respaldo, restauración, migraciones, rollback instantáneo en Vercel y smoke tests).

## Criterios de aceptación
- Smoke tests en producción en verde: `GET /api/v1/health` (`200`), `GET /api/v1/ready` (`200`), login/refresh/logout web con cookie `SameSite=Strict` verificados.
- Pendiente de acción/custodia humana para cierre definitivo: generación de keystore privado y firma del APK Android release apuntando a `https://mvp-gestion-transporte-api.vercel.app/api/v1`, cambio de contraseña inicial del administrador y aprobación humana de puesta en marcha.
