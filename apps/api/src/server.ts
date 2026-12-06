import { isAbsolute } from 'node:path';
import { createApp } from './app.js';
import { createDatabase } from './infrastructure/database.js';
import { createAuthService } from './modules/auth/auth-service.js';
import { createCatalogService } from './modules/catalogs/catalog-service.js';
import { createPrivateStorage } from './modules/files/private-storage.js';
import { createVehicleFiles } from './modules/vehicles/vehicle-files.js';
import { createVehicleService } from './modules/vehicles/vehicle-service.js';
import { createSyncService } from './modules/sync/sync-service.js';
import { createMovementService } from './modules/movements/movement-service.js';
import { createMovementAttachments } from './modules/movements/movement-attachments.js';

const host = process.env.API_HOST ?? '127.0.0.1';
const port = Number(process.env.API_PORT ?? '3000');
const syncCursorSecret = process.env.SYNC_CURSOR_SECRET?.trim() || undefined;

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('API_PORT debe ser un entero entre 1 y 65535.');
}
if (syncCursorSecret && Buffer.byteLength(syncCursorSecret) < 32) {
  throw new Error('SYNC_CURSOR_SECRET debe contener al menos 32 bytes aleatorios.');
}

const databaseUrl = process.env.DATABASE_URL;
const database = databaseUrl ? createDatabase(databaseUrl) : undefined;
const origins = new Set((process.env.WEB_ALLOWED_ORIGINS ?? '').split(',').map((value) => value.trim()).filter(Boolean));
const fileRoot = process.env.FILE_STORAGE_DIR?.trim();
if (fileRoot && !isAbsolute(fileRoot)) throw new Error('FILE_STORAGE_DIR debe ser una ruta absoluta al volumen privado.');
const privateStorage = fileRoot ? createPrivateStorage(fileRoot) : undefined;

const catalogs = database ? createCatalogService(database) : undefined;
const vehicles = database ? createVehicleService(database) : undefined;
const movements = database ? createMovementService(database) : undefined;
const sync = database && catalogs && vehicles && movements
  ? createSyncService(database, catalogs, vehicles, {
    CREATE_MOVEMENT: (tx, actor, operation, requestId) => movements.createFromSync(tx, actor, operation, requestId),
  }, syncCursorSecret, movements)
  : undefined;

const auth = database && catalogs && vehicles && movements ? {
  service: createAuthService(database),
  catalogs,
  vehicles,
  movements,
  vehicleFiles: privateStorage ? createVehicleFiles(database, privateStorage) : undefined,
  movementAttachments: privateStorage ? createMovementAttachments(database, privateStorage) : undefined,
  sync,
  origins,
} : undefined;
const app = createApp(database && (() => database.$queryRaw`SELECT 1`), auth);

app.listen(port, host, () => {
  console.info(`API disponible en http://${host}:${port}`);
});
