import { isAbsolute } from 'node:path';
import { createApp } from './create-app.js';
import { createDatabase } from './infrastructure/database.js';
import { createAuthService } from './modules/auth/auth-service.js';
import { createCatalogService } from './modules/catalogs/catalog-service.js';
import { createPrivateStorage, createVercelBlobStorage } from './modules/files/private-storage.js';
import type { PrivateStorage } from './modules/files/private-storage.js';
import { createVehicleFiles } from './modules/vehicles/vehicle-files.js';
import { createVehicleService } from './modules/vehicles/vehicle-service.js';
import { createSyncService } from './modules/sync/sync-service.js';
import { createMovementService } from './modules/movements/movement-service.js';
import { createMovementAttachments } from './modules/movements/movement-attachments.js';
import { createImportService } from './modules/imports/import-service.js';
import { createReportService } from './modules/reports/report-service.js';
import { createAuditService } from './modules/audit/audit-service.js';
import { createMaintenanceService } from './modules/maintenance/maintenance-service.js';

function resolvePrivateStorage(env: NodeJS.ProcessEnv): PrivateStorage | undefined {
  const fileRoot = env.FILE_STORAGE_DIR?.trim();
  if (fileRoot) {
    if (!isAbsolute(fileRoot)) {
      throw new Error('FILE_STORAGE_DIR debe ser una ruta absoluta al volumen privado.');
    }
    return createPrivateStorage(fileRoot);
  }

  const blobToken = env.BLOB_READ_WRITE_TOKEN?.trim() || undefined;
  const blobStoreId = env.BLOB_STORE_ID?.trim() || undefined;
  if (blobToken || blobStoreId) {
    return createVercelBlobStorage({
      token: blobToken,
      storeId: blobStoreId,
      prefix: env.BLOB_STORAGE_PREFIX?.trim() || undefined,
    });
  }

  return undefined;
}

export function createRuntimeApp(env: NodeJS.ProcessEnv = process.env) {
  const syncCursorSecret = env.SYNC_CURSOR_SECRET?.trim() || undefined;
  if (syncCursorSecret && Buffer.byteLength(syncCursorSecret) < 32) {
    throw new Error('SYNC_CURSOR_SECRET debe contener al menos 32 bytes aleatorios.');
  }

  const databaseUrl = env.DATABASE_URL?.trim();
  const database = databaseUrl ? createDatabase(databaseUrl) : undefined;
  const origins = new Set(
    (env.WEB_ALLOWED_ORIGINS ?? '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  );
  const privateStorage = resolvePrivateStorage(env);

  const catalogs = database ? createCatalogService(database) : undefined;
  const vehicles = database ? createVehicleService(database) : undefined;
  const movements = database ? createMovementService(database, privateStorage) : undefined;
  const sync = database && catalogs && vehicles && movements
    ? createSyncService(database, catalogs, vehicles, {
      CREATE_MOVEMENT: (tx, actor, operation, requestId) => movements.createFromSync(tx, actor, operation, requestId),
    }, syncCursorSecret, movements)
    : undefined;

  const auth = database && catalogs && vehicles && movements ? {
    service: createAuthService(database),
    database,
    catalogs,
    vehicles,
    movements,
    vehicleFiles: privateStorage ? createVehicleFiles(database, privateStorage) : undefined,
    movementAttachments: privateStorage ? createMovementAttachments(database, privateStorage) : undefined,
    imports: createImportService(database),
    reports: createReportService(database),
    audit: createAuditService(database),
    maintenance: createMaintenanceService(database),
    sync,
    origins,
  } : undefined;

  const app = createApp(database && (() => database.$queryRaw`SELECT 1`), auth);
  if (env.VERCEL === '1' || env.TRUST_PROXY === '1') {
    app.set('trust proxy', 1);
  }
  return app;
}
