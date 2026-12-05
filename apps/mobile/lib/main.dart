import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'core/sync/local_database.dart';
import 'core/sync/sync_engine.dart';
import 'core/sync/sync_store.dart';
import 'features/auth/auth_cubit.dart';
import 'features/auth/auth_data.dart';
import 'features/auth/auth_screen.dart';

void main() => runApp(const GestionTransporteApp());

class GestionTransporteApp extends StatelessWidget {
  const GestionTransporteApp({super.key});

  @override
  Widget build(BuildContext context) {
    const seed = Color(0xff176454);
    const configured = String.fromEnvironment('API_BASE_URL');
    final endpoint = Uri.tryParse(configured.replaceFirst(RegExp(r'/+$'), ''));
    final valid =
        endpoint != null &&
        endpoint.hasAuthority &&
        endpoint.userInfo.isEmpty &&
        !endpoint.hasQuery &&
        !endpoint.hasFragment &&
        (endpoint.scheme == 'https' ||
            (kDebugMode && endpoint.scheme == 'http'));
    return MaterialApp(
      title: 'Gestión de Transporte',
      theme: ThemeData(colorSchemeSeed: seed),
      darkTheme: ThemeData(colorSchemeSeed: seed, brightness: Brightness.dark),
      home: valid
          ? BlocProvider(
              create: (_) {
                final api = AuthApi(endpoint);
                final database = SyncDatabase.open();
                final sync = SyncEngine(
                  api: api,
                  store: SyncStore(
                    database,
                    EncryptedPayloadCodec(const SecureSyncKeyStore()),
                  ),
                  endpoint: endpoint,
                  deviceIdentity: DeviceIdentity(endpoint, const SecureDeviceIdStore()),
                );
                return AuthCubit(
                  api,
                  SessionStorage(endpoint),
                  OfflineAccess(),
                  syncEngine: sync,
                )..restore();
              },
              child: const AuthScreen(),
            )
          : Scaffold(
              appBar: AppBar(title: const Text('Gestión de Transporte')),
              body: const SafeArea(
                child: Center(
                  child: Padding(
                    padding: EdgeInsets.all(24),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        Text('Entorno de desarrollo'),
                        Text('Configura API_BASE_URL para iniciar sesión.'),
                      ],
                    ),
                  ),
                ),
              ),
            ),
    );
  }
}
