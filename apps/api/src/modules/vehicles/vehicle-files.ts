import { createHash, randomUUID } from 'node:crypto';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { Actor } from '../auth/auth-service.js';
import type { PrivateStorage } from '../files/private-storage.js';
import { auditVehicle, fileSummary, forbiddenVehicle, lockCompany, missingVehicle, scopeVehicles, VehicleError } from './vehicle-repository.js';

export const maxFileSize = 4 * 1024 * 1024;
const extensions = new Map([
  ['application/pdf', 'pdf'], ['image/jpeg', 'jpg'], ['image/png', 'png'], ['image/webp', 'webp'],
]);
const checksum = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const missing = () => new VehicleError(404, 'VEHICLE_DOCUMENT_FILE_NOT_FOUND', 'Documento o archivo no encontrado.');
const unavailable = () => new VehicleError(503, 'VEHICLE_DOCUMENT_FILE_UNAVAILABLE', 'El almacenamiento de documentos no está disponible.');
const photoUnavailable = () => new VehicleError(503, 'VEHICLE_PHOTO_UNAVAILABLE', 'El almacenamiento de fotos no está disponible.');
type FileSummary = { id: string; mime: string; size: number };
type StoredFile = FileSummary & { checksum: string };
const storedView = { ...fileSummary, checksum: true } as const;

function detectMime(bytes: Buffer) {
  if (/^%PDF-[12]\.\d[\r\n]$/.test(bytes.toString('latin1', 0, 9)) &&
      /%%EOF[\r\n\t ]*$/.test(bytes.subarray(-1024).toString('latin1'))) return 'application/pdf';
  if (bytes.length >= 45 && bytes.subarray(0, 16).equals(Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex')) &&
      bytes.subarray(-12).equals(Buffer.from('0000000049454e44ae426082', 'hex'))) return 'image/png';
  if (bytes.length >= 6 && bytes.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex')) &&
      bytes.subarray(-2).equals(Buffer.from('ffd9', 'hex'))) return 'image/jpeg';
  if (bytes.length >= 20 && bytes.toString('latin1', 0, 4) === 'RIFF' && bytes.readUInt32LE(4) === bytes.length - 8 &&
      /^WEBPVP8[ LX]$/.test(bytes.toString('latin1', 8, 16))) return 'image/webp';
}

function prepareFile(bytes: unknown, declared: string, photo: boolean) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw photo
      ? new VehicleError(400, 'EMPTY_VEHICLE_PHOTO', 'Selecciona una foto para el vehículo.')
      : new VehicleError(400, 'EMPTY_VEHICLE_DOCUMENT_FILE', 'Selecciona un archivo para el documento.');
  }
  if (bytes.length > maxFileSize) {
    throw new VehicleError(413, 'VEHICLE_DOCUMENT_FILE_TOO_LARGE', 'El archivo supera los 4 MiB.');
  }
  const mime = detectMime(bytes);
  if (!mime || (photo && mime === 'application/pdf') || (declared && declared !== 'application/octet-stream' && declared !== mime)) {
    throw photo
      ? new VehicleError(415, 'INVALID_VEHICLE_PHOTO_TYPE', 'Selecciona una imagen JPEG, PNG o WebP válida.')
      : new VehicleError(415, 'INVALID_VEHICLE_DOCUMENT_FILE_TYPE', 'Selecciona un PDF o una imagen JPEG, PNG o WebP válida.');
  }
  return { bytes, mime, size: bytes.length, digest: checksum(bytes) };
}

async function publishFile(storage: PrivateStorage, companyId: string, input: ReturnType<typeof prepareFile>,
  existing: StoredFile | null, errors: { conflict: () => VehicleError; unavailable: () => VehicleError },
  save: (data: StoredFile) => Promise<FileSummary>) {
  const { bytes, mime, size, digest } = input;
  if (existing) {
    if (existing.checksum !== digest || existing.mime !== mime || existing.size !== size) throw errors.conflict();
    const stored = await storage.read(companyId, existing.id).catch(() => { throw errors.unavailable(); });
    if (!stored.equals(bytes)) throw errors.unavailable();
    return { created: false, file: { id: existing.id, mime, size } };
  }
  const id = randomUUID();
  await storage.write(companyId, id, bytes).catch(() => { throw errors.unavailable(); });
  return { created: true, file: await save({ id, mime, size, checksum: digest }) };
}

