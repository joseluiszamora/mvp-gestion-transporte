import 'dart:convert';
import 'dart:io';

import 'package:drift/drift.dart' hide isNull;
import 'package:flutter_test/flutter_test.dart';
import 'package:gestion_transporte/core/sync/local_database.dart';
import 'package:gestion_transporte/core/sync/sync_store.dart';
import 'package:gestion_transporte/core/sync/sync_types.dart';

class MemoryKeyStore implements SyncKeyStore {
  final values = <String, String>{};

  @override
  Future<String?> read(String scopeHash) async => values[scopeHash];

  @override
  Future<void> write(String scopeHash, String value) async {
    values[scopeHash] = value;
  }
}

const scopeA = 'scope-company-a-user-one';
const scopeB = 'scope-company-b-user-one';
const vehicleId = '11111111-1111-4111-8111-111111111111';
const typeId = '22222222-2222-4222-8222-222222222222';
const operationId = '33333333-3333-4333-8333-333333333333';

SyncJson vehicle({String plate = 'PLACA PRIVADA'}) => {
  'id': vehicleId,
  'code': 'V-001',
  'plate': plate,
  'brand': 'Marca reservada',
  'model': 'Modelo',
  'status': 'ACTIVE',
  'vehicleType': {'id': typeId, 'name': 'Camioneta', 'active': true},
  'fuelTypes': <SyncJson>[],
  'latestOdometer': null,
};

SyncJson resetResponse({
  String plate = 'PLACA PRIVADA',
  List<SyncJson> financialMovements = const <SyncJson>[],
}) => {
  'resetRequired': true,
  'snapshot': {
    'catalogs': {
      'vehicle-types': [
        {'id': typeId, 'name': 'Camioneta', 'active': true},
      ],
    },
    'vehicles': [vehicle(plate: plate)],
    'financialMovements': financialMovements,
  },
  'changes': <SyncJson>[],
  'cursor': 'cursor-v1',
  'hasMore': false,
};

