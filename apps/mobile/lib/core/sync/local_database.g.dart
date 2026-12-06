// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'local_database.dart';

// ignore_for_file: type=lint
class $CachedEntitiesTable extends CachedEntities
    with TableInfo<$CachedEntitiesTable, CachedEntity> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $CachedEntitiesTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _scopeHashMeta = const VerificationMeta(
    'scopeHash',
  );
  @override
  late final GeneratedColumn<String> scopeHash = GeneratedColumn<String>(
    'scope_hash',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _entityTypeMeta = const VerificationMeta(
    'entityType',
  );
  @override
  late final GeneratedColumn<String> entityType = GeneratedColumn<String>(
    'entity_type',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _entityIdMeta = const VerificationMeta(
    'entityId',
  );
  @override
  late final GeneratedColumn<String> entityId = GeneratedColumn<String>(
    'entity_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _encryptedPayloadMeta = const VerificationMeta(
    'encryptedPayload',
  );
  @override
  late final GeneratedColumn<Uint8List> encryptedPayload =
      GeneratedColumn<Uint8List>(
        'encrypted_payload',
        aliasedName,
        false,
        type: DriftSqlType.blob,
        requiredDuringInsert: true,
      );
  static const VerificationMeta _fetchedAtMeta = const VerificationMeta(
    'fetchedAt',
  );
  @override
  late final GeneratedColumn<DateTime> fetchedAt = GeneratedColumn<DateTime>(
    'fetched_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
    defaultValue: currentDateAndTime,
  );
  @override
  List<GeneratedColumn> get $columns => [
    scopeHash,
    entityType,
    entityId,
    encryptedPayload,
    fetchedAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'cached_entities';
  @override
  VerificationContext validateIntegrity(
    Insertable<CachedEntity> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('scope_hash')) {
      context.handle(
        _scopeHashMeta,
        scopeHash.isAcceptableOrUnknown(data['scope_hash']!, _scopeHashMeta),
      );
    } else if (isInserting) {
      context.missing(_scopeHashMeta);
    }
    if (data.containsKey('entity_type')) {
      context.handle(
        _entityTypeMeta,
        entityType.isAcceptableOrUnknown(data['entity_type']!, _entityTypeMeta),
      );
    } else if (isInserting) {
      context.missing(_entityTypeMeta);
    }
    if (data.containsKey('entity_id')) {
      context.handle(
        _entityIdMeta,
        entityId.isAcceptableOrUnknown(data['entity_id']!, _entityIdMeta),
      );
    } else if (isInserting) {
      context.missing(_entityIdMeta);
    }
    if (data.containsKey('encrypted_payload')) {
      context.handle(
        _encryptedPayloadMeta,
        encryptedPayload.isAcceptableOrUnknown(
          data['encrypted_payload']!,
          _encryptedPayloadMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_encryptedPayloadMeta);
    }
    if (data.containsKey('fetched_at')) {
      context.handle(
        _fetchedAtMeta,
        fetchedAt.isAcceptableOrUnknown(data['fetched_at']!, _fetchedAtMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {scopeHash, entityType, entityId};
  @override
  CachedEntity map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return CachedEntity(
      scopeHash: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}scope_hash'],
      )!,
      entityType: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}entity_type'],
      )!,
      entityId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}entity_id'],
      )!,
      encryptedPayload: attachedDatabase.typeMapping.read(
        DriftSqlType.blob,
        data['${effectivePrefix}encrypted_payload'],
      )!,
      fetchedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}fetched_at'],
      )!,
    );
  }

  @override
  $CachedEntitiesTable createAlias(String alias) {
    return $CachedEntitiesTable(attachedDatabase, alias);
  }
}

