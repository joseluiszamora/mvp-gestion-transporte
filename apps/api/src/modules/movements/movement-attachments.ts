import { createHash } from 'node:crypto';
import { Prisma } from '../../generated/prisma/client.js';
import type { PrismaClient } from '../../generated/prisma/client.js';
import type { Actor } from '../auth/auth-service.js';
import { hasTenantPermission } from '../auth/auth-repository.js';
import type { PrivateStorage } from '../files/private-storage.js';
import { MovementError } from './movement-service.js';
import { movementPermissions } from './movement-permissions.js';

export const maxMovementAttachmentSize = 10 * 1024 * 1024;

const extensions = new Map([
  ['application/pdf', 'pdf'],
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);
const checksum = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const missing = () => new MovementError(404, 'MOVEMENT_ATTACHMENT_NOT_FOUND', 'Comprobante no encontrado.');
const unavailable = () => new MovementError(503, 'MOVEMENT_ATTACHMENT_UNAVAILABLE', 'El almacenamiento de comprobantes no está disponible.');
const denied = () => new MovementError(403, 'FORBIDDEN', 'Tu rol no tiene este permiso.');

type AttachmentSummary = { id: string; mime: string; size: number; createdAt: Date };
type StoredAttachment = AttachmentSummary & { checksum: string; movementId: string };
const attachmentView = { id: true, mime: true, size: true, createdAt: true } as const;
const storedView = { ...attachmentView, checksum: true, movementId: true } as const;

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

function prepareFile(bytes: unknown, declared: string) {
  if (!Buffer.isBuffer(bytes) || bytes.length === 0) {
    throw new MovementError(400, 'EMPTY_MOVEMENT_ATTACHMENT', 'Selecciona un comprobante.');
  }
  if (bytes.length > maxMovementAttachmentSize) {
    throw new MovementError(413, 'MOVEMENT_ATTACHMENT_TOO_LARGE', 'El comprobante supera los 10 MiB.');
  }
  const mime = detectMime(bytes);
  if (!mime || (declared && declared !== 'application/octet-stream' && declared !== mime)) {
    throw new MovementError(415, 'INVALID_MOVEMENT_ATTACHMENT_TYPE', 'Selecciona un PDF o una imagen JPEG, PNG o WebP válida.');
  }
  return { bytes, mime, size: bytes.length, checksum: checksum(bytes) };
}

function attachmentJson(row: AttachmentSummary) {
  return { id: row.id, mime: row.mime, size: row.size, createdAt: row.createdAt.toISOString() };
}

function ownMovement(actor: Actor): Prisma.FinancialMovementWhereInput {
  return {
    companyId: actor.companyId,
    createdBy: actor.userId,
    vehicle: {
      is: {
        assignments: {
          some: { userId: actor.userId, revokedAt: null, membership: { active: true } },
        },
      },
    },
  };
}

async function lockCompany(tx: Prisma.TransactionClient, companyId: string) {
  await tx.$queryRaw`SELECT id FROM companies WHERE id = ${companyId}::uuid FOR UPDATE`;
}

async function readStoredFile(storage: PrivateStorage, companyId: string, file: StoredAttachment) {
  const extension = extensions.get(file.mime);
  const bytes = await storage.read(companyId, file.id).catch(() => { throw unavailable(); });
  if (!extension || bytes.length !== file.size || checksum(bytes) !== file.checksum) throw unavailable();
  return { bytes, mime: file.mime, filename: `comprobante-${file.id}.${extension}` };
}

export function createMovementAttachments(db: PrismaClient, storage: PrivateStorage) {
  return {
    async upload(actor: Actor, movementId: string, attachmentId: string, bytes: unknown, declared: string, requestId: string) {
      const input = prepareFile(bytes, declared);
      return db.$transaction(async (tx) => {
        await lockCompany(tx, actor.companyId);
        const manager = await hasTenantPermission(tx, actor, movementPermissions.manage);
        if (!manager && !await hasTenantPermission(tx, actor, movementPermissions.create)) throw denied();

        const movement = await tx.financialMovement.findFirst({
          where: { companyId: actor.companyId, id: movementId, status: 'ACTIVE' },
          select: { id: true, vehicleId: true, createdBy: true },
        });
        if (!movement) throw missing();
        if (!manager) {
          if (movement.createdBy !== actor.userId) throw missing();
          if (movement.vehicleId && !await tx.vehicleUser.findFirst({
            where: {
              companyId: actor.companyId,
              vehicleId: movement.vehicleId,
              userId: actor.userId,
              revokedAt: null,
              membership: { active: true },
            },
            select: { id: true },
          })) throw missing();
        }

        const existing = await tx.financialMovementAttachment.findUnique({
          where: { companyId_id: { companyId: actor.companyId, id: attachmentId } },
          select: storedView,
        });
        if (existing) {
          if (existing.movementId !== movementId || existing.mime !== input.mime || existing.size !== input.size || existing.checksum !== input.checksum) {
            throw new MovementError(409, 'MOVEMENT_ATTACHMENT_CONFLICT', 'El identificador del comprobante ya se usó con otros datos.');
          }
          const stored = await storage.read(actor.companyId, existing.id).catch(() => { throw unavailable(); });
          if (!stored.equals(input.bytes)) throw unavailable();
          return { created: false, file: attachmentJson(existing) };
        }

        await storage.write(actor.companyId, attachmentId, input.bytes).catch(() => { throw unavailable(); });
        const row = await tx.financialMovementAttachment.create({
          data: { id: attachmentId, companyId: actor.companyId, movementId, createdBy: actor.userId,
            mime: input.mime, size: input.size, checksum: input.checksum },
          select: attachmentView,
        });
        await tx.auditLog.create({ data: {
          companyId: actor.companyId,
          actorId: actor.userId,
          action: 'MOVEMENT_ATTACHMENT_CREATED',
          entityType: 'financial-movement-attachment',
          entityId: attachmentId,
          requestId,
          beforeData: Prisma.JsonNull,
          afterData: { movementId, ...attachmentJson(row) },
        } });
        return { created: true, file: attachmentJson(row) };
      });
    },

    async download(actor: Actor, attachmentId: string) {
      const all = await hasTenantPermission(db, actor, movementPermissions.readAll);
      if (!all && !await hasTenantPermission(db, actor, movementPermissions.readOwn)) throw denied();
      const file = await db.financialMovementAttachment.findFirst({
        where: all
          ? { companyId: actor.companyId, id: attachmentId }
          : { companyId: actor.companyId, id: attachmentId, movement: { is: ownMovement(actor) } },
        select: storedView,
      });
      if (!file) throw missing();
      return readStoredFile(storage, actor.companyId, file);
    },
  };
}

export type MovementAttachments = ReturnType<typeof createMovementAttachments>;
