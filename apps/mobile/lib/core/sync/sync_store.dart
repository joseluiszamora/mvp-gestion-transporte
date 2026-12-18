import 'dart:convert';
import 'dart:math';

import 'package:cryptography/cryptography.dart';
import 'package:drift/drift.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'local_database.dart';
import 'sync_types.dart';

abstract interface class SyncKeyStore {
  Future<String?> read(String scopeHash);
  Future<void> write(String scopeHash, String value);
}

class SecureSyncKeyStore implements SyncKeyStore {
  const SecureSyncKeyStore();

  static const _storage = FlutterSecureStorage();
  String _key(String scopeHash) => 'sync_payload_key_v1_$scopeHash';

  @override
  Future<String?> read(String scopeHash) => _storage.read(key: _key(scopeHash));

  @override
  Future<void> write(String scopeHash, String value) =>
      _storage.write(key: _key(scopeHash), value: value);
}

class EncryptedPayloadCodec {
  EncryptedPayloadCodec(this._keyStore);

  final SyncKeyStore _keyStore;
  final Cipher _cipher = AesGcm.with256bits();
  final Map<String, Future<SecretKey>> _keyLoads = {};

  Future<SecretKey> _key(String scopeHash) async {
    final pending = _keyLoads.putIfAbsent(scopeHash, () async {
      final saved = await _keyStore.read(scopeHash);
      if (saved != null) {
        final bytes = base64Url.decode(saved);
        if (bytes.length != 32) {
          throw StateError('La clave de cifrado local está dañada.');
        }
        return SecretKey(bytes);
      }
      final random = Random.secure();
      final bytes = List<int>.generate(32, (_) => random.nextInt(256));
      await _keyStore.write(scopeHash, base64UrlEncode(bytes));
      return SecretKey(bytes);
    });
    try {
      return await pending;
    } catch (_) {
      _keyLoads.remove(scopeHash);
      rethrow;
    }
  }

  List<int> _aad(String scopeHash, String entityType, String entityId) =>
      utf8.encode('gestion-transporte:v1:$scopeHash:$entityType:$entityId');

  Future<Uint8List> encryptJson(
    String scopeHash,
    String entityType,
    String entityId,
    SyncJson value,
  ) => encryptBytes(
    scopeHash,
    entityType,
    entityId,
    Uint8List.fromList(utf8.encode(jsonEncode(value))),
  );

  Future<Uint8List> encryptBytes(
    String scopeHash,
    String entityType,
    String entityId,
    List<int> value,
  ) async {
    final secretBox = await _cipher.encrypt(
      value,
      secretKey: await _key(scopeHash),
      aad: _aad(scopeHash, entityType, entityId),
    );
    final bytes = Uint8List(
      1 +
          secretBox.nonce.length +
          secretBox.mac.bytes.length +
          secretBox.cipherText.length,
    );
    bytes[0] = 1;
    var offset = 1;
    bytes.setRange(offset, offset += secretBox.nonce.length, secretBox.nonce);
    bytes.setRange(
      offset,
      offset += secretBox.mac.bytes.length,
      secretBox.mac.bytes,
    );
    bytes.setRange(offset, bytes.length, secretBox.cipherText);
    return bytes;
  }

  Future<Uint8List> decryptBytes(
    String scopeHash,
    String entityType,
    String entityId,
    List<int> bytes,
  ) async {
    if (bytes.length < 29 || bytes.first != 1) {
      throw const FormatException(
        'El registro local tiene un formato desconocido.',
      );
    }
    const nonceLength = 12;
    const macLength = 16;
    final nonceStart = 1;
    final macStart = nonceStart + nonceLength;
    final cipherStart = macStart + macLength;
    final secretBox = SecretBox(
      bytes.sublist(cipherStart),
      nonce: bytes.sublist(nonceStart, macStart),
      mac: Mac(bytes.sublist(macStart, cipherStart)),
    );
    final cleartext = await _cipher.decrypt(
      secretBox,
      secretKey: await _key(scopeHash),
      aad: _aad(scopeHash, entityType, entityId),
    );
    return Uint8List.fromList(cleartext);
  }

  Future<SyncJson> decryptJson(
    String scopeHash,
    String entityType,
    String entityId,
    List<int> bytes,
  ) async {
    final decoded = jsonDecode(
      utf8.decode(await decryptBytes(scopeHash, entityType, entityId, bytes)),
    );
    if (decoded is! Map<String, dynamic>) {
      throw const FormatException(
        'El registro local no contiene un objeto JSON.',
      );
    }
    return decoded;
  }
}

