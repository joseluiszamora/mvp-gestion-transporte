import 'dart:io';

import 'package:drift/drift.dart';
import 'package:drift/native.dart';
import 'package:path_provider/path_provider.dart';

part 'local_database.g.dart';

class CachedEntities extends Table {
  TextColumn get scopeHash => text()();
  TextColumn get entityType => text()();
  TextColumn get entityId => text()();
  BlobColumn get encryptedPayload => blob()();
  DateTimeColumn get fetchedAt => dateTime().withDefault(currentDateAndTime)();

  @override
  Set<Column<Object>> get primaryKey => {scopeHash, entityType, entityId};
}

class SyncCheckpoints extends Table {
  TextColumn get scopeHash => text()();
  TextColumn get cursor => text()();
  TextColumn get permissionHash => text()();
  DateTimeColumn get lastPullAt => dateTime()();

  @override
  Set<Column<Object>> get primaryKey => {scopeHash};
}

class PendingOperations extends Table {
  TextColumn get scopeHash => text()();
  TextColumn get operationId => text()();
  TextColumn get entityId => text()();
  TextColumn get action => text()();
  TextColumn get payloadHash => text()();
  BlobColumn get encryptedPayload => blob()();
  BlobColumn get encryptedResult => blob().nullable()();
  TextColumn get status => text()();
  IntColumn get attempts => integer().withDefault(const Constant(0))();
  TextColumn get lastErrorCode => text().nullable()();
  DateTimeColumn get nextAttemptAt => dateTime().nullable()();
  TextColumn get attachmentId => text().nullable()();
  BlobColumn get encryptedAttachmentMetadata => blob().nullable()();
  BlobColumn get encryptedAttachmentContent => blob().nullable()();
  BoolColumn get attachmentUploaded =>
      boolean().withDefault(const Constant(false))();
  TextColumn get attachmentErrorCode => text().nullable()();
  DateTimeColumn get createdAt => dateTime().withDefault(currentDateAndTime)();
  DateTimeColumn get updatedAt => dateTime().withDefault(currentDateAndTime)();

  @override
  Set<Column<Object>> get primaryKey => {scopeHash, operationId};
}

@DriftDatabase(tables: [CachedEntities, SyncCheckpoints, PendingOperations])
class SyncDatabase extends _$SyncDatabase {
  SyncDatabase(super.executor);

  factory SyncDatabase.open() => SyncDatabase(
    LazyDatabase(() async {
      final directory = await getApplicationSupportDirectory();
      final file = File(
        '${directory.path}${Platform.pathSeparator}gestion_transporte_offline_v1.sqlite',
      );
      return NativeDatabase.createInBackground(
        file,
        setup: (database) {
          database.execute('PRAGMA secure_delete = ON');
        },
      );
    }),
  );

  factory SyncDatabase.inMemory() => SyncDatabase(NativeDatabase.memory());

  factory SyncDatabase.atPath(String path) => SyncDatabase(
    NativeDatabase(
      File(path),
      setup: (database) {
        database.execute('PRAGMA secure_delete = ON');
      },
    ),
  );

  @override
  int get schemaVersion => 2;

  @override
  MigrationStrategy get migration => MigrationStrategy(
    onUpgrade: (m, from, to) async {
      if (from < 2) {
        await m.addColumn(pendingOperations, pendingOperations.attachmentId);
        await m.addColumn(
          pendingOperations,
          pendingOperations.encryptedAttachmentMetadata,
        );
        await m.addColumn(
          pendingOperations,
          pendingOperations.encryptedAttachmentContent,
        );
        await m.addColumn(
          pendingOperations,
          pendingOperations.attachmentUploaded,
        );
        await m.addColumn(
          pendingOperations,
          pendingOperations.attachmentErrorCode,
        );
      }
    },
    beforeOpen: (_) async => customStatement('PRAGMA secure_delete = ON'),
  );
}
