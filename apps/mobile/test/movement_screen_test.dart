import 'dart:typed_data';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gestion_transporte/core/sync/local_database.dart';
import 'package:gestion_transporte/core/sync/sync_engine.dart';
import 'package:gestion_transporte/core/sync/sync_store.dart';
import 'package:gestion_transporte/core/sync/sync_types.dart';
import 'package:gestion_transporte/features/auth/auth_cubit.dart';
import 'package:gestion_transporte/features/auth/auth_data.dart';
import 'package:gestion_transporte/features/movements/movement_cubit.dart';
import 'package:gestion_transporte/features/movements/movement_screen.dart';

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
  static const sample = (boot: 7, elapsedMs: 10000);

  @override
  Future<BootClock?> clock() async => sample;

  @override
  Future<bool> unlock() async => true;
}

class _FinanceFakeApi extends AuthApi {
  _FinanceFakeApi() : super(Uri.parse('http://localhost/api/v1'));

  static const companyId = '33333333-3333-4333-8333-333333333333';
  static const userId = '22222222-2222-4222-8222-222222222222';
  static const vehicleId = '11111111-1111-4111-8111-111111111111';
  static const generalCategoryId = 'aaaa1111-1111-4111-8111-111111111111';
  static const fuelCategoryId = 'aaaa2222-2222-4222-8222-222222222222';
  static const partCategoryId = 'aaaa3333-3333-4333-8333-333333333333';
  static const paymentMethodId = 'bbbb1111-1111-4111-8111-111111111111';
  static const gasolinaId = 'cccc1111-1111-4111-8111-111111111111';
  static const gnvId = 'cccc2222-2222-4222-8222-222222222222';

  bool offline = false;
  bool rejectNextPush = false;
  int pushCalls = 0;
  int uploadCalls = 0;
  final List<SyncJson> serverMovements = [];

  @override
  Future<SessionTokens> login(String email, String password) async =>
      (access: 'access-1', refresh: 'refresh-1');

  @override
  Future<SessionTokens> renew(String refresh) async {
    if (offline) throw const AuthProblem('Sin conexión', network: true);
    return (access: 'access-2', refresh: 'refresh-2');
  }

  @override
  Future<AuthProfile> profile(String bearer) async {
    if (offline) throw const AuthProblem('Sin conexión', network: true);
    return AuthProfile.fromJson({
      'user': {
        'id': userId,
        'name': 'Conductor QA',
        'emailNormalized': 'conductor@example.invalid',
      },
      'company': {'id': companyId, 'name': 'Transportes Zamora QA'},
      'roles': ['CONDUCTOR'],
      'permissions': [
        'vehicles.read_assigned',
        'movements.read_own',
        'movements.create',
      ],
    });
  }

  @override
  Future<SyncJson> registerDevice(
    String accessToken,
    String installationId,
  ) async {
    if (offline) throw const AuthProblem('Sin conexión', network: true);
    return {};
  }

  @override
  Future<SyncJson> push(String accessToken, List<SyncJson> operations) async {
    if (offline) throw const AuthProblem('Sin conexión', network: true);
    pushCalls++;
    final results = <SyncJson>[];
    for (final op in operations) {
      if (rejectNextPush) {
        results.add({
          'operationId': op['operationId'],
          'status': 'REJECTED',
          'entityId': op['entityId'],
          'error': {'code': 'INVALID_MOVEMENT_REFERENCE'},
        });
      } else {
        final payload = Map<String, dynamic>.from(op['payload'] as SyncJson);
        serverMovements.add({
          ...payload,
          'id': op['entityId'],
          'status': 'ACTIVE',
          'vehicle': {
            'id': vehicleId,
            'code': 'QA-101',
            'plate': '1010QAA',
          },
          'category': {
            'id': generalCategoryId,
            'name': 'Administración',
            'type': 'EXPENSE',
            'kind': 'GENERAL',
          },
          'paymentMethod': {'id': paymentMethodId, 'name': 'Efectivo'},
        });
        results.add({
          'operationId': op['operationId'],
          'status': 'APPLIED',
          'entityId': op['entityId'],
          'version': 1,
        });
      }
    }
    return {'results': results};
  }

  @override
  Future<SyncJson> uploadMovementAttachment({
    required String accessToken,
    required String movementId,
    required String attachmentId,
    required String mime,
    required Uint8List bytes,
  }) async {
    if (offline) throw const AuthProblem('Sin conexión', network: true);
    uploadCalls++;
    // Exact contract returned by POST /api/v1/movements/:id/attachments (no checksum field).
    return {
      'id': attachmentId,
      'mime': mime,
      'size': bytes.length,
      'createdAt': '2026-12-09T12:00:00.000Z',
    };
  }

