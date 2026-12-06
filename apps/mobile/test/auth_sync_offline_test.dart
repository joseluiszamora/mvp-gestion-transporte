import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:gestion_transporte/core/sync/local_database.dart';
import 'package:gestion_transporte/core/sync/sync_engine.dart';
import 'package:gestion_transporte/core/sync/sync_store.dart';
import 'package:gestion_transporte/core/sync/sync_types.dart';
import 'package:gestion_transporte/features/auth/auth_cubit.dart';
import 'package:gestion_transporte/features/auth/auth_data.dart';

class _MemoryKeyStore implements SyncKeyStore {
  final values = <String, String>{};

  @override
  Future<String?> read(String scopeHash) async => values[scopeHash];

  @override
  Future<void> write(String scopeHash, String value) async {
    values[scopeHash] = value;
  }
}

class _MemoryDeviceIdStore implements DeviceIdStore {
  String? value;

  @override
  Future<String?> read(String key) async => value;

  @override
  Future<void> write(String key, String value) async {
    this.value = value;
  }
}

class _MemorySessionStorage extends SessionStorage {
  _MemorySessionStorage() : super(Uri.parse('http://localhost/api/v1'));

  SavedSession? session;

  @override
  Future<SavedSession?> read() async => session;

  @override
  Future<void> save(SavedSession session) async {
    this.session = session;
  }

  @override
  Future<void> clear() async {
    session = null;
  }
}

class _FixedOfflineAccess extends OfflineAccess {
  static const sample = (boot: 42, elapsedMs: 5000);

  @override
  Future<BootClock?> clock() async => sample;

  @override
  Future<bool> unlock() async => true;
}

class _FakeAuthApi extends AuthApi {
  _FakeAuthApi() : super(Uri.parse('http://localhost/api/v1'));

  static const vehicleId = '11111111-1111-4111-8111-111111111111';
  static const operationId = '44444444-4444-4444-8444-444444444444';
  bool failDeviceRegistration = false;
  Completer<void>? registrationStarted;
  Completer<void>? registrationGate;

  final profileData = <String, dynamic>{
    'user': {
      'id': '22222222-2222-4222-8222-222222222222',
      'name': 'QA Local',
      'emailNormalized': 'qa@example.invalid',
    },
    'company': {
      'id': '33333333-3333-4333-8333-333333333333',
      'name': 'Empresa de prueba',
    },
    'roles': ['ADMIN'],
    'permissions': ['vehicles.read_all'],
  };

  @override
  Future<SessionTokens> login(String email, String password) async =>
      (access: 'access-token', refresh: 'refresh-token');

  @override
  Future<SessionTokens> renew(String refresh) async =>
      (access: 'renewed-access-token', refresh: 'renewed-refresh-token');

  @override
  Future<AuthProfile> profile(String bearer) async =>
      AuthProfile.fromJson(profileData);

  @override
  Future<SyncJson> registerDevice(
    String accessToken,
    String installationId,
  ) async {
    if (failDeviceRegistration) {
      registrationStarted?.complete();
      await registrationGate?.future;
      throw const AuthProblem('Sin conexión', network: true);
    }
    return {};
  }

  @override
  Future<SyncJson> pull(String accessToken, String? cursor) async => {
    'resetRequired': true,
    'snapshot': {
      'catalogs': <String, dynamic>{},
      'vehicles': [
        {
          'id': vehicleId,
          'code': 'QA-001',
          'plate': 'TEST-001',
          'status': 'ACTIVE',
        },
      ],
      'financialMovements': <SyncJson>[],
    },
    'changes': <SyncJson>[],
    'cursor': 'cursor-v1',
    'hasMore': false,
  };

  @override
  Future<SyncJson> push(String accessToken, List<SyncJson> operations) async =>
      {'results': <SyncJson>[]};
}

void main() {
  test(
    'keeps the verified vehicle cache available when sync loses network',
    () async {
      final api = _FakeAuthApi();
      final database = SyncDatabase.inMemory();
      final store = SyncStore(
        database,
        EncryptedPayloadCodec(_MemoryKeyStore()),
      );
      final engine = SyncEngine(
        api: api,
        store: store,
        endpoint: Uri.parse('http://localhost/api/v1'),
        deviceIdentity: DeviceIdentity(
          Uri.parse('http://localhost/api/v1'),
          _MemoryDeviceIdStore(),
        ),
      );
      final cubit = AuthCubit(
        api,
        _MemorySessionStorage(),
        _FixedOfflineAccess(),
        syncEngine: engine,
      );
      addTearDown(cubit.close);

      await cubit.login('qa@example.invalid', 'unused-test-password');
      await cubit.syncNow();
      api.failDeviceRegistration = true;

      await expectLater(cubit.syncNow(), throwsA(isA<AuthProblem>()));

      expect(cubit.state.phase, AuthPhase.offline);
      expect(await cubit.cachedVehicles(), hasLength(1));
      expect((await cubit.cachedVehicles()).single['plate'], 'TEST-001');
    },
  );

  test(
    'invalidates cached vehicles after permission changes and preserves outbox',
    () async {
      final api = _FakeAuthApi();
      final database = SyncDatabase.inMemory();
      final store = SyncStore(
        database,
        EncryptedPayloadCodec(_MemoryKeyStore()),
      );
      final endpoint = Uri.parse('http://localhost/api/v1');
      final engine = SyncEngine(
        api: api,
        store: store,
        endpoint: endpoint,
        deviceIdentity: DeviceIdentity(endpoint, _MemoryDeviceIdStore()),
      );
      final cubit = AuthCubit(
        api,
        _MemorySessionStorage(),
        _FixedOfflineAccess(),
        syncEngine: engine,
      );
      addTearDown(cubit.close);

      await cubit.login('qa@example.invalid', 'unused-test-password');
      await cubit.syncNow();
      expect(await cubit.cachedVehicles(), hasLength(1));
      await cubit.enqueueOfflineOperation(
        operationId: _FakeAuthApi.operationId,
        entityId: _FakeAuthApi.vehicleId,
        action: 'CREATE_MOVEMENT',
        payload: {'amount': '10.00'},
      );

      api.profileData['permissions'] = <String>[];
      api.failDeviceRegistration = true;
      api.registrationStarted = Completer<void>();
      api.registrationGate = Completer<void>();
      await cubit.restore();
      await api.registrationStarted!.future.timeout(const Duration(seconds: 2));

      final changedScope = await engine.scopeFor(
        companyId: '33333333-3333-4333-8333-333333333333',
        userId: '22222222-2222-4222-8222-222222222222',
        permissions: const [],
      );
      expect(await engine.cachedVehicles(changedScope), isEmpty);

      final offline = cubit.stream.firstWhere(
        (state) => state.phase == AuthPhase.offline,
      );
      api.registrationGate!.complete();
      await offline.timeout(const Duration(seconds: 2));

      expect(await cubit.cachedVehicles(), isEmpty);
      expect(
        (await cubit.outbox()).single.operationId,
        _FakeAuthApi.operationId,
      );
    },
  );
}
