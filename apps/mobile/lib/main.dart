import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

import 'core/sync/local_database.dart';
import 'core/sync/sync_engine.dart';
import 'core/sync/sync_store.dart';
import 'features/auth/auth_cubit.dart';
import 'features/auth/auth_data.dart';
import 'features/auth/auth_screen.dart';

const _themeStorageKey = 'goliat_theme_mode_v1';
const _themeStorage = FlutterSecureStorage();
final ValueNotifier<ThemeMode> appThemeMode = ValueNotifier<ThemeMode>(
  ThemeMode.system,
);

Future<void> loadAppThemeMode() async {
  try {
    final saved = await _themeStorage.read(key: _themeStorageKey);
    appThemeMode.value = switch (saved) {
      'light' => ThemeMode.light,
      'dark' => ThemeMode.dark,
      _ => ThemeMode.system,
    };
  } catch (_) {
    appThemeMode.value = ThemeMode.system;
  }
}

Future<void> setAppThemeMode(ThemeMode mode) async {
  appThemeMode.value = mode;
  final serialized = switch (mode) {
    ThemeMode.light => 'light',
    ThemeMode.dark => 'dark',
    ThemeMode.system => 'system',
  };
  try {
    await _themeStorage.write(key: _themeStorageKey, value: serialized);
  } catch (_) {
    // Ignore storage errors in tests or unsupported platforms.
  }
}

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  await loadAppThemeMode();
  runApp(const GestionTransporteApp());
}

class GestionTransporteApp extends StatelessWidget {
  const GestionTransporteApp({super.key});

  ThemeData _buildTheme(Brightness brightness) {
    final isDark = brightness == Brightness.dark;
    // Exact Azul Corporativo tokens from apps/admin
    final bg = isDark ? const Color(0xff020617) : const Color(0xfff8fafc);
    final fg = isDark ? const Color(0xfff8fafc) : const Color(0xff0f172a);
    final card = isDark ? const Color(0xff0f172a) : const Color(0xffffffff);
    final barBg = isDark ? const Color(0xff090f1f) : const Color(0xffffffff);
    final primary = isDark ? const Color(0xff3b82f6) : const Color(0xff2563eb);
    final secondary = isDark ? const Color(0xff1e293b) : const Color(0xfff1f5f9);
    final mutedFg = isDark ? const Color(0xff94a3b8) : const Color(0xff64748b);
    final accent = isDark ? const Color(0xff1e293b) : const Color(0xffeff6ff);
    final destructive = isDark ? const Color(0xffef4444) : const Color(0xffdc2626);
    final border = isDark ? const Color(0xff1e293b) : const Color(0xffe2e8f0);
    final inputBorder = isDark ? const Color(0xff334155) : const Color(0xffcbd5e1);

    final colorScheme = ColorScheme(
      brightness: brightness,
      primary: primary,
      onPrimary: Colors.white,
      primaryContainer: accent,
      onPrimaryContainer: isDark ? const Color(0xff93c5fd) : const Color(0xff1d4ed8),
      secondary: secondary,
      onSecondary: fg,
      secondaryContainer: secondary,
      onSecondaryContainer: fg,
      error: destructive,
      onError: Colors.white,
      surface: card,
      onSurface: fg,
      onSurfaceVariant: mutedFg,
      outline: inputBorder,
      outlineVariant: border,
    );

    final baseTypography = Typography.material2021(
      platform: TargetPlatform.android,
    );
    final baseTextTheme = isDark ? baseTypography.white : baseTypography.black;

    return ThemeData(
      useMaterial3: true,
      colorScheme: colorScheme,
      scaffoldBackgroundColor: bg,
      dividerTheme: DividerThemeData(color: border, thickness: 1, space: 1),
      textTheme: baseTextTheme
          .apply(bodyColor: fg, displayColor: fg)
          .copyWith(
            headlineSmall: TextStyle(
              fontSize: 22,
              fontWeight: FontWeight.w700,
              letterSpacing: -0.4,
              color: fg,
            ),
            titleMedium: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w600,
              letterSpacing: -0.2,
              color: fg,
            ),
            bodySmall: TextStyle(fontSize: 12, color: mutedFg),
          ),
      appBarTheme: AppBarTheme(
        backgroundColor: barBg,
        foregroundColor: fg,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        surfaceTintColor: Colors.transparent,
        shape: Border(bottom: BorderSide(color: border)),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: barBg,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        height: 66,
        indicatorColor: accent,
        iconTheme: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return IconThemeData(
            size: 22,
            color: selected ? primary : mutedFg,
          );
        }),
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return TextStyle(
            fontSize: 11,
            fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
            color: selected ? primary : mutedFg,
          );
        }),
      ),
      cardTheme: CardThemeData(
        color: card,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: border),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: card,
        hintStyle: TextStyle(color: mutedFg),
        labelStyle: TextStyle(color: mutedFg),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: inputBorder),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: inputBorder),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: primary, width: 1.6),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: destructive),
        ),
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size.fromHeight(46),
          textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size.fromHeight(46),
          foregroundColor: fg,
          backgroundColor: card,
          side: BorderSide(color: border),
          textStyle: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      ),
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
          TargetPlatform.iOS: FadeForwardsPageTransitionsBuilder(),
        },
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
    return ValueListenableBuilder<ThemeMode>(
      valueListenable: appThemeMode,
      builder: (context, mode, _) => MaterialApp(
        title: 'GOLIAT',
        debugShowCheckedModeBanner: false,
        theme: _buildTheme(Brightness.light),
        darkTheme: _buildTheme(Brightness.dark),
        themeMode: mode,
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
                    deviceIdentity: DeviceIdentity(
                      endpoint,
                      const SecureDeviceIdStore(),
                    ),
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
      ),
    );
  }
}
