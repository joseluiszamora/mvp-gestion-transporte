import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../auth/auth_cubit.dart';
import '../auth/auth_data.dart';

class VehicleScreen extends StatefulWidget {
  const VehicleScreen({required this.cubit, super.key});

  final AuthCubit cubit;

  @override
  State<VehicleScreen> createState() => _VehicleScreenState();
}

class _VehicleScreenState extends State<VehicleScreen>
    with WidgetsBindingObserver {
  List<Json> _rows = [];
  DateTime? _lastUpdated;
  String? _error;
  bool _busy = false;
  bool _refreshPending = false;

  static const _states = {
    'ACTIVE': 'Activo',
    'MAINTENANCE': 'Mantenimiento',
    'INACTIVE': 'Inactivo',
    'OUT_OF_SERVICE': 'Fuera de servicio',
  };

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) {
        if (!_canRead(widget.cubit.state.profile)) {
          Navigator.of(context).maybePop();
          return;
        }
        _load(syncOnline: widget.cubit.state.phase == AuthPhase.online);
      }
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    if (!_canRead(widget.cubit.state.profile)) return;
    if (_busy) {
      _refreshPending = true;
      return;
    }
    unawaited(_load(syncOnline: widget.cubit.state.phase == AuthPhase.online));
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  bool _canRead(AuthProfile? profile) =>
      profile != null &&
      (profile.permissions.contains('vehicles.read_assigned') ||
          profile.permissions.contains('vehicles.read_all'));

  Future<void> _load({bool syncOnline = false}) async {
    if (_busy) {
      _refreshPending = true;
      return;
    }
    _busy = true;
    if (mounted) setState(() => _error = null);
    try {
      if (syncOnline && widget.cubit.state.phase == AuthPhase.online) {
        await widget.cubit.syncNow();
      }
      await _readCache();
    } on AuthProblem catch (error) {
      if (widget.cubit.state.phase == AuthPhase.offline) {
        await _readCache();
      }
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) {
        setState(
          () => _error = 'No se pudo actualizar los vehículos guardados.',
        );
      }
    } finally {
      _busy = false;
      if (mounted) setState(() {});
      if (_refreshPending && mounted) {
        _refreshPending = false;
        await _load(syncOnline: widget.cubit.state.phase == AuthPhase.online);
      }
    }
  }

  Future<void> _readCache() async {
    final rows = await widget.cubit.cachedVehicles();
    final lastUpdated = await widget.cubit.lastSyncAt();
    if (mounted) {
      setState(() {
        _rows = rows;
        _lastUpdated = lastUpdated;
        _error = widget.cubit.state.syncError;
      });
    }
  }

  @override
  Widget build(BuildContext context) => BlocListener<AuthCubit, AuthState>(
    bloc: widget.cubit,
    listener: (context, state) {
      if (state.phase == AuthPhase.signedOut || !_canRead(state.profile)) {
        Navigator.of(context).maybePop();
      } else if (state.syncing && _rows.isNotEmpty) {
        setState(() => _rows = []);
      } else if (!state.syncing && state.phase == AuthPhase.online && !_busy) {
        _readCache();
      } else if (state.phase == AuthPhase.offline && !_busy) {
        _readCache();
      }
    },
    child: BlocBuilder<AuthCubit, AuthState>(
      bloc: widget.cubit,
      builder: (context, state) => Scaffold(
        appBar: AppBar(
          title: const Text('Vehículos'),
          actions: [
            IconButton(
              tooltip: state.phase == AuthPhase.offline
                  ? 'Leer copia guardada'
                  : 'Actualizar vehículos',
              onPressed: _busy || state.syncing
                  ? null
                  : () => _load(syncOnline: state.phase == AuthPhase.online),
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        body: SafeArea(
          child: ListView(
            padding: const EdgeInsets.all(16),
            children: [
              if (state.phase == AuthPhase.offline)
                Semantics(
                  liveRegion: true,
                  child: Text(
                    'Sin conexión. Se muestra la última copia guardada.',
                  ),
                ),
              if (_lastUpdated != null)
                Text('Actualizado: ${_formatDate(_lastUpdated!)}'),
              if (_error != null || state.syncError != null) ...[
                Semantics(
                  liveRegion: true,
                  child: Text(_error ?? state.syncError!),
                ),
                TextButton(
                  onPressed: _busy || state.syncing
                      ? null
                      : () =>
                            _load(syncOnline: state.phase == AuthPhase.online),
                  child: const Text('Reintentar'),
                ),
              ],
              if (_busy || state.syncing)
                const Center(child: CircularProgressIndicator()),
              if (!_busy && !state.syncing && _rows.isEmpty)
                Center(
                  child: Text(
                    state.phase == AuthPhase.offline
                        ? 'No hay una copia de vehículos guardada. Conéctate para actualizarla.'
                        : 'No hay vehículos disponibles.',
                  ),
                ),
              if (!state.syncing)
                for (final row in _rows) _vehicleCard(row),
            ],
          ),
        ),
      ),
    ),
  );

  Widget _vehicleCard(Json row) => Card(
    child: ExpansionTile(
      title: Text('${row['plate']} · ${row['brand']} ${row['model']}'),
      subtitle: Text(_states[row['status']] ?? 'Estado no disponible'),
      childrenPadding: const EdgeInsets.all(16),
      expandedCrossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text('Código: ${row['code']}'),
        Text('Tipo: ${(row['vehicleType'] as Json)['name']}'),
        if ((row['fuelTypes'] as List).isNotEmpty)
          Text(
            'Combustibles: ${(row['fuelTypes'] as List).cast<Json>().map((fuel) => fuel['name']).join(', ')}',
          ),
        if (row['latestOdometer'] case final Json reading)
          Text('Última lectura: ${reading['km']} km')
        else
          const Text('Sin lecturas de kilometraje.'),
      ],
    ),
  );

  String _formatDate(DateTime value) {
    final local = value.toLocal();
    final day = local.day.toString().padLeft(2, '0');
    final month = local.month.toString().padLeft(2, '0');
    final hour = local.hour.toString().padLeft(2, '0');
    final minute = local.minute.toString().padLeft(2, '0');
    return '$day/$month/${local.year} $hour:$minute';
  }
}