async function readFile(storage: PrivateStorage, companyId: string, file: StoredFile, prefix: string, storageError: () => VehicleError) {
  const extension = extensions.get(file.mime);
  const bytes = await storage.read(companyId, file.id).catch(() => { throw storageError(); });
  if (!extension || bytes.length !== file.size || checksum(bytes) !== file.checksum) throw storageError();
  return { bytes, mime: file.mime, filename: `${prefix}-${file.id}.${extension}` };
}

export function createVehicleFiles(db: PrismaClient, storage: PrivateStorage) {
  return {
    async upload(actor: Actor, vehicleId: string, documentId: string, bytes: unknown, declared: string, requestId: string) {
      const { companyId } = actor;
      const input = prepareFile(bytes, declared, false);
      return db.$transaction(async (tx) => {
        await lockCompany(tx, actor);
        const doc = await tx.vehicleDocument.findUnique({
          where: { companyId_id: { companyId, id: documentId }, vehicleId },
          select: { attachment: { select: storedView } },
        });
        if (!doc) throw missing();
        return publishFile(storage, companyId, input, doc.attachment, {
          unavailable,
          conflict: () => new VehicleError(409, 'VEHICLE_DOCUMENT_FILE_CONFLICT', 'Este documento ya tiene un archivo diferente.'),
        }, async (data) => {
          const file = await tx.vehicleDocumentFile.create({ data: { ...data, companyId, documentId }, select: fileSummary });
          await auditVehicle(tx, actor, 'VEHICLE_DOCUMENT_FILE_CREATED', 'vehicle-document-file', file.id, requestId);
          return file;
        });
      });
    },

    async download(actor: Actor, vehicleId: string, documentId: string) {
      const { staff } = await scopeVehicles(db, actor);
      if (!staff) throw forbiddenVehicle();
      const { companyId } = actor;
      const file = await db.vehicleDocumentFile.findUnique({
        where: { companyId_documentId: { companyId, documentId }, document: { vehicleId } },
        select: storedView,
      });
      if (!file) throw missing();
      return readFile(storage, companyId, file, 'documento', unavailable);
    },

    async uploadPhoto(actor: Actor, vehicleId: string, bytes: unknown, declared: string, requestId: string) {
      const { companyId } = actor;
      const input = prepareFile(bytes, declared, true);
      return db.$transaction(async (tx) => {
        await lockCompany(tx, actor);
        const vehicle = await tx.vehicle.findUnique({
          where: { companyId_id: { companyId, id: vehicleId } }, select: { photo: { select: storedView } },
        });
        if (!vehicle) throw missingVehicle();
        const existing = vehicle.photo;
        if (existing && existing.checksum === input.digest && existing.mime === input.mime && existing.size === input.size) {
          const stored = await storage.read(companyId, existing.id).catch(() => { throw photoUnavailable(); });
          if (stored.equals(input.bytes)) {
            return { created: false, file: { id: existing.id, mime: existing.mime, size: existing.size } };
          }
        }
        const photoId = randomUUID();
        await storage.write(companyId, photoId, input.bytes).catch(() => { throw photoUnavailable(); });
        if (existing) {
          await tx.vehiclePhoto.delete({ where: { companyId_vehicleId: { companyId, vehicleId } } });
        }
        const file = await tx.vehiclePhoto.create({
          data: { id: photoId, companyId, vehicleId, mime: input.mime, size: input.size, checksum: input.digest },
          select: fileSummary,
        });
        await auditVehicle(
          tx,
          actor,
          existing ? 'VEHICLE_PHOTO_UPDATED' : 'VEHICLE_PHOTO_CREATED',
          'vehicle-photo',
          file.id,
          requestId,
        );
        return { created: !existing, file };
      });
    },

    async downloadPhoto(actor: Actor, vehicleId: string) {
      const { where } = await scopeVehicles(db, actor);
      const vehicle = await db.vehicle.findFirst({ where: { ...where, id: vehicleId }, select: { photo: { select: storedView } } });
      if (!vehicle) throw missingVehicle();
      if (!vehicle.photo) throw new VehicleError(404, 'VEHICLE_PHOTO_NOT_FOUND', 'El vehículo todavía no tiene foto.');
      return readFile(storage, actor.companyId, vehicle.photo, 'foto-vehiculo', photoUnavailable);
    },
  };
}

export type VehicleFiles = ReturnType<typeof createVehicleFiles>;