class SyncScope {
  const SyncScope({required this.hash, required this.permissionHash});

  final String hash;
  final String permissionHash;

  static Future<SyncScope> create({
    required Uri endpoint,
    required String companyId,
    required String userId,
    required Iterable<String> permissions,
  }) async {
    final normalizedEndpoint = endpoint.toString().replaceFirst(
      RegExp(r'/+$'),
      '',
    );
    final identity = '$normalizedEndpoint|$companyId|$userId';
    final sortedPermissions = permissions.toSet().toList()..sort();
    final identityHash = await Sha256().hash(utf8.encode(identity));
    final permissionHash = await Sha256().hash(
      utf8.encode(jsonEncode(sortedPermissions)),
    );
    return SyncScope(
      hash: base64UrlEncode(identityHash.bytes).replaceAll('=', ''),
      permissionHash: base64UrlEncode(permissionHash.bytes).replaceAll('=', ''),
    );
  }
}

enum OutboxStatus { pending, sending, rejected, synced }

class OutboxConflict implements Exception {
  const OutboxConflict();
}

class MovementAttachmentInput {
  const MovementAttachmentInput({
    required this.id,
    required this.name,
    required this.mime,
    required this.size,
    required this.checksum,
    required this.bytes,
  });

  final String id;
  final String name;
  final String mime;
  final int size;
  final String checksum;
  final Uint8List bytes;
}

class MovementAttachmentInfo {
  const MovementAttachmentInfo({
    required this.id,
    required this.name,
    required this.mime,
    required this.size,
    required this.checksum,
    required this.uploaded,
    this.errorCode,
  });

  final String id;
  final String name;
  final String mime;
  final int size;
  final String checksum;
  final bool uploaded;
  final String? errorCode;
}

class PendingSyncOperation {
  const PendingSyncOperation({
    required this.operationId,
    required this.entityId,
    required this.action,
    required this.payload,
    required this.status,
    required this.attempts,
    this.attachment,
    this.lastErrorCode,
    this.nextAttemptAt,
  });

  final String operationId;
  final String entityId;
  final String action;
  final SyncJson payload;
  final OutboxStatus status;
  final int attempts;
  final MovementAttachmentInfo? attachment;
  final String? lastErrorCode;
  final DateTime? nextAttemptAt;
}

class LocalSyncCheckpoint {
  const LocalSyncCheckpoint({
    required this.cursor,
    required this.permissionHash,
    required this.lastPullAt,
  });

  final String cursor;
  final String permissionHash;
  final DateTime lastPullAt;
}

class SyncStore {
  SyncStore(this.database, this.codec);

  final SyncDatabase database;
  final EncryptedPayloadCodec codec;

  static const _catalogTypes = {
    'financial-categories',
    'financial-periods',
    'payment-methods',
    'units',
    'fuel-types',
    'vehicle-types',
    'document-types',
    'maintenance-categories',
    'maintenance-types',
    'suppliers',
  };

