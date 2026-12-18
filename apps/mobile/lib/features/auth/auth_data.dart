import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:flutter/services.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:local_auth/local_auth.dart';

import '../../core/sync/sync_types.dart';

typedef Json = Map<String, dynamic>;
typedef SessionTokens = ({String access, String refresh});

class AuthProblem implements Exception {
  const AuthProblem(
    this.message, {
    this.network = false,
    this.invalid = false,
    this.expired = false,
  });

  final String message;
  final bool network;
  final bool invalid;
  final bool expired;
}

class AuthApi implements SyncApiClient {
  AuthApi(Uri base)
    : _http = Dio(
        BaseOptions(
          baseUrl: base.toString(),
          connectTimeout: const Duration(seconds: 10),
          receiveTimeout: const Duration(seconds: 12),
          sendTimeout: const Duration(seconds: 10),
        ),
      );

  final Dio _http;

  Future<Json> _request(
    String path, {
    Json? body,
    String? bearer,
    Json? query,
    String? method,
  }) async {
    try {
      final response = await _http.request<Object?>(
        path,
        data: body,
        queryParameters: query,
        options: Options(
          method: method ?? (body == null ? 'GET' : 'POST'),
          headers: bearer == null ? null : {'Authorization': 'Bearer $bearer'},
          followRedirects: false,
        ),
      );
      return response.data as Json? ?? {};
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      final response = error.response?.data;
      final message = response is Json ? response['message'] : null;
      final network = switch (error.type) {
        DioExceptionType.connectionTimeout ||
        DioExceptionType.sendTimeout ||
        DioExceptionType.receiveTimeout ||
        DioExceptionType.connectionError => true,
        _ => false,
      };
      throw AuthProblem(
        message is String
            ? message
            : network
            ? 'No se pudo conectar. Verifica tu conexión.'
            : 'No se pudo completar la solicitud.',
        network: network,
        invalid: status == 401 || status == 403,
        expired: status == 401,
      );
    }
  }

  SessionTokens _tokens(Json json) => (
    access: json['accessToken'] as String,
    refresh: json['refreshToken'] as String,
  );

  Future<SessionTokens> login(String email, String password) async => _tokens(
    await _request(
      '/auth/login',
      body: {'client': 'mobile', 'email': email.trim(), 'password': password},
    ),
  );

  Future<SessionTokens> renew(String refresh) async => _tokens(
    await _request(
      '/auth/refresh',
      body: {'client': 'mobile', 'refreshToken': refresh},
    ),
  );

  Future<AuthProfile> profile(String bearer) async =>
      AuthProfile.fromJson(await _request('/auth/me', bearer: bearer));

  Future<Json> vehicles(String bearer, String? cursor) => _request(
    '/vehicles',
    bearer: bearer,
    query: {'limit': 25, 'cursor': ?cursor},
  );

  Future<List<Json>> listFaultReports(String access) async {
    final json = await _request('/maintenance/fault-reports', bearer: access);
    final raw = json['data'];
    if (raw is! List) return const [];
    return raw.whereType<Json>().toList();
  }

  Future<Json> createFaultReport(String access, Json body) =>
      _request('/maintenance/fault-reports', bearer: access, body: body);

  Future<List<Json>> listMaintenanceOrders(String access) async {
    final json = await _request('/maintenance/orders', bearer: access);
    final raw = json['data'];
    if (raw is! List) return const [];
    return raw.whereType<Json>().toList();
  }

  Future<List<Json>> listMaintenancePlans(String access) async {
    final json = await _request('/maintenance/plans', bearer: access);
    final raw = json['data'];
    if (raw is! List) return const [];
    return raw.whereType<Json>().toList();
  }

  Future<Json> transitionMaintenanceOrder(
    String access,
    String id,
    Json body,
  ) => _request('/maintenance/orders/$id/transition', bearer: access, body: body);

  Future<Json> tripLookups(String access) =>
      _request('/trips/lookups', bearer: access);

  Future<List<Json>> listTrips(String access) async {
    final json = await _request('/trips', bearer: access);
    final raw = json['data'];
    if (raw is! List) return const [];
    return raw.whereType<Json>().toList();
  }

  Future<Json> createTrip(String access, Json body) =>
      _request('/trips', bearer: access, body: body);

  Future<Json> updateTrip(String access, String id, Json body) =>
      _request('/trips/$id', bearer: access, body: body, method: 'PATCH');

  Future<List<Json>> listClients(String access) async {
    final json = await _request('/trips/clients', bearer: access);
    final raw = json['data'];
    if (raw is! List) return const [];
    return raw.whereType<Json>().toList();
  }

  Future<Json> createClient(String access, Json body) =>
      _request('/trips/clients', bearer: access, body: body);

  Future<Json> recordVehicleOdometer(
    String access,
    String vehicleId,
    Json body,
  ) => _request('/vehicles/$vehicleId/odometer', bearer: access, body: body);

  Future<Json> updateMovement(String access, String id, Json body) =>
      _request('/movements/$id', bearer: access, body: body, method: 'PATCH');

  @override
  Future<SyncJson> registerDevice(String accessToken, String installationId) =>
      _request(
        '/sync/devices',
        bearer: accessToken,
        body: {'installationId': installationId},
      );