class CachedEntity extends DataClass implements Insertable<CachedEntity> {
  final String scopeHash;
  final String entityType;
  final String entityId;
  final Uint8List encryptedPayload;
  final DateTime fetchedAt;
  const CachedEntity({
    required this.scopeHash,
    required this.entityType,
    required this.entityId,
    required this.encryptedPayload,
    required this.fetchedAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['scope_hash'] = Variable<String>(scopeHash);
    map['entity_type'] = Variable<String>(entityType);
    map['entity_id'] = Variable<String>(entityId);
    map['encrypted_payload'] = Variable<Uint8List>(encryptedPayload);
    map['fetched_at'] = Variable<DateTime>(fetchedAt);
    return map;
  }

  CachedEntitiesCompanion toCompanion(bool nullToAbsent) {
    return CachedEntitiesCompanion(
      scopeHash: Value(scopeHash),
      entityType: Value(entityType),
      entityId: Value(entityId),
      encryptedPayload: Value(encryptedPayload),
      fetchedAt: Value(fetchedAt),
    );
  }

  factory CachedEntity.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return CachedEntity(
      scopeHash: serializer.fromJson<String>(json['scopeHash']),
      entityType: serializer.fromJson<String>(json['entityType']),
      entityId: serializer.fromJson<String>(json['entityId']),
      encryptedPayload: serializer.fromJson<Uint8List>(
        json['encryptedPayload'],
      ),
      fetchedAt: serializer.fromJson<DateTime>(json['fetchedAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'scopeHash': serializer.toJson<String>(scopeHash),
      'entityType': serializer.toJson<String>(entityType),
      'entityId': serializer.toJson<String>(entityId),
      'encryptedPayload': serializer.toJson<Uint8List>(encryptedPayload),
      'fetchedAt': serializer.toJson<DateTime>(fetchedAt),
    };
  }

  CachedEntity copyWith({
    String? scopeHash,
    String? entityType,
    String? entityId,
    Uint8List? encryptedPayload,
    DateTime? fetchedAt,
  }) => CachedEntity(
    scopeHash: scopeHash ?? this.scopeHash,
    entityType: entityType ?? this.entityType,
    entityId: entityId ?? this.entityId,
    encryptedPayload: encryptedPayload ?? this.encryptedPayload,
    fetchedAt: fetchedAt ?? this.fetchedAt,
  );
  CachedEntity copyWithCompanion(CachedEntitiesCompanion data) {
    return CachedEntity(
      scopeHash: data.scopeHash.present ? data.scopeHash.value : this.scopeHash,
      entityType: data.entityType.present
          ? data.entityType.value
          : this.entityType,
      entityId: data.entityId.present ? data.entityId.value : this.entityId,
      encryptedPayload: data.encryptedPayload.present
          ? data.encryptedPayload.value
          : this.encryptedPayload,
      fetchedAt: data.fetchedAt.present ? data.fetchedAt.value : this.fetchedAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('CachedEntity(')
          ..write('scopeHash: $scopeHash, ')
          ..write('entityType: $entityType, ')
          ..write('entityId: $entityId, ')
          ..write('encryptedPayload: $encryptedPayload, ')
          ..write('fetchedAt: $fetchedAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    scopeHash,
    entityType,
    entityId,
    $driftBlobEquality.hash(encryptedPayload),
    fetchedAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is CachedEntity &&
          other.scopeHash == this.scopeHash &&
          other.entityType == this.entityType &&
          other.entityId == this.entityId &&
          $driftBlobEquality.equals(
            other.encryptedPayload,
            this.encryptedPayload,
          ) &&
          other.fetchedAt == this.fetchedAt);
}

class CachedEntitiesCompanion extends UpdateCompanion<CachedEntity> {
  final Value<String> scopeHash;
  final Value<String> entityType;
  final Value<String> entityId;
  final Value<Uint8List> encryptedPayload;
  final Value<DateTime> fetchedAt;
  final Value<int> rowid;
  const CachedEntitiesCompanion({
    this.scopeHash = const Value.absent(),
    this.entityType = const Value.absent(),
    this.entityId = const Value.absent(),
    this.encryptedPayload = const Value.absent(),
    this.fetchedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  CachedEntitiesCompanion.insert({
    required String scopeHash,
    required String entityType,
    required String entityId,
    required Uint8List encryptedPayload,
    this.fetchedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : scopeHash = Value(scopeHash),
       entityType = Value(entityType),
       entityId = Value(entityId),
       encryptedPayload = Value(encryptedPayload);
  static Insertable<CachedEntity> custom({
    Expression<String>? scopeHash,
    Expression<String>? entityType,
    Expression<String>? entityId,
    Expression<Uint8List>? encryptedPayload,
    Expression<DateTime>? fetchedAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (scopeHash != null) 'scope_hash': scopeHash,
      if (entityType != null) 'entity_type': entityType,
      if (entityId != null) 'entity_id': entityId,
      if (encryptedPayload != null) 'encrypted_payload': encryptedPayload,
      if (fetchedAt != null) 'fetched_at': fetchedAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  CachedEntitiesCompanion copyWith({
    Value<String>? scopeHash,
    Value<String>? entityType,
    Value<String>? entityId,
    Value<Uint8List>? encryptedPayload,
    Value<DateTime>? fetchedAt,
    Value<int>? rowid,
  }) {
    return CachedEntitiesCompanion(
      scopeHash: scopeHash ?? this.scopeHash,
      entityType: entityType ?? this.entityType,
      entityId: entityId ?? this.entityId,
      encryptedPayload: encryptedPayload ?? this.encryptedPayload,
      fetchedAt: fetchedAt ?? this.fetchedAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (scopeHash.present) {
      map['scope_hash'] = Variable<String>(scopeHash.value);
    }
    if (entityType.present) {
      map['entity_type'] = Variable<String>(entityType.value);
    }
    if (entityId.present) {
      map['entity_id'] = Variable<String>(entityId.value);
    }
    if (encryptedPayload.present) {
      map['encrypted_payload'] = Variable<Uint8List>(encryptedPayload.value);
    }
    if (fetchedAt.present) {
      map['fetched_at'] = Variable<DateTime>(fetchedAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('CachedEntitiesCompanion(')
          ..write('scopeHash: $scopeHash, ')
          ..write('entityType: $entityType, ')
          ..write('entityId: $entityId, ')
          ..write('encryptedPayload: $encryptedPayload, ')
          ..write('fetchedAt: $fetchedAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $SyncCheckpointsTable extends SyncCheckpoints
    with TableInfo<$SyncCheckpointsTable, SyncCheckpoint> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $SyncCheckpointsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _scopeHashMeta = const VerificationMeta(
    'scopeHash',
  );
  @override
  late final GeneratedColumn<String> scopeHash = GeneratedColumn<String>(
    'scope_hash',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _cursorMeta = const VerificationMeta('cursor');
  @override
  late final GeneratedColumn<String> cursor = GeneratedColumn<String>(
    'cursor',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _permissionHashMeta = const VerificationMeta(
    'permissionHash',
  );
  @override
  late final GeneratedColumn<String> permissionHash = GeneratedColumn<String>(
    'permission_hash',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _lastPullAtMeta = const VerificationMeta(
    'lastPullAt',
  );
  @override
  late final GeneratedColumn<DateTime> lastPullAt = GeneratedColumn<DateTime>(
    'last_pull_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: true,
  );
  @override
  List<GeneratedColumn> get $columns => [
    scopeHash,
    cursor,
    permissionHash,
    lastPullAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'sync_checkpoints';
  @override
  VerificationContext validateIntegrity(
    Insertable<SyncCheckpoint> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('scope_hash')) {
      context.handle(
        _scopeHashMeta,
        scopeHash.isAcceptableOrUnknown(data['scope_hash']!, _scopeHashMeta),
      );
    } else if (isInserting) {
      context.missing(_scopeHashMeta);
    }
    if (data.containsKey('cursor')) {
      context.handle(
        _cursorMeta,
        cursor.isAcceptableOrUnknown(data['cursor']!, _cursorMeta),
      );
    } else if (isInserting) {
      context.missing(_cursorMeta);
    }
    if (data.containsKey('permission_hash')) {
      context.handle(
        _permissionHashMeta,
        permissionHash.isAcceptableOrUnknown(
          data['permission_hash']!,
          _permissionHashMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_permissionHashMeta);
    }
    if (data.containsKey('last_pull_at')) {
      context.handle(
        _lastPullAtMeta,
        lastPullAt.isAcceptableOrUnknown(
          data['last_pull_at']!,
          _lastPullAtMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_lastPullAtMeta);
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {scopeHash};
  @override
  SyncCheckpoint map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return SyncCheckpoint(
      scopeHash: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}scope_hash'],
      )!,
      cursor: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}cursor'],
      )!,
      permissionHash: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}permission_hash'],
      )!,
      lastPullAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}last_pull_at'],
      )!,
    );
  }

  @override
  $SyncCheckpointsTable createAlias(String alias) {
    return $SyncCheckpointsTable(attachedDatabase, alias);
  }
}

class SyncCheckpoint extends DataClass implements Insertable<SyncCheckpoint> {
  final String scopeHash;
  final String cursor;
  final String permissionHash;
  final DateTime lastPullAt;
  const SyncCheckpoint({
    required this.scopeHash,
    required this.cursor,
    required this.permissionHash,
    required this.lastPullAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['scope_hash'] = Variable<String>(scopeHash);
    map['cursor'] = Variable<String>(cursor);
    map['permission_hash'] = Variable<String>(permissionHash);
    map['last_pull_at'] = Variable<DateTime>(lastPullAt);
    return map;
  }

  SyncCheckpointsCompanion toCompanion(bool nullToAbsent) {
    return SyncCheckpointsCompanion(
      scopeHash: Value(scopeHash),
      cursor: Value(cursor),
      permissionHash: Value(permissionHash),
      lastPullAt: Value(lastPullAt),
    );
  }

  factory SyncCheckpoint.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return SyncCheckpoint(
      scopeHash: serializer.fromJson<String>(json['scopeHash']),
      cursor: serializer.fromJson<String>(json['cursor']),
      permissionHash: serializer.fromJson<String>(json['permissionHash']),
      lastPullAt: serializer.fromJson<DateTime>(json['lastPullAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'scopeHash': serializer.toJson<String>(scopeHash),
      'cursor': serializer.toJson<String>(cursor),
      'permissionHash': serializer.toJson<String>(permissionHash),
      'lastPullAt': serializer.toJson<DateTime>(lastPullAt),
    };
  }

  SyncCheckpoint copyWith({
    String? scopeHash,
    String? cursor,
    String? permissionHash,
    DateTime? lastPullAt,
  }) => SyncCheckpoint(
    scopeHash: scopeHash ?? this.scopeHash,
    cursor: cursor ?? this.cursor,
    permissionHash: permissionHash ?? this.permissionHash,
    lastPullAt: lastPullAt ?? this.lastPullAt,
  );
  SyncCheckpoint copyWithCompanion(SyncCheckpointsCompanion data) {
    return SyncCheckpoint(
      scopeHash: data.scopeHash.present ? data.scopeHash.value : this.scopeHash,
      cursor: data.cursor.present ? data.cursor.value : this.cursor,
      permissionHash: data.permissionHash.present
          ? data.permissionHash.value
          : this.permissionHash,
      lastPullAt: data.lastPullAt.present
          ? data.lastPullAt.value
          : this.lastPullAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('SyncCheckpoint(')
          ..write('scopeHash: $scopeHash, ')
          ..write('cursor: $cursor, ')
          ..write('permissionHash: $permissionHash, ')
          ..write('lastPullAt: $lastPullAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode =>
      Object.hash(scopeHash, cursor, permissionHash, lastPullAt);
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is SyncCheckpoint &&
          other.scopeHash == this.scopeHash &&
          other.cursor == this.cursor &&
          other.permissionHash == this.permissionHash &&
          other.lastPullAt == this.lastPullAt);
}

class SyncCheckpointsCompanion extends UpdateCompanion<SyncCheckpoint> {
  final Value<String> scopeHash;
  final Value<String> cursor;
  final Value<String> permissionHash;
  final Value<DateTime> lastPullAt;
  final Value<int> rowid;
  const SyncCheckpointsCompanion({
    this.scopeHash = const Value.absent(),
    this.cursor = const Value.absent(),
    this.permissionHash = const Value.absent(),
    this.lastPullAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  SyncCheckpointsCompanion.insert({
    required String scopeHash,
    required String cursor,
    required String permissionHash,
    required DateTime lastPullAt,
    this.rowid = const Value.absent(),
  }) : scopeHash = Value(scopeHash),
       cursor = Value(cursor),
       permissionHash = Value(permissionHash),
       lastPullAt = Value(lastPullAt);
  static Insertable<SyncCheckpoint> custom({
    Expression<String>? scopeHash,
    Expression<String>? cursor,
    Expression<String>? permissionHash,
    Expression<DateTime>? lastPullAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (scopeHash != null) 'scope_hash': scopeHash,
      if (cursor != null) 'cursor': cursor,
      if (permissionHash != null) 'permission_hash': permissionHash,
      if (lastPullAt != null) 'last_pull_at': lastPullAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  SyncCheckpointsCompanion copyWith({
    Value<String>? scopeHash,
    Value<String>? cursor,
    Value<String>? permissionHash,
    Value<DateTime>? lastPullAt,
    Value<int>? rowid,
  }) {
    return SyncCheckpointsCompanion(
      scopeHash: scopeHash ?? this.scopeHash,
      cursor: cursor ?? this.cursor,
      permissionHash: permissionHash ?? this.permissionHash,
      lastPullAt: lastPullAt ?? this.lastPullAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (scopeHash.present) {
      map['scope_hash'] = Variable<String>(scopeHash.value);
    }
    if (cursor.present) {
      map['cursor'] = Variable<String>(cursor.value);
    }
    if (permissionHash.present) {
      map['permission_hash'] = Variable<String>(permissionHash.value);
    }
    if (lastPullAt.present) {
      map['last_pull_at'] = Variable<DateTime>(lastPullAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('SyncCheckpointsCompanion(')
          ..write('scopeHash: $scopeHash, ')
          ..write('cursor: $cursor, ')
          ..write('permissionHash: $permissionHash, ')
          ..write('lastPullAt: $lastPullAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

class $PendingOperationsTable extends PendingOperations
    with TableInfo<$PendingOperationsTable, PendingOperation> {
  @override
  final GeneratedDatabase attachedDatabase;
  final String? _alias;
  $PendingOperationsTable(this.attachedDatabase, [this._alias]);
  static const VerificationMeta _scopeHashMeta = const VerificationMeta(
    'scopeHash',
  );
  @override
  late final GeneratedColumn<String> scopeHash = GeneratedColumn<String>(
    'scope_hash',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _operationIdMeta = const VerificationMeta(
    'operationId',
  );
  @override
  late final GeneratedColumn<String> operationId = GeneratedColumn<String>(
    'operation_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _entityIdMeta = const VerificationMeta(
    'entityId',
  );
  @override
  late final GeneratedColumn<String> entityId = GeneratedColumn<String>(
    'entity_id',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _actionMeta = const VerificationMeta('action');
  @override
  late final GeneratedColumn<String> action = GeneratedColumn<String>(
    'action',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _payloadHashMeta = const VerificationMeta(
    'payloadHash',
  );
  @override
  late final GeneratedColumn<String> payloadHash = GeneratedColumn<String>(
    'payload_hash',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _encryptedPayloadMeta = const VerificationMeta(
    'encryptedPayload',
  );
  @override
  late final GeneratedColumn<Uint8List> encryptedPayload =
      GeneratedColumn<Uint8List>(
        'encrypted_payload',
        aliasedName,
        false,
        type: DriftSqlType.blob,
        requiredDuringInsert: true,
      );
  static const VerificationMeta _encryptedResultMeta = const VerificationMeta(
    'encryptedResult',
  );
  @override
  late final GeneratedColumn<Uint8List> encryptedResult =
      GeneratedColumn<Uint8List>(
        'encrypted_result',
        aliasedName,
        true,
        type: DriftSqlType.blob,
        requiredDuringInsert: false,
      );
  static const VerificationMeta _statusMeta = const VerificationMeta('status');
  @override
  late final GeneratedColumn<String> status = GeneratedColumn<String>(
    'status',
    aliasedName,
    false,
    type: DriftSqlType.string,
    requiredDuringInsert: true,
  );
  static const VerificationMeta _attemptsMeta = const VerificationMeta(
    'attempts',
  );
  @override
  late final GeneratedColumn<int> attempts = GeneratedColumn<int>(
    'attempts',
    aliasedName,
    false,
    type: DriftSqlType.int,
    requiredDuringInsert: false,
    defaultValue: const Constant(0),
  );
  static const VerificationMeta _lastErrorCodeMeta = const VerificationMeta(
    'lastErrorCode',
  );
  @override
  late final GeneratedColumn<String> lastErrorCode = GeneratedColumn<String>(
    'last_error_code',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _nextAttemptAtMeta = const VerificationMeta(
    'nextAttemptAt',
  );
  @override
  late final GeneratedColumn<DateTime> nextAttemptAt =
      GeneratedColumn<DateTime>(
        'next_attempt_at',
        aliasedName,
        true,
        type: DriftSqlType.dateTime,
        requiredDuringInsert: false,
      );
  static const VerificationMeta _attachmentIdMeta = const VerificationMeta(
    'attachmentId',
  );
  @override
  late final GeneratedColumn<String> attachmentId = GeneratedColumn<String>(
    'attachment_id',
    aliasedName,
    true,
    type: DriftSqlType.string,
    requiredDuringInsert: false,
  );
  static const VerificationMeta _encryptedAttachmentMetadataMeta =
      const VerificationMeta('encryptedAttachmentMetadata');
  @override
  late final GeneratedColumn<Uint8List> encryptedAttachmentMetadata =
      GeneratedColumn<Uint8List>(
        'encrypted_attachment_metadata',
        aliasedName,
        true,
        type: DriftSqlType.blob,
        requiredDuringInsert: false,
      );
  static const VerificationMeta _encryptedAttachmentContentMeta =
      const VerificationMeta('encryptedAttachmentContent');
  @override
  late final GeneratedColumn<Uint8List> encryptedAttachmentContent =
      GeneratedColumn<Uint8List>(
        'encrypted_attachment_content',
        aliasedName,
        true,
        type: DriftSqlType.blob,
        requiredDuringInsert: false,
      );
  static const VerificationMeta _attachmentUploadedMeta =
      const VerificationMeta('attachmentUploaded');
  @override
  late final GeneratedColumn<bool> attachmentUploaded = GeneratedColumn<bool>(
    'attachment_uploaded',
    aliasedName,
    false,
    type: DriftSqlType.bool,
    requiredDuringInsert: false,
    defaultConstraints: GeneratedColumn.constraintIsAlways(
      'CHECK ("attachment_uploaded" IN (0, 1))',
    ),
    defaultValue: const Constant(false),
  );
  static const VerificationMeta _attachmentErrorCodeMeta =
      const VerificationMeta('attachmentErrorCode');
  @override
  late final GeneratedColumn<String> attachmentErrorCode =
      GeneratedColumn<String>(
        'attachment_error_code',
        aliasedName,
        true,
        type: DriftSqlType.string,
        requiredDuringInsert: false,
      );
  static const VerificationMeta _createdAtMeta = const VerificationMeta(
    'createdAt',
  );
  @override
  late final GeneratedColumn<DateTime> createdAt = GeneratedColumn<DateTime>(
    'created_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
    defaultValue: currentDateAndTime,
  );
  static const VerificationMeta _updatedAtMeta = const VerificationMeta(
    'updatedAt',
  );
  @override
  late final GeneratedColumn<DateTime> updatedAt = GeneratedColumn<DateTime>(
    'updated_at',
    aliasedName,
    false,
    type: DriftSqlType.dateTime,
    requiredDuringInsert: false,
    defaultValue: currentDateAndTime,
  );
  @override
  List<GeneratedColumn> get $columns => [
    scopeHash,
    operationId,
    entityId,
    action,
    payloadHash,
    encryptedPayload,
    encryptedResult,
    status,
    attempts,
    lastErrorCode,
    nextAttemptAt,
    attachmentId,
    encryptedAttachmentMetadata,
    encryptedAttachmentContent,
    attachmentUploaded,
    attachmentErrorCode,
    createdAt,
    updatedAt,
  ];
  @override
  String get aliasedName => _alias ?? actualTableName;
  @override
  String get actualTableName => $name;
  static const String $name = 'pending_operations';
  @override
  VerificationContext validateIntegrity(
    Insertable<PendingOperation> instance, {
    bool isInserting = false,
  }) {
    final context = VerificationContext();
    final data = instance.toColumns(true);
    if (data.containsKey('scope_hash')) {
      context.handle(
        _scopeHashMeta,
        scopeHash.isAcceptableOrUnknown(data['scope_hash']!, _scopeHashMeta),
      );
    } else if (isInserting) {
      context.missing(_scopeHashMeta);
    }
    if (data.containsKey('operation_id')) {
      context.handle(
        _operationIdMeta,
        operationId.isAcceptableOrUnknown(
          data['operation_id']!,
          _operationIdMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_operationIdMeta);
    }
    if (data.containsKey('entity_id')) {
      context.handle(
        _entityIdMeta,
        entityId.isAcceptableOrUnknown(data['entity_id']!, _entityIdMeta),
      );
    } else if (isInserting) {
      context.missing(_entityIdMeta);
    }
    if (data.containsKey('action')) {
      context.handle(
        _actionMeta,
        action.isAcceptableOrUnknown(data['action']!, _actionMeta),
      );
    } else if (isInserting) {
      context.missing(_actionMeta);
    }
    if (data.containsKey('payload_hash')) {
      context.handle(
        _payloadHashMeta,
        payloadHash.isAcceptableOrUnknown(
          data['payload_hash']!,
          _payloadHashMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_payloadHashMeta);
    }
    if (data.containsKey('encrypted_payload')) {
      context.handle(
        _encryptedPayloadMeta,
        encryptedPayload.isAcceptableOrUnknown(
          data['encrypted_payload']!,
          _encryptedPayloadMeta,
        ),
      );
    } else if (isInserting) {
      context.missing(_encryptedPayloadMeta);
    }
    if (data.containsKey('encrypted_result')) {
      context.handle(
        _encryptedResultMeta,
        encryptedResult.isAcceptableOrUnknown(
          data['encrypted_result']!,
          _encryptedResultMeta,
        ),
      );
    }
    if (data.containsKey('status')) {
      context.handle(
        _statusMeta,
        status.isAcceptableOrUnknown(data['status']!, _statusMeta),
      );
    } else if (isInserting) {
      context.missing(_statusMeta);
    }
    if (data.containsKey('attempts')) {
      context.handle(
        _attemptsMeta,
        attempts.isAcceptableOrUnknown(data['attempts']!, _attemptsMeta),
      );
    }
    if (data.containsKey('last_error_code')) {
      context.handle(
        _lastErrorCodeMeta,
        lastErrorCode.isAcceptableOrUnknown(
          data['last_error_code']!,
          _lastErrorCodeMeta,
        ),
      );
    }
    if (data.containsKey('next_attempt_at')) {
      context.handle(
        _nextAttemptAtMeta,
        nextAttemptAt.isAcceptableOrUnknown(
          data['next_attempt_at']!,
          _nextAttemptAtMeta,
        ),
      );
    }
    if (data.containsKey('attachment_id')) {
      context.handle(
        _attachmentIdMeta,
        attachmentId.isAcceptableOrUnknown(
          data['attachment_id']!,
          _attachmentIdMeta,
        ),
      );
    }
    if (data.containsKey('encrypted_attachment_metadata')) {
      context.handle(
        _encryptedAttachmentMetadataMeta,
        encryptedAttachmentMetadata.isAcceptableOrUnknown(
          data['encrypted_attachment_metadata']!,
          _encryptedAttachmentMetadataMeta,
        ),
      );
    }
    if (data.containsKey('encrypted_attachment_content')) {
      context.handle(
        _encryptedAttachmentContentMeta,
        encryptedAttachmentContent.isAcceptableOrUnknown(
          data['encrypted_attachment_content']!,
          _encryptedAttachmentContentMeta,
        ),
      );
    }
    if (data.containsKey('attachment_uploaded')) {
      context.handle(
        _attachmentUploadedMeta,
        attachmentUploaded.isAcceptableOrUnknown(
          data['attachment_uploaded']!,
          _attachmentUploadedMeta,
        ),
      );
    }
    if (data.containsKey('attachment_error_code')) {
      context.handle(
        _attachmentErrorCodeMeta,
        attachmentErrorCode.isAcceptableOrUnknown(
          data['attachment_error_code']!,
          _attachmentErrorCodeMeta,
        ),
      );
    }
    if (data.containsKey('created_at')) {
      context.handle(
        _createdAtMeta,
        createdAt.isAcceptableOrUnknown(data['created_at']!, _createdAtMeta),
      );
    }
    if (data.containsKey('updated_at')) {
      context.handle(
        _updatedAtMeta,
        updatedAt.isAcceptableOrUnknown(data['updated_at']!, _updatedAtMeta),
      );
    }
    return context;
  }

  @override
  Set<GeneratedColumn> get $primaryKey => {scopeHash, operationId};
  @override
  PendingOperation map(Map<String, dynamic> data, {String? tablePrefix}) {
    final effectivePrefix = tablePrefix != null ? '$tablePrefix.' : '';
    return PendingOperation(
      scopeHash: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}scope_hash'],
      )!,
      operationId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}operation_id'],
      )!,
      entityId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}entity_id'],
      )!,
      action: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}action'],
      )!,
      payloadHash: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}payload_hash'],
      )!,
      encryptedPayload: attachedDatabase.typeMapping.read(
        DriftSqlType.blob,
        data['${effectivePrefix}encrypted_payload'],
      )!,
      encryptedResult: attachedDatabase.typeMapping.read(
        DriftSqlType.blob,
        data['${effectivePrefix}encrypted_result'],
      ),
      status: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}status'],
      )!,
      attempts: attachedDatabase.typeMapping.read(
        DriftSqlType.int,
        data['${effectivePrefix}attempts'],
      )!,
      lastErrorCode: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}last_error_code'],
      ),
      nextAttemptAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}next_attempt_at'],
      ),
      attachmentId: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}attachment_id'],
      ),
      encryptedAttachmentMetadata: attachedDatabase.typeMapping.read(
        DriftSqlType.blob,
        data['${effectivePrefix}encrypted_attachment_metadata'],
      ),
      encryptedAttachmentContent: attachedDatabase.typeMapping.read(
        DriftSqlType.blob,
        data['${effectivePrefix}encrypted_attachment_content'],
      ),
      attachmentUploaded: attachedDatabase.typeMapping.read(
        DriftSqlType.bool,
        data['${effectivePrefix}attachment_uploaded'],
      )!,
      attachmentErrorCode: attachedDatabase.typeMapping.read(
        DriftSqlType.string,
        data['${effectivePrefix}attachment_error_code'],
      ),
      createdAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}created_at'],
      )!,
      updatedAt: attachedDatabase.typeMapping.read(
        DriftSqlType.dateTime,
        data['${effectivePrefix}updated_at'],
      )!,
    );
  }

  @override
  $PendingOperationsTable createAlias(String alias) {
    return $PendingOperationsTable(attachedDatabase, alias);
  }
}

class PendingOperation extends DataClass
    implements Insertable<PendingOperation> {
  final String scopeHash;
  final String operationId;
  final String entityId;
  final String action;
  final String payloadHash;
  final Uint8List encryptedPayload;
  final Uint8List? encryptedResult;
  final String status;
  final int attempts;
  final String? lastErrorCode;
  final DateTime? nextAttemptAt;
  final String? attachmentId;
  final Uint8List? encryptedAttachmentMetadata;
  final Uint8List? encryptedAttachmentContent;
  final bool attachmentUploaded;
  final String? attachmentErrorCode;
  final DateTime createdAt;
  final DateTime updatedAt;
  const PendingOperation({
    required this.scopeHash,
    required this.operationId,
    required this.entityId,
    required this.action,
    required this.payloadHash,
    required this.encryptedPayload,
    this.encryptedResult,
    required this.status,
    required this.attempts,
    this.lastErrorCode,
    this.nextAttemptAt,
    this.attachmentId,
    this.encryptedAttachmentMetadata,
    this.encryptedAttachmentContent,
    required this.attachmentUploaded,
    this.attachmentErrorCode,
    required this.createdAt,
    required this.updatedAt,
  });
  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    map['scope_hash'] = Variable<String>(scopeHash);
    map['operation_id'] = Variable<String>(operationId);
    map['entity_id'] = Variable<String>(entityId);
    map['action'] = Variable<String>(action);
    map['payload_hash'] = Variable<String>(payloadHash);
    map['encrypted_payload'] = Variable<Uint8List>(encryptedPayload);
    if (!nullToAbsent || encryptedResult != null) {
      map['encrypted_result'] = Variable<Uint8List>(encryptedResult);
    }
    map['status'] = Variable<String>(status);
    map['attempts'] = Variable<int>(attempts);
    if (!nullToAbsent || lastErrorCode != null) {
      map['last_error_code'] = Variable<String>(lastErrorCode);
    }
    if (!nullToAbsent || nextAttemptAt != null) {
      map['next_attempt_at'] = Variable<DateTime>(nextAttemptAt);
    }
    if (!nullToAbsent || attachmentId != null) {
      map['attachment_id'] = Variable<String>(attachmentId);
    }
    if (!nullToAbsent || encryptedAttachmentMetadata != null) {
      map['encrypted_attachment_metadata'] = Variable<Uint8List>(
        encryptedAttachmentMetadata,
      );
    }
    if (!nullToAbsent || encryptedAttachmentContent != null) {
      map['encrypted_attachment_content'] = Variable<Uint8List>(
        encryptedAttachmentContent,
      );
    }
    map['attachment_uploaded'] = Variable<bool>(attachmentUploaded);
    if (!nullToAbsent || attachmentErrorCode != null) {
      map['attachment_error_code'] = Variable<String>(attachmentErrorCode);
    }
    map['created_at'] = Variable<DateTime>(createdAt);
    map['updated_at'] = Variable<DateTime>(updatedAt);
    return map;
  }

  PendingOperationsCompanion toCompanion(bool nullToAbsent) {
    return PendingOperationsCompanion(
      scopeHash: Value(scopeHash),
      operationId: Value(operationId),
      entityId: Value(entityId),
      action: Value(action),
      payloadHash: Value(payloadHash),
      encryptedPayload: Value(encryptedPayload),
      encryptedResult: encryptedResult == null && nullToAbsent
          ? const Value.absent()
          : Value(encryptedResult),
      status: Value(status),
      attempts: Value(attempts),
      lastErrorCode: lastErrorCode == null && nullToAbsent
          ? const Value.absent()
          : Value(lastErrorCode),
      nextAttemptAt: nextAttemptAt == null && nullToAbsent
          ? const Value.absent()
          : Value(nextAttemptAt),
      attachmentId: attachmentId == null && nullToAbsent
          ? const Value.absent()
          : Value(attachmentId),
      encryptedAttachmentMetadata:
          encryptedAttachmentMetadata == null && nullToAbsent
          ? const Value.absent()
          : Value(encryptedAttachmentMetadata),
      encryptedAttachmentContent:
          encryptedAttachmentContent == null && nullToAbsent
          ? const Value.absent()
          : Value(encryptedAttachmentContent),
      attachmentUploaded: Value(attachmentUploaded),
      attachmentErrorCode: attachmentErrorCode == null && nullToAbsent
          ? const Value.absent()
          : Value(attachmentErrorCode),
      createdAt: Value(createdAt),
      updatedAt: Value(updatedAt),
    );
  }

  factory PendingOperation.fromJson(
    Map<String, dynamic> json, {
    ValueSerializer? serializer,
  }) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return PendingOperation(
      scopeHash: serializer.fromJson<String>(json['scopeHash']),
      operationId: serializer.fromJson<String>(json['operationId']),
      entityId: serializer.fromJson<String>(json['entityId']),
      action: serializer.fromJson<String>(json['action']),
      payloadHash: serializer.fromJson<String>(json['payloadHash']),
      encryptedPayload: serializer.fromJson<Uint8List>(
        json['encryptedPayload'],
      ),
      encryptedResult: serializer.fromJson<Uint8List?>(json['encryptedResult']),
      status: serializer.fromJson<String>(json['status']),
      attempts: serializer.fromJson<int>(json['attempts']),
      lastErrorCode: serializer.fromJson<String?>(json['lastErrorCode']),
      nextAttemptAt: serializer.fromJson<DateTime?>(json['nextAttemptAt']),
      attachmentId: serializer.fromJson<String?>(json['attachmentId']),
      encryptedAttachmentMetadata: serializer.fromJson<Uint8List?>(
        json['encryptedAttachmentMetadata'],
      ),
      encryptedAttachmentContent: serializer.fromJson<Uint8List?>(
        json['encryptedAttachmentContent'],
      ),
      attachmentUploaded: serializer.fromJson<bool>(json['attachmentUploaded']),
      attachmentErrorCode: serializer.fromJson<String?>(
        json['attachmentErrorCode'],
      ),
      createdAt: serializer.fromJson<DateTime>(json['createdAt']),
      updatedAt: serializer.fromJson<DateTime>(json['updatedAt']),
    );
  }
  @override
  Map<String, dynamic> toJson({ValueSerializer? serializer}) {
    serializer ??= driftRuntimeOptions.defaultSerializer;
    return <String, dynamic>{
      'scopeHash': serializer.toJson<String>(scopeHash),
      'operationId': serializer.toJson<String>(operationId),
      'entityId': serializer.toJson<String>(entityId),
      'action': serializer.toJson<String>(action),
      'payloadHash': serializer.toJson<String>(payloadHash),
      'encryptedPayload': serializer.toJson<Uint8List>(encryptedPayload),
      'encryptedResult': serializer.toJson<Uint8List?>(encryptedResult),
      'status': serializer.toJson<String>(status),
      'attempts': serializer.toJson<int>(attempts),
      'lastErrorCode': serializer.toJson<String?>(lastErrorCode),
      'nextAttemptAt': serializer.toJson<DateTime?>(nextAttemptAt),
      'attachmentId': serializer.toJson<String?>(attachmentId),
      'encryptedAttachmentMetadata': serializer.toJson<Uint8List?>(
        encryptedAttachmentMetadata,
      ),
      'encryptedAttachmentContent': serializer.toJson<Uint8List?>(
        encryptedAttachmentContent,
      ),
      'attachmentUploaded': serializer.toJson<bool>(attachmentUploaded),
      'attachmentErrorCode': serializer.toJson<String?>(attachmentErrorCode),
      'createdAt': serializer.toJson<DateTime>(createdAt),
      'updatedAt': serializer.toJson<DateTime>(updatedAt),
    };
  }

  PendingOperation copyWith({
    String? scopeHash,
    String? operationId,
    String? entityId,
    String? action,
    String? payloadHash,
    Uint8List? encryptedPayload,
    Value<Uint8List?> encryptedResult = const Value.absent(),
    String? status,
    int? attempts,
    Value<String?> lastErrorCode = const Value.absent(),
    Value<DateTime?> nextAttemptAt = const Value.absent(),
    Value<String?> attachmentId = const Value.absent(),
    Value<Uint8List?> encryptedAttachmentMetadata = const Value.absent(),
    Value<Uint8List?> encryptedAttachmentContent = const Value.absent(),
    bool? attachmentUploaded,
    Value<String?> attachmentErrorCode = const Value.absent(),
    DateTime? createdAt,
    DateTime? updatedAt,
  }) => PendingOperation(
    scopeHash: scopeHash ?? this.scopeHash,
    operationId: operationId ?? this.operationId,
    entityId: entityId ?? this.entityId,
    action: action ?? this.action,
    payloadHash: payloadHash ?? this.payloadHash,
    encryptedPayload: encryptedPayload ?? this.encryptedPayload,
    encryptedResult: encryptedResult.present
        ? encryptedResult.value
        : this.encryptedResult,
    status: status ?? this.status,
    attempts: attempts ?? this.attempts,
    lastErrorCode: lastErrorCode.present
        ? lastErrorCode.value
        : this.lastErrorCode,
    nextAttemptAt: nextAttemptAt.present
        ? nextAttemptAt.value
        : this.nextAttemptAt,
    attachmentId: attachmentId.present ? attachmentId.value : this.attachmentId,
    encryptedAttachmentMetadata: encryptedAttachmentMetadata.present
        ? encryptedAttachmentMetadata.value
        : this.encryptedAttachmentMetadata,
    encryptedAttachmentContent: encryptedAttachmentContent.present
        ? encryptedAttachmentContent.value
        : this.encryptedAttachmentContent,
    attachmentUploaded: attachmentUploaded ?? this.attachmentUploaded,
    attachmentErrorCode: attachmentErrorCode.present
        ? attachmentErrorCode.value
        : this.attachmentErrorCode,
    createdAt: createdAt ?? this.createdAt,
    updatedAt: updatedAt ?? this.updatedAt,
  );
  PendingOperation copyWithCompanion(PendingOperationsCompanion data) {
    return PendingOperation(
      scopeHash: data.scopeHash.present ? data.scopeHash.value : this.scopeHash,
      operationId: data.operationId.present
          ? data.operationId.value
          : this.operationId,
      entityId: data.entityId.present ? data.entityId.value : this.entityId,
      action: data.action.present ? data.action.value : this.action,
      payloadHash: data.payloadHash.present
          ? data.payloadHash.value
          : this.payloadHash,
      encryptedPayload: data.encryptedPayload.present
          ? data.encryptedPayload.value
          : this.encryptedPayload,
      encryptedResult: data.encryptedResult.present
          ? data.encryptedResult.value
          : this.encryptedResult,
      status: data.status.present ? data.status.value : this.status,
      attempts: data.attempts.present ? data.attempts.value : this.attempts,
      lastErrorCode: data.lastErrorCode.present
          ? data.lastErrorCode.value
          : this.lastErrorCode,
      nextAttemptAt: data.nextAttemptAt.present
          ? data.nextAttemptAt.value
          : this.nextAttemptAt,
      attachmentId: data.attachmentId.present
          ? data.attachmentId.value
          : this.attachmentId,
      encryptedAttachmentMetadata: data.encryptedAttachmentMetadata.present
          ? data.encryptedAttachmentMetadata.value
          : this.encryptedAttachmentMetadata,
      encryptedAttachmentContent: data.encryptedAttachmentContent.present
          ? data.encryptedAttachmentContent.value
          : this.encryptedAttachmentContent,
      attachmentUploaded: data.attachmentUploaded.present
          ? data.attachmentUploaded.value
          : this.attachmentUploaded,
      attachmentErrorCode: data.attachmentErrorCode.present
          ? data.attachmentErrorCode.value
          : this.attachmentErrorCode,
      createdAt: data.createdAt.present ? data.createdAt.value : this.createdAt,
      updatedAt: data.updatedAt.present ? data.updatedAt.value : this.updatedAt,
    );
  }

  @override
  String toString() {
    return (StringBuffer('PendingOperation(')
          ..write('scopeHash: $scopeHash, ')
          ..write('operationId: $operationId, ')
          ..write('entityId: $entityId, ')
          ..write('action: $action, ')
          ..write('payloadHash: $payloadHash, ')
          ..write('encryptedPayload: $encryptedPayload, ')
          ..write('encryptedResult: $encryptedResult, ')
          ..write('status: $status, ')
          ..write('attempts: $attempts, ')
          ..write('lastErrorCode: $lastErrorCode, ')
          ..write('nextAttemptAt: $nextAttemptAt, ')
          ..write('attachmentId: $attachmentId, ')
          ..write('encryptedAttachmentMetadata: $encryptedAttachmentMetadata, ')
          ..write('encryptedAttachmentContent: $encryptedAttachmentContent, ')
          ..write('attachmentUploaded: $attachmentUploaded, ')
          ..write('attachmentErrorCode: $attachmentErrorCode, ')
          ..write('createdAt: $createdAt, ')
          ..write('updatedAt: $updatedAt')
          ..write(')'))
        .toString();
  }

  @override
  int get hashCode => Object.hash(
    scopeHash,
    operationId,
    entityId,
    action,
    payloadHash,
    $driftBlobEquality.hash(encryptedPayload),
    $driftBlobEquality.hash(encryptedResult),
    status,
    attempts,
    lastErrorCode,
    nextAttemptAt,
    attachmentId,
    $driftBlobEquality.hash(encryptedAttachmentMetadata),
    $driftBlobEquality.hash(encryptedAttachmentContent),
    attachmentUploaded,
    attachmentErrorCode,
    createdAt,
    updatedAt,
  );
  @override
  bool operator ==(Object other) =>
      identical(this, other) ||
      (other is PendingOperation &&
          other.scopeHash == this.scopeHash &&
          other.operationId == this.operationId &&
          other.entityId == this.entityId &&
          other.action == this.action &&
          other.payloadHash == this.payloadHash &&
          $driftBlobEquality.equals(
            other.encryptedPayload,
            this.encryptedPayload,
          ) &&
          $driftBlobEquality.equals(
            other.encryptedResult,
            this.encryptedResult,
          ) &&
          other.status == this.status &&
          other.attempts == this.attempts &&
          other.lastErrorCode == this.lastErrorCode &&
          other.nextAttemptAt == this.nextAttemptAt &&
          other.attachmentId == this.attachmentId &&
          $driftBlobEquality.equals(
            other.encryptedAttachmentMetadata,
            this.encryptedAttachmentMetadata,
          ) &&
          $driftBlobEquality.equals(
            other.encryptedAttachmentContent,
            this.encryptedAttachmentContent,
          ) &&
          other.attachmentUploaded == this.attachmentUploaded &&
          other.attachmentErrorCode == this.attachmentErrorCode &&
          other.createdAt == this.createdAt &&
          other.updatedAt == this.updatedAt);
}

class PendingOperationsCompanion extends UpdateCompanion<PendingOperation> {
  final Value<String> scopeHash;
  final Value<String> operationId;
  final Value<String> entityId;
  final Value<String> action;
  final Value<String> payloadHash;
  final Value<Uint8List> encryptedPayload;
  final Value<Uint8List?> encryptedResult;
  final Value<String> status;
  final Value<int> attempts;
  final Value<String?> lastErrorCode;
  final Value<DateTime?> nextAttemptAt;
  final Value<String?> attachmentId;
  final Value<Uint8List?> encryptedAttachmentMetadata;
  final Value<Uint8List?> encryptedAttachmentContent;
  final Value<bool> attachmentUploaded;
  final Value<String?> attachmentErrorCode;
  final Value<DateTime> createdAt;
  final Value<DateTime> updatedAt;
  final Value<int> rowid;
  const PendingOperationsCompanion({
    this.scopeHash = const Value.absent(),
    this.operationId = const Value.absent(),
    this.entityId = const Value.absent(),
    this.action = const Value.absent(),
    this.payloadHash = const Value.absent(),
    this.encryptedPayload = const Value.absent(),
    this.encryptedResult = const Value.absent(),
    this.status = const Value.absent(),
    this.attempts = const Value.absent(),
    this.lastErrorCode = const Value.absent(),
    this.nextAttemptAt = const Value.absent(),
    this.attachmentId = const Value.absent(),
    this.encryptedAttachmentMetadata = const Value.absent(),
    this.encryptedAttachmentContent = const Value.absent(),
    this.attachmentUploaded = const Value.absent(),
    this.attachmentErrorCode = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.updatedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  });
  PendingOperationsCompanion.insert({
    required String scopeHash,
    required String operationId,
    required String entityId,
    required String action,
    required String payloadHash,
    required Uint8List encryptedPayload,
    this.encryptedResult = const Value.absent(),
    required String status,
    this.attempts = const Value.absent(),
    this.lastErrorCode = const Value.absent(),
    this.nextAttemptAt = const Value.absent(),
    this.attachmentId = const Value.absent(),
    this.encryptedAttachmentMetadata = const Value.absent(),
    this.encryptedAttachmentContent = const Value.absent(),
    this.attachmentUploaded = const Value.absent(),
    this.attachmentErrorCode = const Value.absent(),
    this.createdAt = const Value.absent(),
    this.updatedAt = const Value.absent(),
    this.rowid = const Value.absent(),
  }) : scopeHash = Value(scopeHash),
       operationId = Value(operationId),
       entityId = Value(entityId),
       action = Value(action),
       payloadHash = Value(payloadHash),
       encryptedPayload = Value(encryptedPayload),
       status = Value(status);
  static Insertable<PendingOperation> custom({
    Expression<String>? scopeHash,
    Expression<String>? operationId,
    Expression<String>? entityId,
    Expression<String>? action,
    Expression<String>? payloadHash,
    Expression<Uint8List>? encryptedPayload,
    Expression<Uint8List>? encryptedResult,
    Expression<String>? status,
    Expression<int>? attempts,
    Expression<String>? lastErrorCode,
    Expression<DateTime>? nextAttemptAt,
    Expression<String>? attachmentId,
    Expression<Uint8List>? encryptedAttachmentMetadata,
    Expression<Uint8List>? encryptedAttachmentContent,
    Expression<bool>? attachmentUploaded,
    Expression<String>? attachmentErrorCode,
    Expression<DateTime>? createdAt,
    Expression<DateTime>? updatedAt,
    Expression<int>? rowid,
  }) {
    return RawValuesInsertable({
      if (scopeHash != null) 'scope_hash': scopeHash,
      if (operationId != null) 'operation_id': operationId,
      if (entityId != null) 'entity_id': entityId,
      if (action != null) 'action': action,
      if (payloadHash != null) 'payload_hash': payloadHash,
      if (encryptedPayload != null) 'encrypted_payload': encryptedPayload,
      if (encryptedResult != null) 'encrypted_result': encryptedResult,
      if (status != null) 'status': status,
      if (attempts != null) 'attempts': attempts,
      if (lastErrorCode != null) 'last_error_code': lastErrorCode,
      if (nextAttemptAt != null) 'next_attempt_at': nextAttemptAt,
      if (attachmentId != null) 'attachment_id': attachmentId,
      if (encryptedAttachmentMetadata != null)
        'encrypted_attachment_metadata': encryptedAttachmentMetadata,
      if (encryptedAttachmentContent != null)
        'encrypted_attachment_content': encryptedAttachmentContent,
      if (attachmentUploaded != null) 'attachment_uploaded': attachmentUploaded,
      if (attachmentErrorCode != null)
        'attachment_error_code': attachmentErrorCode,
      if (createdAt != null) 'created_at': createdAt,
      if (updatedAt != null) 'updated_at': updatedAt,
      if (rowid != null) 'rowid': rowid,
    });
  }

  PendingOperationsCompanion copyWith({
    Value<String>? scopeHash,
    Value<String>? operationId,
    Value<String>? entityId,
    Value<String>? action,
    Value<String>? payloadHash,
    Value<Uint8List>? encryptedPayload,
    Value<Uint8List?>? encryptedResult,
    Value<String>? status,
    Value<int>? attempts,
    Value<String?>? lastErrorCode,
    Value<DateTime?>? nextAttemptAt,
    Value<String?>? attachmentId,
    Value<Uint8List?>? encryptedAttachmentMetadata,
    Value<Uint8List?>? encryptedAttachmentContent,
    Value<bool>? attachmentUploaded,
    Value<String?>? attachmentErrorCode,
    Value<DateTime>? createdAt,
    Value<DateTime>? updatedAt,
    Value<int>? rowid,
  }) {
    return PendingOperationsCompanion(
      scopeHash: scopeHash ?? this.scopeHash,
      operationId: operationId ?? this.operationId,
      entityId: entityId ?? this.entityId,
      action: action ?? this.action,
      payloadHash: payloadHash ?? this.payloadHash,
      encryptedPayload: encryptedPayload ?? this.encryptedPayload,
      encryptedResult: encryptedResult ?? this.encryptedResult,
      status: status ?? this.status,
      attempts: attempts ?? this.attempts,
      lastErrorCode: lastErrorCode ?? this.lastErrorCode,
      nextAttemptAt: nextAttemptAt ?? this.nextAttemptAt,
      attachmentId: attachmentId ?? this.attachmentId,
      encryptedAttachmentMetadata:
          encryptedAttachmentMetadata ?? this.encryptedAttachmentMetadata,
      encryptedAttachmentContent:
          encryptedAttachmentContent ?? this.encryptedAttachmentContent,
      attachmentUploaded: attachmentUploaded ?? this.attachmentUploaded,
      attachmentErrorCode: attachmentErrorCode ?? this.attachmentErrorCode,
      createdAt: createdAt ?? this.createdAt,
      updatedAt: updatedAt ?? this.updatedAt,
      rowid: rowid ?? this.rowid,
    );
  }

  @override
  Map<String, Expression> toColumns(bool nullToAbsent) {
    final map = <String, Expression>{};
    if (scopeHash.present) {
      map['scope_hash'] = Variable<String>(scopeHash.value);
    }
    if (operationId.present) {
      map['operation_id'] = Variable<String>(operationId.value);
    }
    if (entityId.present) {
      map['entity_id'] = Variable<String>(entityId.value);
    }
    if (action.present) {
      map['action'] = Variable<String>(action.value);
    }
    if (payloadHash.present) {
      map['payload_hash'] = Variable<String>(payloadHash.value);
    }
    if (encryptedPayload.present) {
      map['encrypted_payload'] = Variable<Uint8List>(encryptedPayload.value);
    }
    if (encryptedResult.present) {
      map['encrypted_result'] = Variable<Uint8List>(encryptedResult.value);
    }
    if (status.present) {
      map['status'] = Variable<String>(status.value);
    }
    if (attempts.present) {
      map['attempts'] = Variable<int>(attempts.value);
    }
    if (lastErrorCode.present) {
      map['last_error_code'] = Variable<String>(lastErrorCode.value);
    }
    if (nextAttemptAt.present) {
      map['next_attempt_at'] = Variable<DateTime>(nextAttemptAt.value);
    }
    if (attachmentId.present) {
      map['attachment_id'] = Variable<String>(attachmentId.value);
    }
    if (encryptedAttachmentMetadata.present) {
      map['encrypted_attachment_metadata'] = Variable<Uint8List>(
        encryptedAttachmentMetadata.value,
      );
    }
    if (encryptedAttachmentContent.present) {
      map['encrypted_attachment_content'] = Variable<Uint8List>(
        encryptedAttachmentContent.value,
      );
    }
    if (attachmentUploaded.present) {
      map['attachment_uploaded'] = Variable<bool>(attachmentUploaded.value);
    }
    if (attachmentErrorCode.present) {
      map['attachment_error_code'] = Variable<String>(
        attachmentErrorCode.value,
      );
    }
    if (createdAt.present) {
      map['created_at'] = Variable<DateTime>(createdAt.value);
    }
    if (updatedAt.present) {
      map['updated_at'] = Variable<DateTime>(updatedAt.value);
    }
    if (rowid.present) {
      map['rowid'] = Variable<int>(rowid.value);
    }
    return map;
  }

  @override
  String toString() {
    return (StringBuffer('PendingOperationsCompanion(')
          ..write('scopeHash: $scopeHash, ')
          ..write('operationId: $operationId, ')
          ..write('entityId: $entityId, ')
          ..write('action: $action, ')
          ..write('payloadHash: $payloadHash, ')
          ..write('encryptedPayload: $encryptedPayload, ')
          ..write('encryptedResult: $encryptedResult, ')
          ..write('status: $status, ')
          ..write('attempts: $attempts, ')
          ..write('lastErrorCode: $lastErrorCode, ')
          ..write('nextAttemptAt: $nextAttemptAt, ')
          ..write('attachmentId: $attachmentId, ')
          ..write('encryptedAttachmentMetadata: $encryptedAttachmentMetadata, ')
          ..write('encryptedAttachmentContent: $encryptedAttachmentContent, ')
          ..write('attachmentUploaded: $attachmentUploaded, ')
          ..write('attachmentErrorCode: $attachmentErrorCode, ')
          ..write('createdAt: $createdAt, ')
          ..write('updatedAt: $updatedAt, ')
          ..write('rowid: $rowid')
          ..write(')'))
        .toString();
  }
}

abstract class _$SyncDatabase extends GeneratedDatabase {
  _$SyncDatabase(QueryExecutor e) : super(e);
  $SyncDatabaseManager get managers => $SyncDatabaseManager(this);
  late final $CachedEntitiesTable cachedEntities = $CachedEntitiesTable(this);
  late final $SyncCheckpointsTable syncCheckpoints = $SyncCheckpointsTable(
    this,
  );
  late final $PendingOperationsTable pendingOperations =
      $PendingOperationsTable(this);
  @override
  Iterable<TableInfo<Table, Object?>> get allTables =>
      allSchemaEntities.whereType<TableInfo<Table, Object?>>();
  @override
  List<DatabaseSchemaEntity> get allSchemaEntities => [
    cachedEntities,
    syncCheckpoints,
    pendingOperations,
  ];
}

typedef $$CachedEntitiesTableCreateCompanionBuilder =
    CachedEntitiesCompanion Function({
      required String scopeHash,
      required String entityType,
      required String entityId,
      required Uint8List encryptedPayload,
      Value<DateTime> fetchedAt,
      Value<int> rowid,
    });
typedef $$CachedEntitiesTableUpdateCompanionBuilder =
    CachedEntitiesCompanion Function({
      Value<String> scopeHash,
      Value<String> entityType,
      Value<String> entityId,
      Value<Uint8List> encryptedPayload,
      Value<DateTime> fetchedAt,
      Value<int> rowid,
    });

class $$CachedEntitiesTableFilterComposer
    extends Composer<_$SyncDatabase, $CachedEntitiesTable> {
  $$CachedEntitiesTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get scopeHash => $composableBuilder(
    column: $table.scopeHash,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get entityType => $composableBuilder(
    column: $table.entityType,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get entityId => $composableBuilder(
    column: $table.entityId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<Uint8List> get encryptedPayload => $composableBuilder(
    column: $table.encryptedPayload,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get fetchedAt => $composableBuilder(
    column: $table.fetchedAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$CachedEntitiesTableOrderingComposer
    extends Composer<_$SyncDatabase, $CachedEntitiesTable> {
  $$CachedEntitiesTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get scopeHash => $composableBuilder(
    column: $table.scopeHash,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get entityType => $composableBuilder(
    column: $table.entityType,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get entityId => $composableBuilder(
    column: $table.entityId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<Uint8List> get encryptedPayload => $composableBuilder(
    column: $table.encryptedPayload,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get fetchedAt => $composableBuilder(
    column: $table.fetchedAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$CachedEntitiesTableAnnotationComposer
    extends Composer<_$SyncDatabase, $CachedEntitiesTable> {
  $$CachedEntitiesTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get scopeHash =>
      $composableBuilder(column: $table.scopeHash, builder: (column) => column);

  GeneratedColumn<String> get entityType => $composableBuilder(
    column: $table.entityType,
    builder: (column) => column,
  );

  GeneratedColumn<String> get entityId =>
      $composableBuilder(column: $table.entityId, builder: (column) => column);

  GeneratedColumn<Uint8List> get encryptedPayload => $composableBuilder(
    column: $table.encryptedPayload,
    builder: (column) => column,
  );

  GeneratedColumn<DateTime> get fetchedAt =>
      $composableBuilder(column: $table.fetchedAt, builder: (column) => column);
}

class $$CachedEntitiesTableTableManager
    extends
        RootTableManager<
          _$SyncDatabase,
          $CachedEntitiesTable,
          CachedEntity,
          $$CachedEntitiesTableFilterComposer,
          $$CachedEntitiesTableOrderingComposer,
          $$CachedEntitiesTableAnnotationComposer,
          $$CachedEntitiesTableCreateCompanionBuilder,
          $$CachedEntitiesTableUpdateCompanionBuilder,
          (
            CachedEntity,
            BaseReferences<_$SyncDatabase, $CachedEntitiesTable, CachedEntity>,
          ),
          CachedEntity,
          PrefetchHooks Function()
        > {
  $$CachedEntitiesTableTableManager(
    _$SyncDatabase db,
    $CachedEntitiesTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$CachedEntitiesTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$CachedEntitiesTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$CachedEntitiesTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> scopeHash = const Value.absent(),
                Value<String> entityType = const Value.absent(),
                Value<String> entityId = const Value.absent(),
                Value<Uint8List> encryptedPayload = const Value.absent(),
                Value<DateTime> fetchedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => CachedEntitiesCompanion(
                scopeHash: scopeHash,
                entityType: entityType,
                entityId: entityId,
                encryptedPayload: encryptedPayload,
                fetchedAt: fetchedAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String scopeHash,
                required String entityType,
                required String entityId,
                required Uint8List encryptedPayload,
                Value<DateTime> fetchedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => CachedEntitiesCompanion.insert(
                scopeHash: scopeHash,
                entityType: entityType,
                entityId: entityId,
                encryptedPayload: encryptedPayload,
                fetchedAt: fetchedAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$CachedEntitiesTable, CachedEntity>(table),
                  BaseReferences<
                    _$SyncDatabase,
                    $CachedEntitiesTable,
                    CachedEntity
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$CachedEntitiesTableProcessedTableManager =
    ProcessedTableManager<
      _$SyncDatabase,
      $CachedEntitiesTable,
      CachedEntity,
      $$CachedEntitiesTableFilterComposer,
      $$CachedEntitiesTableOrderingComposer,
      $$CachedEntitiesTableAnnotationComposer,
      $$CachedEntitiesTableCreateCompanionBuilder,
      $$CachedEntitiesTableUpdateCompanionBuilder,
      (
        CachedEntity,
        BaseReferences<_$SyncDatabase, $CachedEntitiesTable, CachedEntity>,
      ),
      CachedEntity,
      PrefetchHooks Function()
    >;
typedef $$SyncCheckpointsTableCreateCompanionBuilder =
    SyncCheckpointsCompanion Function({
      required String scopeHash,
      required String cursor,
      required String permissionHash,
      required DateTime lastPullAt,
      Value<int> rowid,
    });
typedef $$SyncCheckpointsTableUpdateCompanionBuilder =
    SyncCheckpointsCompanion Function({
      Value<String> scopeHash,
      Value<String> cursor,
      Value<String> permissionHash,
      Value<DateTime> lastPullAt,
      Value<int> rowid,
    });

class $$SyncCheckpointsTableFilterComposer
    extends Composer<_$SyncDatabase, $SyncCheckpointsTable> {
  $$SyncCheckpointsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get scopeHash => $composableBuilder(
    column: $table.scopeHash,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get cursor => $composableBuilder(
    column: $table.cursor,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get permissionHash => $composableBuilder(
    column: $table.permissionHash,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get lastPullAt => $composableBuilder(
    column: $table.lastPullAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$SyncCheckpointsTableOrderingComposer
    extends Composer<_$SyncDatabase, $SyncCheckpointsTable> {
  $$SyncCheckpointsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get scopeHash => $composableBuilder(
    column: $table.scopeHash,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get cursor => $composableBuilder(
    column: $table.cursor,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get permissionHash => $composableBuilder(
    column: $table.permissionHash,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get lastPullAt => $composableBuilder(
    column: $table.lastPullAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$SyncCheckpointsTableAnnotationComposer
    extends Composer<_$SyncDatabase, $SyncCheckpointsTable> {
  $$SyncCheckpointsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get scopeHash =>
      $composableBuilder(column: $table.scopeHash, builder: (column) => column);

  GeneratedColumn<String> get cursor =>
      $composableBuilder(column: $table.cursor, builder: (column) => column);

  GeneratedColumn<String> get permissionHash => $composableBuilder(
    column: $table.permissionHash,
    builder: (column) => column,
  );

  GeneratedColumn<DateTime> get lastPullAt => $composableBuilder(
    column: $table.lastPullAt,
    builder: (column) => column,
  );
}

class $$SyncCheckpointsTableTableManager
    extends
        RootTableManager<
          _$SyncDatabase,
          $SyncCheckpointsTable,
          SyncCheckpoint,
          $$SyncCheckpointsTableFilterComposer,
          $$SyncCheckpointsTableOrderingComposer,
          $$SyncCheckpointsTableAnnotationComposer,
          $$SyncCheckpointsTableCreateCompanionBuilder,
          $$SyncCheckpointsTableUpdateCompanionBuilder,
          (
            SyncCheckpoint,
            BaseReferences<
              _$SyncDatabase,
              $SyncCheckpointsTable,
              SyncCheckpoint
            >,
          ),
          SyncCheckpoint,
          PrefetchHooks Function()
        > {
  $$SyncCheckpointsTableTableManager(
    _$SyncDatabase db,
    $SyncCheckpointsTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$SyncCheckpointsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$SyncCheckpointsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$SyncCheckpointsTableAnnotationComposer($db: db, $table: table),
          updateCompanionCallback:
              ({
                Value<String> scopeHash = const Value.absent(),
                Value<String> cursor = const Value.absent(),
                Value<String> permissionHash = const Value.absent(),
                Value<DateTime> lastPullAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => SyncCheckpointsCompanion(
                scopeHash: scopeHash,
                cursor: cursor,
                permissionHash: permissionHash,
                lastPullAt: lastPullAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String scopeHash,
                required String cursor,
                required String permissionHash,
                required DateTime lastPullAt,
                Value<int> rowid = const Value.absent(),
              }) => SyncCheckpointsCompanion.insert(
                scopeHash: scopeHash,
                cursor: cursor,
                permissionHash: permissionHash,
                lastPullAt: lastPullAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$SyncCheckpointsTable, SyncCheckpoint>(table),
                  BaseReferences<
                    _$SyncDatabase,
                    $SyncCheckpointsTable,
                    SyncCheckpoint
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$SyncCheckpointsTableProcessedTableManager =
    ProcessedTableManager<
      _$SyncDatabase,
      $SyncCheckpointsTable,
      SyncCheckpoint,
      $$SyncCheckpointsTableFilterComposer,
      $$SyncCheckpointsTableOrderingComposer,
      $$SyncCheckpointsTableAnnotationComposer,
      $$SyncCheckpointsTableCreateCompanionBuilder,
      $$SyncCheckpointsTableUpdateCompanionBuilder,
      (
        SyncCheckpoint,
        BaseReferences<_$SyncDatabase, $SyncCheckpointsTable, SyncCheckpoint>,
      ),
      SyncCheckpoint,
      PrefetchHooks Function()
    >;
typedef $$PendingOperationsTableCreateCompanionBuilder =
    PendingOperationsCompanion Function({
      required String scopeHash,
      required String operationId,
      required String entityId,
      required String action,
      required String payloadHash,
      required Uint8List encryptedPayload,
      Value<Uint8List?> encryptedResult,
      required String status,
      Value<int> attempts,
      Value<String?> lastErrorCode,
      Value<DateTime?> nextAttemptAt,
      Value<String?> attachmentId,
      Value<Uint8List?> encryptedAttachmentMetadata,
      Value<Uint8List?> encryptedAttachmentContent,
      Value<bool> attachmentUploaded,
      Value<String?> attachmentErrorCode,
      Value<DateTime> createdAt,
      Value<DateTime> updatedAt,
      Value<int> rowid,
    });
typedef $$PendingOperationsTableUpdateCompanionBuilder =
    PendingOperationsCompanion Function({
      Value<String> scopeHash,
      Value<String> operationId,
      Value<String> entityId,
      Value<String> action,
      Value<String> payloadHash,
      Value<Uint8List> encryptedPayload,
      Value<Uint8List?> encryptedResult,
      Value<String> status,
      Value<int> attempts,
      Value<String?> lastErrorCode,
      Value<DateTime?> nextAttemptAt,
      Value<String?> attachmentId,
      Value<Uint8List?> encryptedAttachmentMetadata,
      Value<Uint8List?> encryptedAttachmentContent,
      Value<bool> attachmentUploaded,
      Value<String?> attachmentErrorCode,
      Value<DateTime> createdAt,
      Value<DateTime> updatedAt,
      Value<int> rowid,
    });

class $$PendingOperationsTableFilterComposer
    extends Composer<_$SyncDatabase, $PendingOperationsTable> {
  $$PendingOperationsTableFilterComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnFilters<String> get scopeHash => $composableBuilder(
    column: $table.scopeHash,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get operationId => $composableBuilder(
    column: $table.operationId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get entityId => $composableBuilder(
    column: $table.entityId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get action => $composableBuilder(
    column: $table.action,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get payloadHash => $composableBuilder(
    column: $table.payloadHash,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<Uint8List> get encryptedPayload => $composableBuilder(
    column: $table.encryptedPayload,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<Uint8List> get encryptedResult => $composableBuilder(
    column: $table.encryptedResult,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<int> get attempts => $composableBuilder(
    column: $table.attempts,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get lastErrorCode => $composableBuilder(
    column: $table.lastErrorCode,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get nextAttemptAt => $composableBuilder(
    column: $table.nextAttemptAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get attachmentId => $composableBuilder(
    column: $table.attachmentId,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<Uint8List> get encryptedAttachmentMetadata =>
      $composableBuilder(
        column: $table.encryptedAttachmentMetadata,
        builder: (column) => ColumnFilters(column),
      );

  ColumnFilters<Uint8List> get encryptedAttachmentContent => $composableBuilder(
    column: $table.encryptedAttachmentContent,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<bool> get attachmentUploaded => $composableBuilder(
    column: $table.attachmentUploaded,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<String> get attachmentErrorCode => $composableBuilder(
    column: $table.attachmentErrorCode,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnFilters(column),
  );

  ColumnFilters<DateTime> get updatedAt => $composableBuilder(
    column: $table.updatedAt,
    builder: (column) => ColumnFilters(column),
  );
}

class $$PendingOperationsTableOrderingComposer
    extends Composer<_$SyncDatabase, $PendingOperationsTable> {
  $$PendingOperationsTableOrderingComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  ColumnOrderings<String> get scopeHash => $composableBuilder(
    column: $table.scopeHash,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get operationId => $composableBuilder(
    column: $table.operationId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get entityId => $composableBuilder(
    column: $table.entityId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get action => $composableBuilder(
    column: $table.action,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get payloadHash => $composableBuilder(
    column: $table.payloadHash,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<Uint8List> get encryptedPayload => $composableBuilder(
    column: $table.encryptedPayload,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<Uint8List> get encryptedResult => $composableBuilder(
    column: $table.encryptedResult,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get status => $composableBuilder(
    column: $table.status,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<int> get attempts => $composableBuilder(
    column: $table.attempts,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get lastErrorCode => $composableBuilder(
    column: $table.lastErrorCode,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get nextAttemptAt => $composableBuilder(
    column: $table.nextAttemptAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get attachmentId => $composableBuilder(
    column: $table.attachmentId,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<Uint8List> get encryptedAttachmentMetadata =>
      $composableBuilder(
        column: $table.encryptedAttachmentMetadata,
        builder: (column) => ColumnOrderings(column),
      );

  ColumnOrderings<Uint8List> get encryptedAttachmentContent =>
      $composableBuilder(
        column: $table.encryptedAttachmentContent,
        builder: (column) => ColumnOrderings(column),
      );

  ColumnOrderings<bool> get attachmentUploaded => $composableBuilder(
    column: $table.attachmentUploaded,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<String> get attachmentErrorCode => $composableBuilder(
    column: $table.attachmentErrorCode,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get createdAt => $composableBuilder(
    column: $table.createdAt,
    builder: (column) => ColumnOrderings(column),
  );

  ColumnOrderings<DateTime> get updatedAt => $composableBuilder(
    column: $table.updatedAt,
    builder: (column) => ColumnOrderings(column),
  );
}

class $$PendingOperationsTableAnnotationComposer
    extends Composer<_$SyncDatabase, $PendingOperationsTable> {
  $$PendingOperationsTableAnnotationComposer({
    required super.$db,
    required super.$table,
    super.joinBuilder,
    super.$addJoinBuilderToRootComposer,
    super.$removeJoinBuilderFromRootComposer,
  });
  GeneratedColumn<String> get scopeHash =>
      $composableBuilder(column: $table.scopeHash, builder: (column) => column);

  GeneratedColumn<String> get operationId => $composableBuilder(
    column: $table.operationId,
    builder: (column) => column,
  );

  GeneratedColumn<String> get entityId =>
      $composableBuilder(column: $table.entityId, builder: (column) => column);

  GeneratedColumn<String> get action =>
      $composableBuilder(column: $table.action, builder: (column) => column);

  GeneratedColumn<String> get payloadHash => $composableBuilder(
    column: $table.payloadHash,
    builder: (column) => column,
  );

  GeneratedColumn<Uint8List> get encryptedPayload => $composableBuilder(
    column: $table.encryptedPayload,
    builder: (column) => column,
  );

  GeneratedColumn<Uint8List> get encryptedResult => $composableBuilder(
    column: $table.encryptedResult,
    builder: (column) => column,
  );

  GeneratedColumn<String> get status =>
      $composableBuilder(column: $table.status, builder: (column) => column);

  GeneratedColumn<int> get attempts =>
      $composableBuilder(column: $table.attempts, builder: (column) => column);

  GeneratedColumn<String> get lastErrorCode => $composableBuilder(
    column: $table.lastErrorCode,
    builder: (column) => column,
  );

  GeneratedColumn<DateTime> get nextAttemptAt => $composableBuilder(
    column: $table.nextAttemptAt,
    builder: (column) => column,
  );

  GeneratedColumn<String> get attachmentId => $composableBuilder(
    column: $table.attachmentId,
    builder: (column) => column,
  );

  GeneratedColumn<Uint8List> get encryptedAttachmentMetadata =>
      $composableBuilder(
        column: $table.encryptedAttachmentMetadata,
        builder: (column) => column,
      );

  GeneratedColumn<Uint8List> get encryptedAttachmentContent =>
      $composableBuilder(
        column: $table.encryptedAttachmentContent,
        builder: (column) => column,
      );

  GeneratedColumn<bool> get attachmentUploaded => $composableBuilder(
    column: $table.attachmentUploaded,
    builder: (column) => column,
  );

  GeneratedColumn<String> get attachmentErrorCode => $composableBuilder(
    column: $table.attachmentErrorCode,
    builder: (column) => column,
  );

  GeneratedColumn<DateTime> get createdAt =>
      $composableBuilder(column: $table.createdAt, builder: (column) => column);

  GeneratedColumn<DateTime> get updatedAt =>
      $composableBuilder(column: $table.updatedAt, builder: (column) => column);
}

class $$PendingOperationsTableTableManager
    extends
        RootTableManager<
          _$SyncDatabase,
          $PendingOperationsTable,
          PendingOperation,
          $$PendingOperationsTableFilterComposer,
          $$PendingOperationsTableOrderingComposer,
          $$PendingOperationsTableAnnotationComposer,
          $$PendingOperationsTableCreateCompanionBuilder,
          $$PendingOperationsTableUpdateCompanionBuilder,
          (
            PendingOperation,
            BaseReferences<
              _$SyncDatabase,
              $PendingOperationsTable,
              PendingOperation
            >,
          ),
          PendingOperation,
          PrefetchHooks Function()
        > {
  $$PendingOperationsTableTableManager(
    _$SyncDatabase db,
    $PendingOperationsTable table,
  ) : super(
        TableManagerState(
          db: db,
          table: table,
          createFilteringComposer: () =>
              $$PendingOperationsTableFilterComposer($db: db, $table: table),
          createOrderingComposer: () =>
              $$PendingOperationsTableOrderingComposer($db: db, $table: table),
          createComputedFieldComposer: () =>
              $$PendingOperationsTableAnnotationComposer(
                $db: db,
                $table: table,
              ),
          updateCompanionCallback:
              ({
                Value<String> scopeHash = const Value.absent(),
                Value<String> operationId = const Value.absent(),
                Value<String> entityId = const Value.absent(),
                Value<String> action = const Value.absent(),
                Value<String> payloadHash = const Value.absent(),
                Value<Uint8List> encryptedPayload = const Value.absent(),
                Value<Uint8List?> encryptedResult = const Value.absent(),
                Value<String> status = const Value.absent(),
                Value<int> attempts = const Value.absent(),
                Value<String?> lastErrorCode = const Value.absent(),
                Value<DateTime?> nextAttemptAt = const Value.absent(),
                Value<String?> attachmentId = const Value.absent(),
                Value<Uint8List?> encryptedAttachmentMetadata =
                    const Value.absent(),
                Value<Uint8List?> encryptedAttachmentContent =
                    const Value.absent(),
                Value<bool> attachmentUploaded = const Value.absent(),
                Value<String?> attachmentErrorCode = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<DateTime> updatedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => PendingOperationsCompanion(
                scopeHash: scopeHash,
                operationId: operationId,
                entityId: entityId,
                action: action,
                payloadHash: payloadHash,
                encryptedPayload: encryptedPayload,
                encryptedResult: encryptedResult,
                status: status,
                attempts: attempts,
                lastErrorCode: lastErrorCode,
                nextAttemptAt: nextAttemptAt,
                attachmentId: attachmentId,
                encryptedAttachmentMetadata: encryptedAttachmentMetadata,
                encryptedAttachmentContent: encryptedAttachmentContent,
                attachmentUploaded: attachmentUploaded,
                attachmentErrorCode: attachmentErrorCode,
                createdAt: createdAt,
                updatedAt: updatedAt,
                rowid: rowid,
              ),
          createCompanionCallback:
              ({
                required String scopeHash,
                required String operationId,
                required String entityId,
                required String action,
                required String payloadHash,
                required Uint8List encryptedPayload,
                Value<Uint8List?> encryptedResult = const Value.absent(),
                required String status,
                Value<int> attempts = const Value.absent(),
                Value<String?> lastErrorCode = const Value.absent(),
                Value<DateTime?> nextAttemptAt = const Value.absent(),
                Value<String?> attachmentId = const Value.absent(),
                Value<Uint8List?> encryptedAttachmentMetadata =
                    const Value.absent(),
                Value<Uint8List?> encryptedAttachmentContent =
                    const Value.absent(),
                Value<bool> attachmentUploaded = const Value.absent(),
                Value<String?> attachmentErrorCode = const Value.absent(),
                Value<DateTime> createdAt = const Value.absent(),
                Value<DateTime> updatedAt = const Value.absent(),
                Value<int> rowid = const Value.absent(),
              }) => PendingOperationsCompanion.insert(
                scopeHash: scopeHash,
                operationId: operationId,
                entityId: entityId,
                action: action,
                payloadHash: payloadHash,
                encryptedPayload: encryptedPayload,
                encryptedResult: encryptedResult,
                status: status,
                attempts: attempts,
                lastErrorCode: lastErrorCode,
                nextAttemptAt: nextAttemptAt,
                attachmentId: attachmentId,
                encryptedAttachmentMetadata: encryptedAttachmentMetadata,
                encryptedAttachmentContent: encryptedAttachmentContent,
                attachmentUploaded: attachmentUploaded,
                attachmentErrorCode: attachmentErrorCode,
                createdAt: createdAt,
                updatedAt: updatedAt,
                rowid: rowid,
              ),
          withReferenceMapper: (p0) => p0
              .map(
                (e) => (
                  e.readTable<$PendingOperationsTable, PendingOperation>(table),
                  BaseReferences<
                    _$SyncDatabase,
                    $PendingOperationsTable,
                    PendingOperation
                  >(db, table, e),
                ),
              )
              .toList(),
          prefetchHooksCallback: null,
        ),
      );
}

typedef $$PendingOperationsTableProcessedTableManager =
    ProcessedTableManager<
      _$SyncDatabase,
      $PendingOperationsTable,
      PendingOperation,
      $$PendingOperationsTableFilterComposer,
      $$PendingOperationsTableOrderingComposer,
      $$PendingOperationsTableAnnotationComposer,
      $$PendingOperationsTableCreateCompanionBuilder,
      $$PendingOperationsTableUpdateCompanionBuilder,
      (
        PendingOperation,
        BaseReferences<
          _$SyncDatabase,
          $PendingOperationsTable,
          PendingOperation
        >,
      ),
      PendingOperation,
      PrefetchHooks Function()
    >;

class $SyncDatabaseManager {
  final _$SyncDatabase _db;
  $SyncDatabaseManager(this._db);
  $$CachedEntitiesTableTableManager get cachedEntities =>
      $$CachedEntitiesTableTableManager(_db, _db.cachedEntities);
  $$SyncCheckpointsTableTableManager get syncCheckpoints =>
      $$SyncCheckpointsTableTableManager(_db, _db.syncCheckpoints);
  $$PendingOperationsTableTableManager get pendingOperations =>
      $$PendingOperationsTableTableManager(_db, _db.pendingOperations);
}
