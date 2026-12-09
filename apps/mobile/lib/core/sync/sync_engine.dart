import 'dart:convert';
import 'dart:math';
import 'dart:typed_data';

import 'package:cryptography/cryptography.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'sync_store.dart';
import 'sync_types.dart';

abstract interface class DeviceIdStore {
  Future<String?> read(String key);
  Future<void> write(String key, String value);
}

class SecureDeviceIdStore implements DeviceIdStore {
  const SecureDeviceIdStore();

  static const _storage = FlutterSecureStorage();

  @override
  Future<String?> read(String key) => _storage.read(key: key);

  @override
  Future<void> write(String key, String value) =>
      _storage.write(key: key, value: value);
}

class DeviceIdentity {
  DeviceIdentity(this.endpoint, this.storage);

  final Uri endpoint;
  final DeviceIdStore storage;
  static final Random _random = Random.secure();

  Future<String> getOrCreate() async {
    final endpointHash = await Sha256().hash(endpoint.toString().codeUnits);
    final key =
        'sync_installation_v1_${base64UrlNoPadding(endpointHash.bytes)}';
    final existing = await storage.read(key);
    if (existing != null &&
        RegExp(
          r'^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$',
        ).hasMatch(existing)) {
      return existing;
    }
    final bytes = List<int>.generate(16, (_) => _random.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    final id = List.generate(
      bytes.length,
      (index) => bytes[index].toRadixString(16).padLeft(2, '0'),
    ).join();
    final formatted =
        '${id.substring(0, 8)}-${id.substring(8, 12)}-${id.substring(12, 16)}-'
        '${id.substring(16, 20)}-${id.substring(20)}';
    await storage.write(key, formatted);
    return formatted;
  }
}

String base64UrlNoPadding(List<int> bytes) =>
    base64UrlEncode(bytes).replaceAll('=', '');

class SyncRunResult {
  const SyncRunResult({required this.lastPullAt, required this.receivedPages});

  final DateTime lastPullAt;
  final int receivedPages;
}

class SyncEngine {
  SyncEngine({
    required this.api,
    required this.store,
    required this.endpoint,
    required this.deviceIdentity,
  });

  final SyncApiClient api;
  final SyncStore store;
  final Uri endpoint;
  final DeviceIdentity deviceIdentity;
  Future<SyncRunResult>? _activeSync;
  String? _activeScopeHash;

  Future<SyncScope> scopeFor({
    required String companyId,
    required String userId,
    required Iterable<String> permissions,
  }) => SyncScope.create(
    endpoint: endpoint,
    companyId: companyId,
    userId: userId,
    permissions: permissions,
  );

  Future<void> clearCache(SyncScope scope) => store.clearCache(scope.hash);

  Future<void> invalidateIfPermissionsChanged(SyncScope scope) async {
    final checkpoint = await store.checkpoint(scope.hash);
    if (checkpoint != null &&
        checkpoint.permissionHash != scope.permissionHash) {
      await store.clearCache(scope.hash);
    }
  }

  Future<List<SyncJson>> cachedVehicles(SyncScope scope) =>
      store.readEntities(scope.hash, 'vehicles');

  Future<List<SyncJson>> cachedEntities(SyncScope scope, String entityType) =>
      store.readEntities(scope.hash, entityType);

  Future<List<SyncJson>> cachedMovements(SyncScope scope) =>
      cachedEntities(scope, 'financial-movements');

  Future<DateTime?> lastPull(SyncScope scope) async =>
      (await store.checkpoint(scope.hash))?.lastPullAt;

  Future<List<PendingSyncOperation>> outbox(SyncScope scope) =>
      store.pending(scope.hash, includeSynced: true);

  Future<bool> enqueue({
    required SyncScope scope,
    required String operationId,
    required String entityId,
    required String action,
    required SyncJson payload,
    MovementAttachmentInput? attachment,
  }) => store.enqueue(
    scopeHash: scope.hash,
    operationId: operationId,
    entityId: entityId,
    action: action,
    payload: payload,
    attachment: attachment,
  );

  Future<bool> editPending({
    required SyncScope scope,
    required String operationId,
    required SyncJson payload,
    MovementAttachmentInput? attachment,
  }) => store.editPending(
    scopeHash: scope.hash,
    operationId: operationId,
    payload: payload,
    attachment: attachment,
  );

  Future<void> retryAttachment(SyncScope scope, String operationId) =>
      store.retryAttachment(scope.hash, operationId);

  Future<Uint8List?> attachmentBytes(SyncScope scope, String operationId) =>
      store.attachmentBytes(scope.hash, operationId);

  Future<SyncRunResult> synchronize({
    required String accessToken,
    required SyncScope scope,
  }) {
    final active = _activeSync;
    if (active != null) {
      if (_activeScopeHash != scope.hash) {
        throw StateError('Ya hay una sincronización activa para otra cuenta.');
      }
      return active;
    }
    final run = _runSync(accessToken: accessToken, scope: scope);
    _activeSync = run;
    _activeScopeHash = scope.hash;
    return run.whenComplete(() {
      if (identical(_activeSync, run)) {
        _activeSync = null;
        _activeScopeHash = null;
      }
    });
  }