  Future<void> applyPull(
    String scopeHash,
    String permissionHash,
    SyncJson response,
  ) async {
    final cursor = response['cursor'];
    if (cursor is! String || cursor.isEmpty || cursor.length > 512) {
      throw const FormatException(
        'La respuesta de sincronización no tiene un cursor válido.',
      );
    }
    final reset = response['resetRequired'];
    if (reset is! bool) {
      throw const FormatException(
        'La respuesta de sincronización no indica el tipo de actualización.',
      );
    }

    final upserts =
        <({String type, String id, SyncJson payload, Uint8List encrypted})>[];
    final deletes = <({String type, String id})>[];
    if (reset) {
      final snapshot = response['snapshot'];
      if (snapshot is! Map<String, dynamic>) {
        throw const FormatException(
          'La actualización inicial no incluye una copia completa.',
        );
      }
      final catalogs = snapshot['catalogs'];
      final vehicles = snapshot['vehicles'];
      final movements = snapshot['financialMovements'];
      if (catalogs is! Map<String, dynamic> ||
          vehicles is! List ||
          movements is! List) {
        throw const FormatException(
          'La copia local de movimientos, vehículos y catálogos está incompleta.',
        );
      }
      for (final entry in catalogs.entries) {
        if (!_catalogTypes.contains(entry.key) || entry.value is! List) {
          throw const FormatException(
            'La respuesta contiene un catálogo desconocido.',
          );
        }
        for (final value in entry.value as List) {
          _validateRecord(value, entry.key);
          upserts.add(await _prepare(scopeHash, entry.key, value as SyncJson));
        }
      }
      for (final value in vehicles) {
        _validateRecord(value, 'vehicles');
        upserts.add(await _prepare(scopeHash, 'vehicles', value as SyncJson));
      }
      for (final value in movements) {
        _validateRecord(value, 'financial-movements');
        upserts.add(
          await _prepare(scopeHash, 'financial-movements', value as SyncJson),
        );
      }
    } else {
      final changes = response['changes'];
      if (changes is! List) {
        throw const FormatException(
          'La respuesta incremental no contiene cambios válidos.',
        );
      }
      for (final value in changes) {
        if (value is! Map<String, dynamic>) {
          throw const FormatException(
            'La respuesta contiene un cambio inválido.',
          );
        }
        final type = value['entityType'];
        final id = value['entityId'];
        final operation = value['operation'];
        if ((type != 'vehicles' &&
                type != 'financial-movements' &&
                !_catalogTypes.contains(type)) ||
            id is! String ||
            operation is! String) {
          throw const FormatException(
            'La respuesta contiene un cambio fuera de alcance.',
          );
        }
        if (operation == 'DELETE') {
          deletes.add((type: type as String, id: id));
        } else if (operation == 'UPSERT') {
          final payload = value['payload'];
          _validateRecord(payload, type as String, expectedId: id);
          upserts.add(await _prepare(scopeHash, type, payload as SyncJson));
        } else {
          throw const FormatException(
            'La respuesta contiene una operación desconocida.',
          );
        }
      }
    }

    await database.transaction(() async {
      if (reset) {
        await (database.delete(
          database.cachedEntities,
        )..where((row) => row.scopeHash.equals(scopeHash))).go();
      }
      for (final item in deletes) {
        await (database.delete(database.cachedEntities)..where(
              (row) =>
                  row.scopeHash.equals(scopeHash) &
                  row.entityType.equals(item.type) &
                  row.entityId.equals(item.id),
            ))
            .go();
      }
      if (upserts.isNotEmpty) {
        await database.batch((batch) {
          batch.insertAllOnConflictUpdate(
            database.cachedEntities,
            upserts
                .map(
                  (item) => CachedEntitiesCompanion.insert(
                    scopeHash: scopeHash,
                    entityType: item.type,
                    entityId: item.id,
                    encryptedPayload: item.encrypted,
                    fetchedAt: Value(DateTime.now().toUtc()),
                  ),
                )
                .toList(),
          );
        });
      }
      await database
          .into(database.syncCheckpoints)
          .insertOnConflictUpdate(
            SyncCheckpointsCompanion.insert(
              scopeHash: scopeHash,
              cursor: cursor,
              permissionHash: permissionHash,
              lastPullAt: DateTime.now().toUtc(),
            ),
          );
    });
  }

  void _validateRecord(dynamic value, String entityType, {String? expectedId}) {
    if (value is! Map<String, dynamic> ||
        value['id'] is! String ||
        (expectedId != null && value['id'] != expectedId) ||
        (entityType == 'vehicles' && value['companyId'] != null)) {
      throw const FormatException(
        'La respuesta contiene un registro incompleto o no permitido.',
      );
    }
  }

  Future<({String type, String id, SyncJson payload, Uint8List encrypted})>
  _prepare(String scopeHash, String type, SyncJson payload) async {
    final id = payload['id'] as String;
    final encrypted = await codec.encryptJson(scopeHash, type, id, payload);
    return (type: type, id: id, payload: payload, encrypted: encrypted);
  }

  Future<List<SyncJson>> readEntities(
    String scopeHash,
    String entityType,
  ) async {
    final rows =
        await (database.select(database.cachedEntities)
              ..where(
                (row) =>
                    row.scopeHash.equals(scopeHash) &
                    row.entityType.equals(entityType),
              )
              ..orderBy([(row) => OrderingTerm.asc(row.entityId)]))
            .get();
    return Future.wait(
      rows.map(
        (row) => codec.decryptJson(
          scopeHash,
          row.entityType,
          row.entityId,
          row.encryptedPayload,
        ),
      ),
    );
  }

  Future<LocalSyncCheckpoint?> checkpoint(String scopeHash) async {
    final row = await (database.select(
      database.syncCheckpoints,
    )..where((item) => item.scopeHash.equals(scopeHash))).getSingleOrNull();
    return row == null
        ? null
        : LocalSyncCheckpoint(
            cursor: row.cursor,
            permissionHash: row.permissionHash,
            lastPullAt: row.lastPullAt,
          );
  }

