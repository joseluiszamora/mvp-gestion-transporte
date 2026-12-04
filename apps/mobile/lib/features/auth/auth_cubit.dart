import 'dart:async';

import 'package:flutter_bloc/flutter_bloc.dart';

import 'auth_data.dart';

enum AuthPhase { loading, signedOut, offlineLocked, online, offline }

class AuthState {
  const AuthState(
    this.phase, {
    this.profile,
    this.error,
    this.busy = false,
    this.canRetry = false,
  });

  final AuthPhase phase;
  final AuthProfile? profile;
  final String? error;
  final bool busy;
  final bool canRetry;
}

class AuthCubit extends Cubit<AuthState> {
  AuthCubit(this._api, this._storage, this._offline)
    : super(const AuthState(AuthPhase.loading));

  final AuthApi _api;
  final SessionStorage _storage;
  final OfflineAccess _offline;
  SavedSession? _session;
  Timer? _expiry;
  bool _working = false;
  String? _access;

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
      await _complete(await _api.login(email, password));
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

  Future<void> _complete(SessionTokens tokens, {SavedSession? previous}) async {
    // Store the rotated refresh before the next network request.
    final pending = SavedSession(
      refresh: tokens.refresh,
      profile: previous?.profile,
      anchor: previous?.anchor,
    );
    await _storage.save(pending);
    _session = pending;
    final profile = await _api.profile(tokens.access);
    final session = SavedSession(
      refresh: tokens.refresh,
      profile: profile,
      anchor: await _offline.clock(),
    );
    await _storage.save(session);
    _session = session;
    _access = tokens.access;
    if (!isClosed) emit(AuthState(AuthPhase.online, profile: profile));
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
  Future<void> close() {
    _expiry?.cancel();
    return super.close();
  }
}