  Future<SyncRunResult> _runSync({
    required String accessToken,
    required SyncScope scope,
  }) async {
    await store.recoverInterrupted(scope.hash);
    final installationId = await deviceIdentity.getOrCreate();
    await api.registerDevice(accessToken, installationId);
    await _pushPending(accessToken, scope);
    await _uploadPendingAttachments(accessToken, scope);

    final checkpoint = await store.checkpoint(scope.hash);
    String? cursor = checkpoint?.cursor;
    var pages = 0;
    for (; pages < 100; pages++) {
      final response = await api.pull(accessToken, cursor);
      await store.applyPull(scope.hash, scope.permissionHash, response);
      final nextCursor = response['cursor'];
      if (nextCursor is! String || nextCursor.isEmpty) {
        throw const FormatException(
          'La API no devolvió un cursor de sincronización válido.',
        );
      }
      cursor = nextCursor;
      if (response['hasMore'] != true) {
        final lastPullAt = await store.checkpoint(scope.hash);
        if (lastPullAt == null) {
          throw StateError('No se guardó el punto de sincronización.');
        }
        return SyncRunResult(
          lastPullAt: lastPullAt.lastPullAt,
          receivedPages: pages + 1,
        );
      }
    }
    throw StateError(
      'La sincronización excede 100 páginas; los datos locales se conservaron.',
    );
  }

  Future<void> close() async {
    final active = _activeSync;
    if (active != null) {
      try {
        await active;
      } catch (_) {}
    }
    await store.database.close();
  }

  Future<void> _pushPending(String accessToken, SyncScope scope) async {
    final now = DateTime.now().toUtc();
    final rows = await store.pending(scope.hash);
    final retryable = rows
        .where(
          (row) =>
              row.status == OutboxStatus.pending &&
              (row.nextAttemptAt == null || !row.nextAttemptAt!.isAfter(now)),
        )
        .take(50)
        .toList();
    if (retryable.isEmpty) return;

    for (final operation in retryable) {
      await store.markSending(scope.hash, operation.operationId);
    }
    try {
      final response = await api.push(
        accessToken,
        retryable
            .map(
              (operation) => <String, dynamic>{
                'operationId': operation.operationId,
                'entityId': operation.entityId,
                'action': operation.action,
                'payload': operation.payload,
              },
            )
            .toList(),
      );
      final values = response['results'];
      if (values is! List) {
        throw const FormatException(
          'La API devolvió resultados de sincronización inválidos.',
        );
      }
      final byId = <String, SyncJson>{
        for (final value in values.whereType<Map<String, dynamic>>())
          if (value['operationId'] is String)
            value['operationId'] as String: value,
      };
      for (final operation in retryable) {
        final result = byId[operation.operationId];
        if (result == null) {
          await store.markRetryable(
            scope.hash,
            operation.operationId,
            'MISSING_RESULT',
          );
          continue;
        }
        final status = result['status'];
        final error = result['error'];
        final errorCode =
            error is Map<String, dynamic> && error['code'] is String
            ? error['code'] as String
            : 'SYNC_REJECTED';
        if (status == 'APPLIED') {
          await store.markSynced(scope.hash, operation.operationId, result);
        } else if (status == 'REPLAYED') {
          final prior = result['result'];
          if (prior is Map<String, dynamic> && prior['status'] == 'REJECTED') {
            await store.markRejected(
              scope.hash,
              operation.operationId,
              errorCode,
            );
          } else {
            await store.markSynced(scope.hash, operation.operationId, result);
          }
        } else if (status == 'REJECTED' || status == 'CONFLICT') {
          await store.markRejected(
            scope.hash,
            operation.operationId,
            errorCode,
          );
        } else {
          await store.markRetryable(
            scope.hash,
            operation.operationId,
            errorCode,
          );
        }
      }
    } catch (_) {
      for (final operation in retryable) {
        await store.markRetryable(
          scope.hash,
          operation.operationId,
          'NETWORK_OR_SERVER',
        );
      }
      rethrow;
    }
  }

  Future<void> _uploadPendingAttachments(
    String accessToken,
    SyncScope scope,
  ) async {
    final rows = await store.pending(scope.hash, includeSynced: true);
    for (final operation in rows) {
      final attachment = operation.attachment;
      if (operation.status != OutboxStatus.synced ||
          attachment == null ||
          attachment.uploaded ||
          attachment.errorCode != null) {
        continue;
      }
      final bytes = await store.attachmentBytes(
        scope.hash,
        operation.operationId,
      );
      if (bytes == null) {
        await store.markAttachmentError(
          scope.hash,
          operation.operationId,
          'ATTACHMENT_CONTENT_MISSING',
        );
        continue;
      }
      try {
        final result = await api.uploadMovementAttachment(
          accessToken: accessToken,
          movementId: operation.entityId,
          attachmentId: attachment.id,
          mime: attachment.mime,
          bytes: bytes,
        );
        final returnedChecksum = result['checksum'];
        if (result['id'] != attachment.id ||
            result['mime'] != attachment.mime ||
            result['size'] != attachment.size ||
            (returnedChecksum != null &&
                returnedChecksum != attachment.checksum)) {
          throw const FormatException(
            'La API devolvió metadatos de comprobante distintos.',
          );
        }
        await store.markAttachmentUploaded(scope.hash, operation.operationId);
      } catch (_) {
        await store.markAttachmentError(
          scope.hash,
          operation.operationId,
          'ATTACHMENT_UPLOAD_FAILED',
        );
      }
    }
  }
}