  @override
  Future<SyncJson> pull(String accessToken, String? cursor) async {
    if (offline) throw const AuthProblem('Sin conexión', network: true);
    return {
      'resetRequired': true,
      'snapshot': {
        'catalogs': {
          'financial-categories': [
            {
              'id': generalCategoryId,
              'name': 'Administración',
              'type': 'EXPENSE',
              'kind': 'GENERAL',
              'active': true,
            },
            {
              'id': fuelCategoryId,
              'name': 'Combustible',
              'type': 'EXPENSE',
              'kind': 'FUEL',
              'active': true,
            },
            {
              'id': partCategoryId,
              'name': 'Repuestos',
              'type': 'EXPENSE',
              'kind': 'PART',
              'active': true,
            },
          ],
          'payment-methods': [
            {'id': paymentMethodId, 'name': 'Efectivo', 'active': true},
          ],
          'suppliers': <SyncJson>[],
        },
        'vehicles': [
          {
            'id': vehicleId,
            'code': 'QA-101',
            'plate': '1010QAA',
            'status': 'ACTIVE',
            'fuelTypes': [
              {
                'id': gasolinaId,
                'name': 'Gasolina',
                'active': true,
                'unit': {'code': 'L'},
              },
              {
                'id': gnvId,
                'name': 'GNV',
                'active': true,
                'unit': {'code': 'M3'},
              },
            ],
            'latestOdometer': {'km': 15000, 'occurredAt': '2026-12-08T12:00:00Z'},
          },
        ],
        'financialMovements': List<SyncJson>.from(serverMovements),
      },
      'changes': <SyncJson>[],
      'cursor': 'cursor-v1',
      'hasMore': false,
    };
  }
}

