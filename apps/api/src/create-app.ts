import openapi from '@transporte/contracts/openapi.json' with { type: 'json' };
import express from 'express';
import { createAuthRouter, createRolesRouter, createUsersRouter } from './modules/auth/auth-router.js';
import type { AuthService } from './modules/auth/auth-service.js';
import { createCatalogRouter, createCompanySettingsRouter } from './modules/catalogs/catalog-router.js';
import type { CatalogService } from './modules/catalogs/catalog-service.js';
import { createVehicleRouter } from './modules/vehicles/vehicle-router.js';
import type { VehicleService } from './modules/vehicles/vehicle-service.js';
import type { VehicleFiles } from './modules/vehicles/vehicle-files.js';
import { createSyncRouter } from './modules/sync/sync-router.js';
import type { SyncService } from './modules/sync/sync-service.js';
import { createMovementRouter } from './modules/movements/movement-router.js';
import { createMovementAttachmentRouter } from './modules/movements/movement-attachment-router.js';
import type { MovementAttachments } from './modules/movements/movement-attachments.js';
import type { MovementService } from './modules/movements/movement-service.js';
import { createFuelRouter } from './modules/fuel/fuel-router.js';
import { createImportRouter } from './modules/imports/import-router.js';
import type { ImportService } from './modules/imports/import-service.js';
import { createReportRouter } from './modules/reports/report-router.js';
import type { ReportService } from './modules/reports/report-service.js';
import { createAuditRouter } from './modules/audit/audit-router.js';
import type { AuditService } from './modules/audit/audit-service.js';
import { createMaintenanceRouter } from './modules/maintenance/maintenance-router.js';
import type { MaintenanceService } from './modules/maintenance/maintenance-service.js';
import type { PrismaClient } from './generated/prisma/client.js';
import { createThemeRouter } from './modules/themes/theme-router.js';
import { createTripRouter } from './modules/trips/trip-router.js';

export type AuthOptions = {
  service: AuthService;
  database?: PrismaClient;
  origins: ReadonlySet<string>;
  catalogs?: CatalogService;
  vehicles?: VehicleService;
  vehicleFiles?: VehicleFiles;
  sync?: SyncService;
  movements?: MovementService;
  movementAttachments?: MovementAttachments;
  imports?: ImportService;
  reports?: ReportService;
  audit?: AuditService;
  maintenance?: MaintenanceService;
};

export function createApp(checkDatabase?: () => Promise<unknown>, auth?: AuthOptions) {
  const app = express();
  app.disable('x-powered-by');
  app.use((_request, response, next) => {
    response.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    next();
  });

  app.get('/api/v1/health', (_request, response) => {
    response.json({ status: 'ok' });
  });

  app.get('/api/v1/ready', async (_request, response) => {
    response.set('Cache-Control', 'no-store');
    if (checkDatabase) {
      try {
        await checkDatabase();
        response.json({ status: 'ready' });
        return;
      } catch {
        // Keep database errors and connection details out of the HTTP response.
      }
    }
    response.status(503).json({ status: 'unavailable' });
  });

  app.get('/api/v1/openapi.json', (_request, response) => {
    response.json(openapi);
  });

  if (auth) {
    app.use('/api/v1/auth', createAuthRouter(auth.service, auth.origins));
    app.use('/api/v1/roles', createRolesRouter(auth.service, auth.origins));
    app.use('/api/v1/users', createUsersRouter(auth.service, auth.origins));
    if (auth.database) {
      app.use('/api/v1/themes', createThemeRouter(auth.service, auth.database, auth.origins));
      app.use('/api/v1/trips', createTripRouter(auth.service, auth.database, auth.origins));
    }
    if (auth.vehicles) app.use('/api/v1/vehicles', createVehicleRouter(auth.service, auth.vehicles, auth.origins, auth.vehicleFiles));
    if (auth.sync) app.use('/api/v1/sync', createSyncRouter(auth.service, auth.sync, auth.origins));
    if (auth.movements) {
      app.use('/api/v1/movements', createMovementRouter(auth.service, auth.movements, auth.origins, auth.movementAttachments));
      app.use('/api/v1/fuel-records', createFuelRouter(auth.service, auth.movements, auth.origins));
    }
    if (auth.movementAttachments) {
      app.use('/api/v1/attachments', createMovementAttachmentRouter(auth.service, auth.movementAttachments, auth.origins));
    }
    if (auth.catalogs) {
      app.use('/api/v1/catalogs', createCatalogRouter(auth.service, auth.catalogs, auth.origins));
      app.use('/api/v1/settings', createCompanySettingsRouter(auth.service, auth.catalogs, auth.origins));
    }
    if (auth.imports) {
      app.use('/api/v1/imports', createImportRouter(auth.service, auth.imports, auth.origins));
    }
    if (auth.reports) {
      app.use('/api/v1/reports', createReportRouter(auth.service, auth.reports, auth.origins));
    }
    if (auth.audit) {
      app.use('/api/v1/audit-logs', createAuditRouter(auth.service, auth.audit, auth.origins));
    }
    if (auth.maintenance) {
      app.use('/api/v1/maintenance', createMaintenanceRouter(auth.service, auth.maintenance, auth.origins));
    }
  }

  return app;
}