void main() {
  test(
    'cifra los payloads y autentica el alcance en el dato cifrado',
    () async {
      final keys = MemoryKeyStore();
      final codec = EncryptedPayloadCodec(keys);
      const secret = 'Placa confidencial RUTA-784';
      final encrypted = await codec.encryptJson(scopeA, 'vehicles', vehicleId, {
        'plate': secret,
      });
      expect(
        utf8.decode(encrypted, allowMalformed: true),
        isNot(contains(secret)),
      );
      expect(
        await codec.decryptJson(scopeA, 'vehicles', vehicleId, encrypted),
        {'plate': secret},
      );
      await expectLater(
        codec.decryptJson(scopeB, 'vehicles', vehicleId, encrypted),
        throwsA(anything),
      );
      await expectLater(
        codec.decryptJson(scopeA, 'vehicles', typeId, encrypted),
        throwsA(anything),
      );
    },
  );

  test(
    'reemplaza snapshots y aplica tombstones sin conservar filas revocadas',
    () async {
      final database = SyncDatabase.inMemory();
      final store = SyncStore(
        database,
        EncryptedPayloadCodec(MemoryKeyStore()),
      );
      addTearDown(database.close);

      const movement = <String, dynamic>{
        'id': '66666666-6666-4666-8666-666666666666',
        'type': 'EXPENSE',
        'amount': '30.25',
        'status': 'ACTIVE',
      };
      await store.applyPull(
        scopeA,
        'permissions-v1',
        resetResponse(financialMovements: [movement]),
      );
      expect(await store.readEntities(scopeA, 'vehicles'), [vehicle()]);
      expect(await store.readEntities(scopeA, 'financial-movements'), [
        movement,
      ]);
      expect(await store.readEntities(scopeA, 'vehicle-types'), [
        {'id': typeId, 'name': 'Camioneta', 'active': true},
      ]);

      await store.applyPull(scopeA, 'permissions-v1', {
        'resetRequired': false,
        'changes': [
          {
            'entityType': 'vehicles',
            'entityId': vehicleId,
            'operation': 'DELETE',
          },
          {
            'entityType': 'vehicle-types',
            'entityId': typeId,
            'operation': 'UPSERT',
            'payload': {'id': typeId, 'name': 'Camión', 'active': true},
          },
          {
            'entityType': 'financial-movements',
            'entityId': movement['id'],
            'operation': 'UPSERT',
            'payload': {...movement, 'amount': '40.00'},
          },
        ],
        'cursor': 'cursor-v2',
        'hasMore': false,
      });
      expect(await store.readEntities(scopeA, 'vehicles'), isEmpty);
      expect(await store.readEntities(scopeA, 'financial-movements'), [
        {...movement, 'amount': '40.00'},
      ]);
      expect(await store.readEntities(scopeA, 'vehicle-types'), [
        {'id': typeId, 'name': 'Camión', 'active': true},
      ]);
      expect((await store.checkpoint(scopeA))?.cursor, 'cursor-v2');

      await store.applyPull(scopeA, 'permissions-v1', resetResponse());
      expect(await store.readEntities(scopeA, 'financial-movements'), isEmpty);
    },
  );

  test('cifra comprobantes, limita edición al primer envío y conserva reintento idempotente', () async {
    final database = SyncDatabase.inMemory();
    final store = SyncStore(database, EncryptedPayloadCodec(MemoryKeyStore()));
    addTearDown(database.close);
    final original = Uint8List.fromList(utf8.encode('RECIBO PRIVADO ORIGINAL'));
    final replacement = Uint8List.fromList(utf8.encode('RECIBO PRIVADO NUEVO'));
    final firstAttachment = MovementAttachmentInput(
      id: '44444444-4444-4444-8444-444444444444',
      name: 'recibo.pdf',
      mime: 'application/pdf',
      size: original.length,
      checksum: 'a' * 64,
      bytes: original,
    );
    final secondAttachment = MovementAttachmentInput(
      id: '55555555-5555-4555-8555-555555555555',
      name: 'recibo-nuevo.pdf',
      mime: 'application/pdf',
      size: replacement.length,
      checksum: 'b' * 64,
      bytes: replacement,
    );

    await store.enqueue(
      scopeHash: scopeA,
      operationId: operationId,
      entityId: vehicleId,
      action: 'CREATE_MOVEMENT',
      payload: {'amount': '15.00'},
      attachment: firstAttachment,
    );
    final storedRow =
        await (database.select(database.pendingOperations)..where(
              (row) =>
                  row.scopeHash.equals(scopeA) &
                  row.operationId.equals(operationId),
            ))
            .getSingle();
    expect(
      utf8.decode(storedRow.encryptedAttachmentContent!, allowMalformed: true),
      isNot(contains('RECIBO PRIVADO ORIGINAL')),
    );
    expect(await store.attachmentBytes(scopeA, operationId), original);
    final saved = await store.editPending(
      scopeHash: scopeA,
      operationId: operationId,
      payload: {'amount': '20.00'},
      attachment: secondAttachment,
    );
    expect(saved, isTrue);
    expect((await store.pending(scopeA)).single.payload['amount'], '20.00');
    expect(await store.attachmentBytes(scopeA, operationId), replacement);

    await store.markSending(scopeA, operationId);
    expect(
      await store.editPending(
        scopeHash: scopeA,
        operationId: operationId,
        payload: {'amount': '25.00'},
      ),
      isFalse,
    );
    await store.markSynced(scopeA, operationId, {'status': 'APPLIED'});
    await store.markAttachmentError(
      scopeA,
      operationId,
      'ATTACHMENT_UPLOAD_FAILED',
    );
    expect(
      (await store.pending(
        scopeA,
        includeSynced: true,
      )).single.attachment?.errorCode,
      'ATTACHMENT_UPLOAD_FAILED',
    );
    await store.retryAttachment(scopeA, operationId);
    expect(
      (await store.pending(
        scopeA,
        includeSynced: true,
      )).single.attachment?.errorCode,
      isNull,
    );
    await store.markAttachmentUploaded(scopeA, operationId);
    expect(await store.attachmentBytes(scopeA, operationId), isNull);
    expect(
      (await store.pending(
        scopeA,
        includeSynced: true,
      )).single.attachment?.uploaded,
      isTrue,
    );
  });

  test('particiona por empresa, persiste outbox cifrado y lo conserva al limpiar caché', () async {
    final directory = await Directory.systemTemp.createTemp(
      'transporte-sync-test-',
    );
    final path = '${directory.path}${Platform.pathSeparator}offline.sqlite';
    final keys = MemoryKeyStore();
    final firstDatabase = SyncDatabase.atPath(path);
    final firstStore = SyncStore(firstDatabase, EncryptedPayloadCodec(keys));
    await firstStore.applyPull(scopeA, 'permissions-v1', resetResponse());
    await firstStore.applyPull(
      scopeB,
      'permissions-v1',
      resetResponse(plate: 'OTRA PLACA'),
    );

    expect(
      await firstStore.enqueue(
        scopeHash: scopeA,
        operationId: operationId,
        entityId: vehicleId,
        action: 'CREATE_MOVEMENT',
        payload: {'description': 'comprobante reservado', 'amount': '15.00'},
      ),
      isTrue,
    );
    expect(
      await firstStore.enqueue(
        scopeHash: scopeA,
        operationId: operationId,
        entityId: vehicleId,
        action: 'CREATE_MOVEMENT',
        payload: {'amount': '15.00', 'description': 'comprobante reservado'},
      ),
      isFalse,
    );
    await expectLater(
      firstStore.enqueue(
        scopeHash: scopeA,
        operationId: operationId,
        entityId: vehicleId,
        action: 'CREATE_MOVEMENT',
        payload: {'amount': '16.00', 'description': 'comprobante reservado'},
      ),
      throwsA(isA<OutboxConflict>()),
    );

    await firstStore.markSending(scopeA, operationId);
    await firstDatabase.close();
    final raw = await File(path).readAsBytes();
    final rawText = utf8.decode(raw, allowMalformed: true);
    expect(rawText, isNot(contains('PLACA PRIVADA')));
    expect(rawText, isNot(contains('comprobante reservado')));

    final reopenedDatabase = SyncDatabase.atPath(path);
    final reopenedStore = SyncStore(
      reopenedDatabase,
      EncryptedPayloadCodec(keys),
    );
    addTearDown(() async {
      await reopenedDatabase.close();
      await directory.delete(recursive: true);
    });
    await reopenedStore.recoverInterrupted(scopeA);
    expect(
      (await reopenedStore.readEntities(scopeA, 'vehicles')).single['plate'],
      'PLACA PRIVADA',
    );
    expect(
      (await reopenedStore.readEntities(scopeB, 'vehicles')).single['plate'],
      'OTRA PLACA',
    );
    final pending = await reopenedStore.pending(scopeA);
    expect(pending.single.status, OutboxStatus.pending);
    expect(pending.single.lastErrorCode, 'INTERRUPTED');

    await reopenedStore.markRetryable(scopeA, operationId, 'NETWORK_OR_SERVER');
    final retry = (await reopenedStore.pending(scopeA)).single;
    expect(retry.attempts, 1);
    expect(retry.nextAttemptAt!.isAfter(DateTime.now()), isTrue);

    await reopenedStore.clearCache(scopeA);
    expect(await reopenedStore.readEntities(scopeA, 'vehicles'), isEmpty);
    expect(
      (await reopenedStore.pending(scopeA)).single.operationId,
      operationId,
    );
    expect(
      (await reopenedStore.readEntities(scopeB, 'vehicles')).single['plate'],
      'OTRA PLACA',
    );
  });

  test(
    'rechaza ciphertext alterado sin borrar silenciosamente la caché',
    () async {
      final database = SyncDatabase.inMemory();
      final store = SyncStore(
        database,
        EncryptedPayloadCodec(MemoryKeyStore()),
      );
      addTearDown(database.close);
      await store.applyPull(scopeA, 'permissions-v1', resetResponse());
      final saved = (await database.select(database.cachedEntities).get())
          .where((row) => row.entityId == vehicleId)
          .single;
      final corrupted = Uint8List.fromList(saved.encryptedPayload);
      corrupted[corrupted.length - 1] ^= 0x01;
      await (database.update(database.cachedEntities)..where(
            (row) =>
                row.scopeHash.equals(scopeA) & row.entityId.equals(vehicleId),
          ))
          .write(CachedEntitiesCompanion(encryptedPayload: Value(corrupted)));

      await expectLater(
        store.readEntities(scopeA, 'vehicles'),
        throwsA(anything),
      );
      expect(
        await database
            .select(database.cachedEntities)
            .get()
            .then((rows) => rows.length),
        greaterThan(0),
      );
    },
  );
}