  Future<void> clearCache(String scopeHash) async {
    await database.transaction(() async {
      await (database.delete(
        database.cachedEntities,
      )..where((row) => row.scopeHash.equals(scopeHash))).go();
      await (database.delete(
        database.syncCheckpoints,
      )..where((row) => row.scopeHash.equals(scopeHash))).go();
    });
  }

  Future<bool> enqueue({
    required String scopeHash,
    required String operationId,
    required String entityId,
    required String action,
    required SyncJson payload,
    MovementAttachmentInput? attachment,
  }) async {
    _validateAttachment(attachment);
    final canonical = _canonical(payload);
    final payloadHash = base64UrlEncode(
      (await Sha256().hash(utf8.encode(canonical))).bytes,
    );
    final encrypted = await codec.encryptJson(
      scopeHash,
      'outbox',
      operationId,
      payload,
    );
    final encryptedAttachmentMetadata = attachment == null
        ? null
        : await codec.encryptJson(
            scopeHash,
            'movement-attachment-metadata',
            attachment.id,
            {
              'name': attachment.name,
              'mime': attachment.mime,
              'size': attachment.size,
              'checksum': attachment.checksum,
            },
          );
    final encryptedAttachmentContent = attachment == null
        ? null
        : await codec.encryptBytes(
            scopeHash,
            'movement-attachment-content',
            attachment.id,
            attachment.bytes,
          );
    return database.transaction(() async {
      final key = database.pendingOperations;
      final existing =
          await (database.select(key)..where(
                (row) =>
                    row.scopeHash.equals(scopeHash) &
                    row.operationId.equals(operationId),
              ))
              .getSingleOrNull();
      if (existing != null) {
        if (existing.payloadHash != payloadHash ||
            existing.entityId != entityId ||
            existing.action != action ||
            existing.attachmentId != attachment?.id) {
          throw const OutboxConflict();
        }
        if (attachment != null &&
            existing.encryptedAttachmentMetadata != null) {
          final saved = await codec.decryptJson(
            scopeHash,
            'movement-attachment-metadata',
            attachment.id,
            existing.encryptedAttachmentMetadata!,
          );
          if (saved['checksum'] != attachment.checksum ||
              saved['size'] != attachment.size ||
              saved['mime'] != attachment.mime) {
            throw const OutboxConflict();
          }
        }
        return false;
      }
      await database
          .into(key)
          .insert(
            PendingOperationsCompanion.insert(
              scopeHash: scopeHash,
              operationId: operationId,
              entityId: entityId,
              action: action,
              payloadHash: payloadHash,
              encryptedPayload: encrypted,
              status: OutboxStatus.pending.name,
              attachmentId: Value(attachment?.id),
              encryptedAttachmentMetadata: Value(encryptedAttachmentMetadata),
              encryptedAttachmentContent: Value(encryptedAttachmentContent),
              attachmentUploaded: const Value(false),
            ),
          );
      return true;
    });
  }

  Future<List<PendingSyncOperation>> pending(
    String scopeHash, {
    bool includeSynced = false,
  }) async {
    final rows =
        await (database.select(database.pendingOperations)
              ..where(
                (row) => includeSynced
                    ? row.scopeHash.equals(scopeHash)
                    : row.scopeHash.equals(scopeHash) &
                          row.status.isNotValue(OutboxStatus.synced.name),
              )
              ..orderBy([(row) => OrderingTerm.asc(row.createdAt)]))
            .get();
    final result = <PendingSyncOperation>[];
    for (final row in rows) {
      final payload = await codec.decryptJson(
        scopeHash,
        'outbox',
        row.operationId,
        row.encryptedPayload,
      );
      final attachmentMetadata =
          row.attachmentId != null && row.encryptedAttachmentMetadata != null
          ? await codec.decryptJson(
              scopeHash,
              'movement-attachment-metadata',
              row.attachmentId!,
              row.encryptedAttachmentMetadata!,
            )
          : null;
      final attachment = attachmentMetadata == null
          ? null
          : MovementAttachmentInfo(
              id: row.attachmentId!,
              name: attachmentMetadata['name'] as String,
              mime: attachmentMetadata['mime'] as String,
              size: attachmentMetadata['size'] as int,
              checksum: attachmentMetadata['checksum'] as String,
              uploaded: row.attachmentUploaded,
              errorCode: row.attachmentErrorCode,
            );
      result.add(
        PendingSyncOperation(
          operationId: row.operationId,
          entityId: row.entityId,
          action: row.action,
          payload: payload,
          status: OutboxStatus.values.byName(row.status),
          attempts: row.attempts,
          attachment: attachment,
          lastErrorCode: row.lastErrorCode,
          nextAttemptAt: row.nextAttemptAt,
        ),
      );
    }
    return result;
  }

