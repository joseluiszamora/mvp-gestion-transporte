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

  ThemeData _buildTheme(Brightness brightness) {
    final isDark = brightness == Brightness.dark;
    final colorScheme = ColorScheme.fromSeed(
      seedColor: isDark ? const Color(0xff3b82f6) : const Color(0xff2563eb),
      brightness: brightness,
      primary: isDark ? const Color(0xff3b82f6) : const Color(0xff2563eb),
      surface: isDark ? const Color(0xff0f172a) : const Color(0xffffffff),
    );
    final borderColor = isDark ? const Color(0xff1e293b) : const Color(0xffe2e8f0);
    return ThemeData(
      useMaterial3: true,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: isDark ? const Color(0xff020617) : const Color(0xfff8fafc),
      appBarTheme: AppBarTheme(
        backgroundColor: isDark ? const Color(0xff090f1f) : const Color(0xffffffff),
        foregroundColor: colorScheme.onSurface,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        shape: Border(bottom: BorderSide(color: borderColor)),
      ),
      cardTheme: CardThemeData(
        color: isDark ? const Color(0xff0f172a) : const Color(0xffffffff),
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: borderColor),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: isDark ? const Color(0xff0f172a) : const Color(0xffffffff),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: borderColor),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: borderColor),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: colorScheme.primary, width: 1.5),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size.fromHeight(46),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size.fromHeight(46),
          side: BorderSide(color: borderColor),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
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
      title: 'GOLIAT',
      debugShowCheckedModeBanner: false,
      theme: _buildTheme(Brightness.light),
      darkTheme: _buildTheme(Brightness.dark),
      themeMode: ThemeMode.system,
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
