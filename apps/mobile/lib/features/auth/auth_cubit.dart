import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';

import '../../core/sync/sync_engine.dart';
import '../../core/sync/sync_store.dart';
import 'auth_data.dart';

enum AuthPhase { loading, signedOut, offlineLocked, online, offline }

class AuthState {
  const AuthState(
    this.phase, {
    this.profile,
    this.error,
    this.busy = false,
    this.canRetry = false,
    this.syncing = false,
    this.syncError,
  });

  final AuthPhase phase;
  final AuthProfile? profile;
  final String? error;
  final bool busy;
  final bool canRetry;
  final bool syncing;
  final String? syncError;
}

class AuthCubit extends Cubit<AuthState> {
  AuthCubit(this._api, this._storage, this._offline, {this._syncEngine})
    : super(const AuthState(AuthPhase.loading));

  final AuthApi _api;
  final SessionStorage _storage;
  final OfflineAccess _offline;
  final SyncEngine? _syncEngine;
  SavedSession? _session;
  Timer? _expiry;
  bool _working = false;
  String? _access;
  String? _validatedSyncScope;

  String? get accessToken => state.phase == AuthPhase.online ? _access : null;

  Future<Json> vehicles(String? cursor) async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem(
        'Conéctate y verifica tu sesión para consultar vehículos.',
      );
    }
    try {
      return await _api.vehicles(access, cursor);
    } on AuthProblem catch (error) {
      if (!error.expired) rethrow;
      await restore();
      final renewed = accessToken;
      if (renewed == null) {
        throw AuthProblem(
          state.error ?? 'Vuelve a iniciar sesión para continuar.',
        );
      }
      return _api.vehicles(renewed, cursor);
    }
  }

  Future<SyncScope?> _scope(AuthProfile? profile) {
    final engine = _syncEngine;
    if (engine == null || profile == null) return Future.value(null);
    return engine.scopeFor(
      companyId: profile.companyId,
      userId: profile.userId,
      permissions: profile.permissions,
    );
  }

  Future<List<Json>> cachedVehicles() async {
    return cachedEntities('vehicles');
  }

  Future<List<Json>> cachedMovements() async =>
      cachedEntities('financial-movements');

  Future<List<Json>> cachedCatalog(String name) async => cachedEntities(name);

  Future<List<Json>> cachedEntities(String entityType) async {
    final profile = state.profile;
    final engine = _syncEngine;
    if (profile == null || engine == null || state.syncing) return [];
    final scope = await _scope(profile);
    if (scope == null) return [];
    if (state.phase == AuthPhase.online && _validatedSyncScope != scope.hash) {
      return [];
    }
    if (state.phase != AuthPhase.online && state.phase != AuthPhase.offline) {
      return [];
    }
    return engine.cachedEntities(scope, entityType);
  }

  Future<DateTime?> lastSyncAt() async {
    final scope = await _scope(state.profile);
    final engine = _syncEngine;
    if (scope == null || engine == null) return null;
    return engine.lastPull(scope);
  }

  Future<List<PendingSyncOperation>> outbox() async {
    final scope = await _scope(state.profile);
    final engine = _syncEngine;
    if (scope == null || engine == null) return [];
    return engine.outbox(scope);
  }

  Future<bool> enqueueOfflineOperation({
    required String operationId,
    required String entityId,
    required String action,
    required Json payload,
    MovementAttachmentInput? attachment,
  }) async {
    final scope = await _scope(state.profile);
    final engine = _syncEngine;
    if (scope == null ||
        engine == null ||
        state.profile == null ||
        state.phase == AuthPhase.signedOut) {
      throw StateError('No hay una sesión local para guardar esta operación.');
    }
    return engine.enqueue(
      scope: scope,
      operationId: operationId,
      entityId: entityId,
      action: action,
      payload: payload,
      attachment: attachment,
    );
  }

  Future<bool> editOfflineOperation({
    required String operationId,
    required Json payload,
    MovementAttachmentInput? attachment,
  }) async {
    final scope = await _scope(state.profile);
    final engine = _syncEngine;
    if (scope == null || engine == null || state.profile == null) {
      throw StateError('No hay una sesión local para editar esta operación.');
    }
    return engine.editPending(
      scope: scope,
      operationId: operationId,
      payload: payload,
      attachment: attachment,
    );
  }

  Future<void> retryPendingAttachment(String operationId) async {
    final scope = await _scope(state.profile);
    final engine = _syncEngine;
    if (scope == null || engine == null) {
      throw StateError(
        'No hay una sesión local para reintentar el comprobante.',
      );
    }
    await engine.retryAttachment(scope, operationId);
  }

  Future<List<int>?> pendingAttachmentBytes(String operationId) async {
    final scope = await _scope(state.profile);
    final engine = _syncEngine;
    if (scope == null || engine == null) return null;
    return engine.attachmentBytes(scope, operationId);
  }

  Future<List<Json>> listFaultReports() async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem('Sin conexión para consultar reportes de fallas.', network: true);
    }
    return _api.listFaultReports(access);
  }

  Future<Json> createFaultReport(Json body) async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem('Sin conexión. Conéctate a internet para enviar el reporte.', network: true);
    }
    return _api.createFaultReport(access, body);
  }

  Future<List<Json>> listMaintenanceOrders() async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem('Sin conexión para consultar órdenes de trabajo.', network: true);
    }
    return _api.listMaintenanceOrders(access);
  }

  Future<List<Json>> listMaintenancePlans() async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem('Sin conexión para consultar planes preventivos.', network: true);
    }
    return _api.listMaintenancePlans(access);
  }

  Future<Json> transitionMaintenanceOrder(String id, Json body) async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem('Sin conexión para actualizar la orden.', network: true);
    }
    return _api.transitionMaintenanceOrder(access, id, body);
  }

  Future<Json> tripLookups() async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem('Sin conexión para cargar catálogos de viajes.', network: true);
    }
    return _api.tripLookups(access);
  }

  Future<List<Json>> listTrips() async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem('Sin conexión para consultar viajes.', network: true);
    }
    return _api.listTrips(access);
  }

  Future<Json> createTrip(Json body) async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem('Sin conexión. Conéctate a internet para registrar el viaje.', network: true);
    }
    return _api.createTrip(access, body);
  }

  Future<Json> updateTrip(String id, Json body) async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem('Sin conexión. Conéctate a internet para actualizar el viaje.', network: true);
    }
    return _api.updateTrip(access, id, body);
  }

  Future<List<Json>> listClients() async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem('Sin conexión para consultar clientes.', network: true);
    }
    return _api.listClients(access);
  }

  Future<Json> createClient(Json body) async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem('Sin conexión. Conéctate a internet para registrar el cliente.', network: true);
    }
    return _api.createClient(access, body);
  }

  Future<Json> recordVehicleOdometer(String vehicleId, Json body) async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem(
        'Sin conexión. Conéctate a internet para registrar el kilometraje.',
        network: true,
      );
    }
    return _api.recordVehicleOdometer(access, vehicleId, body);
  }

  Future<Json> updateMovement(String id, Json body) async {
    final access = accessToken;
    if (access == null) {
      throw const AuthProblem(
        'Sin conexión. Conéctate a internet para editar el movimiento.',
        network: true,
      );
    }
    return _api.updateMovement(access, id, body);
  }

  Future<void> syncNow() async {
    final engine = _syncEngine;
    final profile = state.profile;
    final access = accessToken;
    if (engine == null || profile == null || access == null) {
      throw const AuthProblem(
        'Conéctate y verifica tu sesión para sincronizar.',
      );
    }
    final scope = await _scope(profile);
    if (scope == null) return;
    _validatedSyncScope = null;
    emit(
      AuthState(state.phase, profile: profile, busy: state.busy, syncing: true),
    );
    try {
      await engine.synchronize(accessToken: access, scope: scope);
      _validatedSyncScope = scope.hash;
      if (!isClosed) {
        emit(AuthState(state.phase, profile: profile, busy: state.busy));
      }
    } on AuthProblem catch (error) {
      if (!isClosed) {
        if (error.network) {
          final offlinePhase = await _remaining() > Duration.zero
              ? AuthPhase.offline
              : AuthPhase.offlineLocked;
          _access = null;
          _validatedSyncScope = scope.hash;
          emit(
            AuthState(
              offlinePhase,
              profile: profile,
              busy: state.busy,
              error: error.message,
            ),
          );
          rethrow;
        }
        emit(
          AuthState(
            state.phase,
            profile: profile,
            busy: state.busy,
            syncError: error.message,
          ),
        );
      }
      rethrow;
    } catch (_) {
      if (!isClosed) {
        emit(
          AuthState(
            state.phase,
            profile: profile,
            busy: state.busy,
            syncError: 'No se pudo actualizar la copia local.',
          ),
        );
      }
      rethrow;
    }
  }

  Future<void> onForeground() async {
    if (state.phase == AuthPhase.offline) {
      await checkOfflineExpiry();
      return;
    }
    if (state.phase != AuthPhase.online) return;
    try {
      await syncNow();
    } on AuthProblem catch (error) {
      if (error.invalid) await restore();
    } catch (_) {
      // A failed background refresh keeps the previous local data available
      // only after the session has entered its explicit offline state.
    }
  }

  Future<void> restore() async {
    if (_working) return;
    _working = true;
    _expiry?.cancel();
    emit(const AuthState(AuthPhase.loading));
    try {
      _session = await _storage.read();
      final saved = _session;
      if (saved == null) {
        emit(const AuthState(AuthPhase.signedOut));
        return;
      }
      try {
        final tokens = await _api.renew(saved.refresh);
        await _complete(tokens, previous: saved);
      } on AuthProblem catch (error) {
        if (error.invalid) {
          await _forget();
          emit(AuthState(AuthPhase.signedOut, error: error.message));
        } else if (error.network && await _remaining() > Duration.zero) {
          emit(const AuthState(AuthPhase.offlineLocked));
        } else {
          emit(
            AuthState(
              AuthPhase.signedOut,
              error: error.message,
              canRetry: true,
            ),
          );
        }
      }
    } catch (_) {
      emit(
        const AuthState(
          AuthPhase.signedOut,
          error: 'No se pudo leer la sesión guardada.',
          canRetry: true,
        ),
      );
    } finally {
      _working = false;
    }
  }

  Future<void> login(String email, String password) async {
    if (_working) return;
    _working = true;
    emit(const AuthState(AuthPhase.signedOut, busy: true));
    try {
      await _complete(await _api.login(email, password), previous: _session);
    } on AuthProblem catch (error) {
      emit(
        AuthState(
          AuthPhase.signedOut,
          error: error.message,
          canRetry: _session != null,
        ),
      );
    } catch (_) {
      emit(
        const AuthState(
          AuthPhase.signedOut,
          error: 'No se pudo guardar la sesión.',
          canRetry: true,
        ),
      );
    } finally {
      _working = false;
    }
  }

  Future<bool> reconnectIfOffline() async {
    if (state.phase == AuthPhase.online) return true;
    if (state.phase != AuthPhase.offline || _working) return false;
    _working = true;
    try {
      final saved = _session ?? await _storage.read();
      if (saved == null) return false;
      final tokens = await _api.renew(saved.refresh);
      await _complete(tokens, previous: saved, autoSync: false);
      return state.phase == AuthPhase.online;
    } on AuthProblem catch (error) {
      if (error.invalid) {
        await _forget();
        if (!isClosed) {
          emit(AuthState(AuthPhase.signedOut, error: error.message));
        }
      }
      return false;
    } catch (_) {
      return false;
    } finally {
      _working = false;
    }
  }

  Future<void> _complete(
    SessionTokens tokens, {
    SavedSession? previous,
    bool autoSync = true,
  }) async {
    // Store the rotated refresh before the next network request.
    final pending = SavedSession(
      refresh: tokens.refresh,
      profile: previous?.profile,
      anchor: previous?.anchor,
    );
    await _storage.save(pending);
    _session = pending;
    final profile = await _api.profile(tokens.access);
    final scope = await _scope(profile);
    if (scope != null) await _syncEngine?.invalidateIfPermissionsChanged(scope);
    _validatedSyncScope = null;
    final session = SavedSession(
      refresh: tokens.refresh,
      profile: profile,
      anchor: await _offline.clock(),
    );
    await _storage.save(session);
    _session = session;
    _access = tokens.access;
    if (!isClosed) {
      emit(AuthState(AuthPhase.online, profile: profile));
      if (autoSync && _syncEngine != null) unawaited(_syncAfterAuthentication());
    }
  }

  Future<void> _syncAfterAuthentication() async {
    await Future<void>.delayed(Duration.zero);
    try {
      await syncNow();
    } on AuthProblem catch (error) {
      if (error.invalid) await restore();
    } catch (_) {
      // Login remains usable; a later foreground or manual retry can sync.
    }
  }

  Future<Duration> _remaining() async {
    if (_session?.profile == null) return Duration.zero;
    return _offline.remaining(_session?.anchor, await _offline.clock());
  }

  Future<void> unlock() async {
    if (_working || state.phase != AuthPhase.offlineLocked) return;
    _working = true;
    emit(const AuthState(AuthPhase.offlineLocked, busy: true));
    try {
      final valid = await _remaining() > Duration.zero;
      if (!valid) {
        _lockExpired();
        return;
      }
      if (!await _offline.unlock()) {
        emit(
          const AuthState(
            AuthPhase.offlineLocked,
            error: 'Confirma tu identidad para continuar.',
          ),
        );
        return;
      }
      final remaining = await _remaining();
      if (remaining <= Duration.zero) {
        _lockExpired();
        return;
      }
      _expiry = Timer(remaining, _lockExpired);
      emit(AuthState(AuthPhase.offline, profile: _session?.profile));
    } catch (_) {
      emit(
        const AuthState(
          AuthPhase.offlineLocked,
          error: 'Configura un bloqueo de pantalla para acceder sin conexión.',
        ),
      );
    } finally {
      _working = false;
    }
  }

  Future<void> checkOfflineExpiry() async {
    if (state.phase == AuthPhase.offline &&
        await _remaining() <= Duration.zero) {
      if (state.phase == AuthPhase.offline) _lockExpired();
    }
  }

  void _lockExpired() {
    if (!isClosed) {
      emit(
        const AuthState(
          AuthPhase.signedOut,
          error: 'El acceso sin conexión venció. Conéctate para continuar.',
          canRetry: true,
        ),
      );
    }
  }

  Future<void> logout() async {
    if (_working) return;
    final saved = _session;
    _working = true;
    emit(AuthState(state.phase, profile: state.profile, busy: true));
    try {
      String? message;
      if (saved != null) {
        try {
          await _api.logout(saved.refresh);
        } on AuthProblem catch (error) {
          if (!error.invalid) message = 'Sesión eliminada de este dispositivo. No se pudo confirmar el cierre en el servidor.';
        }
      }
      await _forget();
      emit(AuthState(AuthPhase.signedOut, error: message));
    } catch (_) {
      emit(
        AuthState(
          state.phase,
          profile: state.profile,
          error: 'No se pudo eliminar la sesión guardada.',
        ),
      );
    } finally {
      _working = false;
    }
  }

  Future<void> _forget() async {
    await _storage.clear();
    _expiry?.cancel();
    _session = null;
    _access = null;
  }

  @override
  Future<void> close() async {
    _expiry?.cancel();
    await _syncEngine?.close();
    await super.close();
  }
}
