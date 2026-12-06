import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:gestion_transporte/features/auth/auth_cubit.dart';
import 'package:gestion_transporte/features/auth/auth_data.dart';
import 'package:gestion_transporte/features/vehicles/vehicle_screen.dart';

const _vehicle = <String, dynamic>{
  'plate': '1234ABC',
  'brand': 'Toyota',
  'model': 'Hilux',
  'status': 'ACTIVE',
  'code': 'QA-01',
  'vehicleType': <String, dynamic>{'name': 'Camioneta'},
  'fuelTypes': <Json>[
    {'name': 'Gasolina'},
    {'name': 'GNV'},
  ],
  'latestOdometer': <String, dynamic>{'km': 1200},
};

final _profile = AuthProfile.fromJson({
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
});

class _VehicleTestCubit extends AuthCubit {
  _VehicleTestCubit({required AuthPhase phase, required this.rows})
    : super(
        AuthApi(Uri.parse('http://localhost/api/v1')),
        SessionStorage(Uri.parse('http://localhost/api/v1')),
        OfflineAccess(),
      ) {
    setPhase(phase);
  }

  List<Json> rows;
  int syncCalls = 0;
  Future<void> Function()? syncHandler;

  void setPhase(AuthPhase phase, {AuthProfile? profile}) {
    emit(AuthState(phase, profile: profile ?? _profile));
  }

  @override
  Future<void> syncNow() async {
    syncCalls++;
    await syncHandler?.call();
  }

  @override
  Future<List<Json>> cachedVehicles() async => List<Json>.from(rows);

  @override
  Future<DateTime?> lastSyncAt() async => DateTime.utc(2026, 12, 5, 12);
}

void main() {
  testWidgets('muestra la copia de vehículos cuando la sesión está offline', (
    tester,
  ) async {
    final cubit = _VehicleTestCubit(phase: AuthPhase.offline, rows: [_vehicle]);
    addTearDown(cubit.close);

    await tester.pumpWidget(MaterialApp(home: VehicleScreen(cubit: cubit)));
    await tester.pumpAndSettle();
    await tester.tap(find.text('1234ABC · Toyota Hilux'));
    await tester.pumpAndSettle();

    expect(
      find.text('Sin conexión. Se muestra la última copia guardada.'),
      findsOneWidget,
    );
    expect(find.text('1234ABC · Toyota Hilux'), findsOneWidget);
    expect(find.text('Combustibles: Gasolina, GNV'), findsOneWidget);
    expect(find.text('Última lectura: 1200 km'), findsOneWidget);
    expect(cubit.syncCalls, 0);
  });

  testWidgets('repite la sincronización si la app vuelve durante una carga', (
    tester,
  ) async {
    final cubit = _VehicleTestCubit(phase: AuthPhase.online, rows: [_vehicle]);
    final firstSync = Completer<void>();
    cubit.syncHandler = () async {
      if (cubit.syncCalls == 1) {
        await firstSync.future;
      } else {
        cubit.rows = [];
      }
    };
    addTearDown(cubit.close);

    await tester.pumpWidget(MaterialApp(home: VehicleScreen(cubit: cubit)));
    await tester.pump();
    expect(find.byType(CircularProgressIndicator), findsOneWidget);

    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    firstSync.complete();
    await tester.pumpAndSettle();

    expect(cubit.syncCalls, 2);
    expect(find.text('1234ABC · Toyota Hilux'), findsNothing);
    expect(find.text('No hay vehículos disponibles.'), findsOneWidget);
  });

  testWidgets(
    'no abre la pantalla si el perfil carece del permiso de lectura',
    (tester) async {
      final cubit = _VehicleTestCubit(
        phase: AuthPhase.offline,
        rows: [_vehicle],
      );
      final deniedProfile = AuthProfile.fromJson({
        ..._profile.json,
        'permissions': <String>[],
      });
      cubit.setPhase(AuthPhase.offline, profile: deniedProfile);
      addTearDown(cubit.close);

      await tester.pumpWidget(
        MaterialApp(
          home: Builder(
            builder: (context) => Scaffold(
              body: TextButton(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => VehicleScreen(cubit: cubit),
                  ),
                ),
                child: const Text('Abrir vehículos'),
              ),
            ),
          ),
        ),
      );
      await tester.tap(find.text('Abrir vehículos'));
      await tester.pumpAndSettle();

      expect(find.text('1234ABC · Toyota Hilux'), findsNothing);
      expect(cubit.syncCalls, 0);
    },
  );
}