void main() {
  group('normalizeMovementAmount', () {
    test('mantiene exactitud decimal como string', () {
      expect(normalizeMovementAmount('15'), '15.00');
      expect(normalizeMovementAmount('0,5'), '0.50');
      expect(normalizeMovementAmount('999999999999.99'), '999999999999.99');
    });

    test('rechaza importes inválidos sin conversión flotante', () {
      for (final value in ['', '0', '0.00', '-1', '1.234', '01.00', '1e3']) {
        expect(normalizeMovementAmount(value), isNull, reason: value);
      }
    });
  });

  group('fuel exact decimal math', () {
    test('calcula cantidad × precio con redondeo half-up exacto sin float', () {
      expect(normalizeDecimal4('25,125'), '25.1250');
      expect(normalizeDecimal4('0'), isNull);
      expect(normalizeDecimal4('1.12345'), isNull);
      expect(calculateFuelAmount('25.1250', '3.7400'), '93.97');
      expect(calculateFuelAmount('18.5', '1.66'), '30.71');
      expect(calculateFuelAmount('1', '0.005'), '0.01');
      expect(calculateFuelAmount('1', '0.014'), '0.01');
      expect(calculateFuelAmount('1', '0.015'), '0.02');
      expect(calculateFuelAmount('0', '3.74'), isNull);
    });
  });

  test(
    'guarda offline, edita antes de enviar, reconecta y sube comprobante diferido sin checksum en respuesta',
    () async {
      final api = _FinanceFakeApi();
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
      final auth = AuthCubit(
        api,
        _MemorySessionStorage(),
        _FixedOfflineAccess(),
        syncEngine: engine,
      );
      final cubit = MovementCubit(auth);
      addTearDown(() async {
        await cubit.close();
        await auth.close();
      });

      await auth.login('conductor@example.invalid', 'unused');
      await auth.syncNow();
      // Enter offline mode on network failure
      api.offline = true;
      await expectLater(auth.syncNow(), throwsA(isA<AuthProblem>()));
      expect(auth.state.phase, AuthPhase.offline);

      final receiptBytes = Uint8List.fromList([0xff, 0xd8, 0xff, 0x00, 0xff, 0xd9]);
      final saved = await cubit.save(
        payload: {
          'type': 'EXPENSE',
          'incomeMode': null,
          'vehicleId': _FinanceFakeApi.vehicleId,
          'categoryId': _FinanceFakeApi.generalCategoryId,
          'paymentMethodId': _FinanceFakeApi.paymentMethodId,
          'supplierId': null,
          'amount': '42.50',
          'description': 'Peaje offline',
          'reference': null,
          'operationDate': '2026-12-09',
        },
        attachment: MovementAttachmentInput(
          id: '55555555-5555-4555-8555-555555555555',
          name: 'peaje.jpg',
          mime: 'image/jpeg',
          size: receiptBytes.length,
          checksum: 'a' * 64,
          bytes: receiptBytes,
        ),
      );
      expect(saved, isTrue);
      expect(api.pushCalls, 0);
      expect(cubit.state.operations.single.status, OutboxStatus.pending);

      // Edit locally before first send attempt while still offline
      final edited = await cubit.save(
        editing: cubit.state.operations.single,
        payload: {
          'type': 'EXPENSE',
          'incomeMode': null,
          'vehicleId': _FinanceFakeApi.vehicleId,
          'categoryId': _FinanceFakeApi.generalCategoryId,
          'paymentMethodId': _FinanceFakeApi.paymentMethodId,
          'supplierId': null,
          'amount': '45.00',
          'description': 'Peaje editado offline',
          'reference': null,
          'operationDate': '2026-12-09',
        },
        preserveAttachment: true,
      );
      expect(edited, isTrue);
      expect(cubit.state.operations.single.payload['amount'], '45.00');

      // Reconnect and refresh directly from MovementCubit
      api.offline = false;
      await cubit.load(synchronize: true);

      expect(auth.state.phase, AuthPhase.online);
      expect(api.pushCalls, 1);
      expect(api.uploadCalls, 1);
      final syncedOp = cubit.state.operations.single;
      expect(syncedOp.status, OutboxStatus.synced);
      expect(syncedOp.attachment?.uploaded, isTrue);
      expect(syncedOp.attachment?.errorCode, isNull);
      expect(await auth.pendingAttachmentBytes(syncedOp.operationId), isNull);
      expect(cubit.state.movements.single['amount'], '45.00');
    },
  );

  testWidgets(
    'MovementScreen muestra código/placa del vehículo, filtra categorías GENERAL y exhibe rechazos',
    (tester) async {
      final api = _FinanceFakeApi();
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
      final auth = AuthCubit(
        api,
        _MemorySessionStorage(),
        _FixedOfflineAccess(),
        syncEngine: engine,
      );
      addTearDown(() async {
        await auth.close();
      });

      await auth.login('conductor@example.invalid', 'unused');
      await auth.syncNow();

      // Enqueue a movement that the server rejects so rejection UI is rendered.
      api.rejectNextPush = true;
      await auth.enqueueOfflineOperation(
        operationId: '77777777-7777-4777-8777-777777777777',
        entityId: '88888888-8888-4888-8888-888888888888',
        action: 'CREATE_MOVEMENT',
        payload: {
          'id': '88888888-8888-4888-8888-888888888888',
          'type': 'EXPENSE',
          'vehicleId': _FinanceFakeApi.vehicleId,
          'categoryId': _FinanceFakeApi.generalCategoryId,
          'paymentMethodId': _FinanceFakeApi.paymentMethodId,
          'amount': '18.00',
          'operationDate': '2026-12-09',
        },
      );
      await auth.syncNow();

      await tester.pumpWidget(
        MaterialApp(home: MovementScreen(auth: auth)),
      );
      await tester.pumpAndSettle();

      // Vehicle code & plate rendered properly and rejection visible
      expect(find.text('Vehículo: QA-101 · 1010QAA'), findsOneWidget);
      expect(find.text('Requiere revisión'), findsOneWidget);
      expect(
        find.textContaining('La categoría, forma de pago o vehículo ya no está disponible'),
        findsOneWidget,
      );

      // Open form and check category dropdown includes GENERAL + FUEL + PART
      await tester.tap(find.text('Registrar movimiento'));
      await tester.pumpAndSettle();
      await tester.tap(find.text('Categoría'));
      await tester.pumpAndSettle();

      expect(find.text('Administración'), findsWidgets);
      expect(find.text('Combustible'), findsWidgets);
      expect(find.text('Repuestos'), findsWidgets);

      // Select Combustible and verify fuel fields appear with Gasolina (L) & GNV (M3)
      await tester.tap(find.text('Combustible').last);
      await tester.pumpAndSettle();
      expect(find.text('Combustible'), findsWidgets);
      final formScroll = find.byType(Scrollable).last;
      await tester.scrollUntilVisible(
        find.text('Kilometraje'),
        200,
        scrollable: formScroll,
      );
      expect(find.text('Kilometraje'), findsOneWidget);
      await tester.scrollUntilVisible(
        find.text('Tanque lleno'),
        200,
        scrollable: formScroll,
      );
      expect(find.text('Tanque lleno'), findsOneWidget);
    },
  );

  test('cálculo decimal exacto half-up para subtotales y suma de repuestos', () {
    expect(calculatePartItemSubtotal('1.5', '33.335'), '50.00');
    expect(calculatePartItemSubtotal('2', '10.005'), '20.01');
    expect(calculatePartItemSubtotal('1', '0'), '0.00');
    expect(calculatePartItemSubtotal('0', '10'), isNull);
    expect(sumMoneyStrings(['50.00', '20.01', '0.00']), '70.01');
    expect(sumMoneyStrings(['0.00']), isNull);
  });
}