  Future<bool> editPending({
    required String scopeHash,
    required String operationId,
    required SyncJson payload,
    MovementAttachmentInput? attachment,
  }) async {
    _validateAttachment(attachment);
    final canonical = _canonical(payload);
    final payloadHash = base64UrlEncode(
      (await Sha256().hash(utf8.encode(canonical))).bytes,
    );
    final encrypted = await codec.encryptJson(
      scopeHash,
      'outbox',
      operationId,
      payload,
    );
    final encryptedAttachmentMetadata = attachment == null
        ? null
        : await codec.encryptJson(
            scopeHash,
            'movement-attachment-metadata',
            attachment.id,
            {
              'name': attachment.name,
              'mime': attachment.mime,
              'size': attachment.size,
              'checksum': attachment.checksum,
            },
          );
    final encryptedAttachmentContent = attachment == null
        ? null
        : await codec.encryptBytes(
            scopeHash,
            'movement-attachment-content',
            attachment.id,
            attachment.bytes,
          );
    return database.transaction(() async {
      final table = database.pendingOperations;
      final existing =
          await (database.select(table)..where(
                (row) =>
                    row.scopeHash.equals(scopeHash) &
                    row.operationId.equals(operationId),
              ))
              .getSingleOrNull();
      if (existing == null ||
          existing.status != OutboxStatus.pending.name ||
          existing.attempts != 0) {
        return false;
      }
      await (database.update(table)..where(
            (row) =>
                row.scopeHash.equals(scopeHash) &
                row.operationId.equals(operationId),
          ))
          .write(
            PendingOperationsCompanion(
              payloadHash: Value(payloadHash),
              encryptedPayload: Value(encrypted),
              attachmentId: Value(attachment?.id),
              encryptedAttachmentMetadata: Value(encryptedAttachmentMetadata),
              encryptedAttachmentContent: Value(encryptedAttachmentContent),
              attachmentUploaded: const Value(false),
              attachmentErrorCode: const Value(null),
              updatedAt: Value(DateTime.now().toUtc()),
              lastErrorCode: const Value(null),
            ),
          );
      return true;
    });
  }

  Future<Uint8List?> attachmentBytes(
    String scopeHash,
    String operationId,
  ) async {
    final row =
        await (database.select(database.pendingOperations)..where(
              (item) =>
                  item.scopeHash.equals(scopeHash) &
                  item.operationId.equals(operationId),
            ))
            .getSingleOrNull();
    if (row?.attachmentId == null || row?.encryptedAttachmentContent == null) {
      return null;
    }
    return codec.decryptBytes(
      scopeHash,
      'movement-attachment-content',
      row!.attachmentId!,
      row.encryptedAttachmentContent!,
    );
  }

  Future<void> markAttachmentUploaded(
    String scopeHash,
    String operationId,
  ) async {
    await (database.update(database.pendingOperations)..where(
          (row) =>
              row.scopeHash.equals(scopeHash) &
              row.operationId.equals(operationId),
        ))
        .write(
          const PendingOperationsCompanion(
            attachmentUploaded: Value(true),
            encryptedAttachmentContent: Value(null),
            attachmentErrorCode: Value(null),
          ),
        );
  }

  Future<void> markAttachmentError(
    String scopeHash,
    String operationId,
    String errorCode,
  ) async {
    await (database.update(database.pendingOperations)..where(
          (row) =>
              row.scopeHash.equals(scopeHash) &
              row.operationId.equals(operationId),
        ))
        .write(
          PendingOperationsCompanion(attachmentErrorCode: Value(errorCode)),
        );
  }

  Future<void> retryAttachment(String scopeHash, String operationId) async {
    await (database.update(database.pendingOperations)..where(
          (row) =>
              row.scopeHash.equals(scopeHash) &
              row.operationId.equals(operationId),
        ))
        .write(
          const PendingOperationsCompanion(attachmentErrorCode: Value(null)),
        );
  }