  @override
  Future<SyncJson> pull(String accessToken, String? cursor) =>
      _request('/sync/pull', bearer: accessToken, query: {'cursor': ?cursor});

  @override
  Future<SyncJson> push(String accessToken, List<SyncJson> operations) =>
      _request(
        '/sync/push',
        bearer: accessToken,
        body: {'operations': operations},
      );

  @override
  Future<SyncJson> uploadMovementAttachment({
    required String accessToken,
    required String movementId,
    required String attachmentId,
    required String mime,
    required Uint8List bytes,
  }) async {
    try {
      final response = await _http.post<Object?>(
        '/movements/$movementId/attachments',
        data: bytes,
        options: Options(
          headers: {
            'Authorization': 'Bearer $accessToken',
            'Content-Type': mime,
            'X-Attachment-Id': attachmentId,
          },
          followRedirects: false,
        ),
      );
      return response.data as Json? ?? {};
    } on DioException catch (error) {
      final status = error.response?.statusCode;
      final response = error.response?.data;
      final message = response is Json ? response['message'] : null;
      final network = switch (error.type) {
        DioExceptionType.connectionTimeout ||
        DioExceptionType.sendTimeout ||
        DioExceptionType.receiveTimeout ||
        DioExceptionType.connectionError => true,
        _ => false,
      };
      throw AuthProblem(
        message is String
            ? message
            : network
            ? 'No se pudo cargar el comprobante; se conserva en este dispositivo.'
            : 'El servidor rechazó el comprobante.',
        network: network,
        invalid: status == 401 || status == 403,
        expired: status == 401,
      );
    }
  }

  Future<void> logout(String refresh) async {
    await _request(
      '/auth/logout',
      body: {'client': 'mobile', 'refreshToken': refresh},
    );
  }
}

class AuthProfile {
  AuthProfile.fromJson(this.json)
    : userId = (json['user'] as Json)['id'] as String,
      companyId = (json['company'] as Json)['id'] as String,
      name = (json['user'] as Json)['name'] as String,
      email = (json['user'] as Json)['emailNormalized'] as String,
      company = (json['company'] as Json)['name'] as String,
      roles = List<String>.from(json['roles'] as List),
      permissions = List<String>.from(json['permissions'] as List? ?? const []);

  final Json json;
  final String userId;
  final String companyId;
  final String name;
  final String email;
  final String company;
  final List<String> roles;
  final List<String> permissions;
}

typedef BootClock = ({int boot, int elapsedMs});

class OfflineAccess {
  static const window = Duration(days: 7);
  static const _clock = MethodChannel('com.gestiontransporte/auth_clock');
  final LocalAuthentication _localAuth = LocalAuthentication();

  Future<BootClock?> clock() async {
    try {
      final value = await _clock.invokeMapMethod<String, int>('sample');
      final boot = value?['boot'];
      final elapsed = value?['elapsedMs'];
      return boot == null || elapsed == null
          ? null
          : (boot: boot, elapsedMs: elapsed);
    } on PlatformException {
      return null;
    } on MissingPluginException {
      return null;
    }
  }

  Future<bool> unlock() => _localAuth.authenticate(
    localizedReason: 'Confirma tu identidad para acceder sin conexión.',
    persistAcrossBackgrounding: true,
  );

  Duration remaining(BootClock? anchor, BootClock? current) {
    if (anchor == null ||
        current == null ||
        anchor.boot != current.boot ||
        current.elapsedMs < anchor.elapsedMs) {
      return Duration.zero;
    }
    final remaining =
        window.inMilliseconds - (current.elapsedMs - anchor.elapsedMs);
    return Duration(milliseconds: remaining > 0 ? remaining : 0);
  }
}

class SavedSession {
  const SavedSession({required this.refresh, this.profile, this.anchor});

  factory SavedSession.fromJson(Json json) {
    final saved = json['profile'];
    final boot = json['boot'];
    final elapsed = json['elapsedMs'];
    return SavedSession(
      refresh: json['/auth/refresh'] as String,
      profile: saved is Json ? AuthProfile.fromJson(saved) : null,
      anchor: boot is int && elapsed is int
          ? (boot: boot, elapsedMs: elapsed)
          : null,
    );
  }

  final String refresh;
  final AuthProfile? profile;
  final BootClock? anchor;

  Json toJson() => {
    '/auth/refresh': refresh,
    if (profile != null) 'profile': profile!.json,
    if (anchor != null) 'boot': anchor!.boot,
    if (anchor != null) 'elapsedMs': anchor!.elapsedMs,
  };
}

class SessionStorage {
  SessionStorage(Uri endpoint)
    : _key = 'auth_session_v1_${Uri.encodeComponent(endpoint.toString())}';

  final String _key;
  final FlutterSecureStorage _storage = const FlutterSecureStorage();

  Future<SavedSession?> read() async {
    final raw = await _storage.read(key: _key);
    if (raw == null) return null;
    try {
      return SavedSession.fromJson(jsonDecode(raw) as Json);
    } on FormatException {
      await clear();
      return null;
    } on TypeError {
      await clear();
      return null;
    }
  }

  Future<void> save(SavedSession session) =>
      _storage.write(key: _key, value: jsonEncode(session.toJson()));

  Future<void> clear() => _storage.delete(key: _key);
}
