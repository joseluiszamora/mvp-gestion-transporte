import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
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

void main() {
  testWidgets('actualiza la lista cuando el conductor pierde su asignación', (
    tester,
  ) async {
    final initial = Completer<Json>();
    var assigned = true;

    await tester.pumpWidget(
      MaterialApp(
        home: VehicleScreen(
          load: (_) => assigned
              ? initial.future
              : Future<Json>.value({'data': [], 'nextCursor': null}),
        ),
      ),
    );
    expect(find.byType(CircularProgressIndicator), findsOneWidget);

    initial.complete({'data': [_vehicle], 'nextCursor': null});
    await tester.pumpAndSettle();

    final vehicle = find.text('1234ABC · Toyota Hilux');
    await tester.tap(vehicle);
    await tester.pumpAndSettle();
    expect(find.text('Combustibles: Gasolina, GNV'), findsOneWidget);
    expect(find.text('Última lectura: 1200 km'), findsOneWidget);

    assigned = false;
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    await tester.pumpAndSettle();

    expect(vehicle, findsNothing);
    expect(find.text('No hay vehículos disponibles.'), findsOneWidget);
  });

  testWidgets('descarta una consulta en curso al volver a la app', (
    tester,
  ) async {
    final beforeResume = Completer<Json>();
    final afterResume = Completer<Json>();
    var requests = 0;

    await tester.pumpWidget(
      MaterialApp(
        home: VehicleScreen(
          load: (_) => ++requests == 1 ? beforeResume.future : afterResume.future,
        ),
      ),
    );
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.paused);
    tester.binding.handleAppLifecycleStateChanged(AppLifecycleState.resumed);
    beforeResume.complete({'data': [_vehicle], 'nextCursor': null});
    await tester.pump();

    expect(requests, 2);
    expect(find.text('1234ABC · Toyota Hilux'), findsNothing);

    afterResume.complete({'data': [], 'nextCursor': null});
    await tester.pumpAndSettle();
    expect(find.text('No hay vehículos disponibles.'), findsOneWidget);
  });

  testWidgets('permite reintentar la consulta después de perder conexión', (
    tester,
  ) async {
    var connected = false;

    await tester.pumpWidget(
      MaterialApp(
        home: VehicleScreen(
          load: (_) async {
            if (!connected) {
              throw const AuthProblem('Verifica tu conexión.', network: true);
            }
            return {'data': [], 'nextCursor': null};
          },
        ),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Verifica tu conexión.'), findsOneWidget);

    connected = true;
    await tester.tap(find.text('Reintentar'));
    await tester.pumpAndSettle();
    expect(find.text('Verifica tu conexión.'), findsNothing);
    expect(find.text('No hay vehículos disponibles.'), findsOneWidget);
  });
}