  void _validateAttachment(MovementAttachmentInput? attachment) {
    if (attachment == null) return;
    if (attachment.size < 1 ||
        attachment.size > 4 * 1024 * 1024 ||
        attachment.bytes.length != attachment.size ||
        !RegExp(r'^[a-f0-9]{64}$').hasMatch(attachment.checksum) ||
        !const {
          'application/pdf',
          'image/jpeg',
          'image/png',
          'image/webp',
        }.contains(attachment.mime)) {
      throw const FormatException(
        'El comprobante no cumple los límites permitidos.',
      );
    }
  }

  Future<void> markSending(String scopeHash, String operationId) async =>
      _updateOperation(
        scopeHash,
        operationId,
        status: OutboxStatus.sending.name,
        clearError: true,
        nextAttemptAt: const Value(null),
      );

  Future<void> markSynced(
    String scopeHash,
    String operationId,
    SyncJson result,
  ) async {
    final encrypted = await codec.encryptJson(
      scopeHash,
      'outbox-result',
      operationId,
      result,
    );
    await _updateOperation(
      scopeHash,
      operationId,
      status: OutboxStatus.synced.name,
      encryptedResult: Value(encrypted),
      clearError: true,
      nextAttemptAt: const Value(null),
    );
  }

  Future<void> markRetryable(
    String scopeHash,
    String operationId,
    String errorCode,
  ) async {
    final row =
        await (database.select(database.pendingOperations)..where(
              (item) =>
                  item.scopeHash.equals(scopeHash) &
                  item.operationId.equals(operationId),
            ))
            .getSingleOrNull();
    if (row == null) return;
    final exponent = row.attempts.clamp(0, 7);
    final baseSeconds = (30 * (1 << exponent)).clamp(30, 3600);
    final jitterSeconds = Random.secure().nextInt((baseSeconds ~/ 5) + 1);
    await _updateOperation(
      scopeHash,
      operationId,
      status: OutboxStatus.pending.name,
      errorCode: Value(errorCode),
      increaseAttempts: true,
      nextAttemptAt: Value(
        DateTime.now().toUtc().add(
          Duration(seconds: baseSeconds + jitterSeconds),
        ),
      ),
    );
  }

  Future<void> markRejected(
    String scopeHash,
    String operationId,
    String errorCode,
  ) async => _updateOperation(
    scopeHash,
    operationId,
    status: OutboxStatus.rejected.name,
    errorCode: Value(errorCode),
    increaseAttempts: true,
    nextAttemptAt: const Value(null),
  );

  Future<void> _updateOperation(
    String scopeHash,
    String operationId, {
    required String status,
    Value<String?>? errorCode,
    Value<Uint8List?>? encryptedResult,
    Value<DateTime?>? nextAttemptAt,
    bool clearError = false,
    bool increaseAttempts = false,
  }) async {
    await database.transaction(() async {
      final row =
          await (database.select(database.pendingOperations)..where(
                (item) =>
                    item.scopeHash.equals(scopeHash) &
                    item.operationId.equals(operationId),
              ))
              .getSingleOrNull();
      if (row == null) return;
      await (database.update(database.pendingOperations)..where(
            (item) =>
                item.scopeHash.equals(scopeHash) &
                item.operationId.equals(operationId),
          ))
          .write(
            PendingOperationsCompanion(
              status: Value(status),
              updatedAt: Value(DateTime.now().toUtc()),
              attempts: increaseAttempts
                  ? Value(row.attempts + 1)
                  : const Value.absent(),
              lastErrorCode:
                  errorCode ??
                  (clearError ? const Value(null) : const Value.absent()),
              encryptedResult: encryptedResult ?? const Value.absent(),
              nextAttemptAt: nextAttemptAt ?? const Value.absent(),
            ),
          );
    });
  }

  Future<void> recoverInterrupted(String scopeHash) async {
    await (database.update(database.pendingOperations)..where(
          (row) =>
              row.scopeHash.equals(scopeHash) &
              row.status.equals(OutboxStatus.sending.name),
        ))
        .write(
          PendingOperationsCompanion(
            status: const Value('pending'),
            updatedAt: Value(DateTime.now().toUtc()),
            lastErrorCode: const Value('INTERRUPTED'),
            nextAttemptAt: const Value(null),
          ),
        );
  }

  String _canonical(Object? value) {
    if (value is List) return '[${value.map(_canonical).join(',')}]';
    if (value is Map<String, dynamic>) {
      final keys = value.keys.toList()..sort();
      return '{${keys.map((key) => '${jsonEncode(key)}:${_canonical(value[key])}').join(',')}}';
    }
    return jsonEncode(value);
  }
}
