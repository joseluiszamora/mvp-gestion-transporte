import 'dart:async';
import 'dart:math';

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

  bool get _canManage =>
      widget.cubit.state.profile?.permissions.contains('vehicles.manage') ??
      false;

  String _newUuidV4() {
    final random = Random.secure();
    final bytes = List<int>.generate(16, (_) => random.nextInt(256));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    final hex = bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
    return '${hex.substring(0, 8)}-${hex.substring(8, 12)}-'
        '${hex.substring(12, 16)}-${hex.substring(16, 20)}-'
        '${hex.substring(20)}';
  }

  Future<void> _openOdometerDialog(Json row) async {
    final latest = row['latestOdometer'] as Json?;
    final currentKm = latest?['km'] as int?;
    final kmCtrl = TextEditingController(
      text: currentKm != null ? '$currentKm' : '',
    );
    final notesCtrl = TextEditingController();
    String source = 'MANUAL';
    bool saving = false;
    String? formError;

    final saved = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setSheetState) => Padding(
          padding: EdgeInsets.fromLTRB(
            20,
            20,
            20,
            MediaQuery.of(ctx).viewInsets.bottom + 20,
          ),
          child: SingleChildScrollView(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              mainAxisSize: MainAxisSize.min,
              children: [
                Text(
                  'Registrar kilometraje · ${row['plate']}',
                  style: Theme.of(ctx).textTheme.titleMedium,
                ),
                if (currentKm != null) ...[
                  const SizedBox(height: 4),
                  Text(
                    'Última lectura registrada: $currentKm km',
                    style: Theme.of(ctx).textTheme.bodySmall,
                  ),
                ],
                if (formError != null) ...[
                  const SizedBox(height: 10),
                  Text(
                    formError!,
                    style: TextStyle(color: Theme.of(ctx).colorScheme.error),
                  ),
                ],
                const SizedBox(height: 14),
                TextField(
                  controller: kmCtrl,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Kilometraje actual (km)',
                    prefixIcon: Icon(Icons.speed_outlined),
                  ),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: source,
                  decoration: const InputDecoration(labelText: 'Origen'),
                  items: const [
                    DropdownMenuItem(value: 'MANUAL', child: Text('Manual')),
                    DropdownMenuItem(
                      value: 'INSPECTION',
                      child: Text('Inspección diaria'),
                    ),
                    DropdownMenuItem(
                      value: 'TRIP_START',
                      child: Text('Inicio de viaje'),
                    ),
                    DropdownMenuItem(
                      value: 'TRIP_END',
                      child: Text('Fin de viaje'),
                    ),
                  ],
                  onChanged: (v) =>
                      setSheetState(() => source = v ?? 'MANUAL'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: notesCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(
                    labelText: 'Observaciones (opcional)',
                  ),
                ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: saving
                      ? null
                      : () async {
                          final km = int.tryParse(kmCtrl.text.trim());
                          if (km == null || km < 0) {
                            setSheetState(
                              () => formError = 'Ingresa un kilometraje válido.',
                            );
                            return;
                          }
                          setSheetState(() {
                            saving = true;
                            formError = null;
                          });
                          try {
                            await widget.cubit.recordVehicleOdometer(
                              row['id'] as String,
                              {
                                'id': _newUuidV4(),
                                'km': km,
                                'occurredAt': DateTime.now()
                                    .toUtc()
                                    .toIso8601String(),
                                'source': source,
                                'isReplacement': false,
                                if (notesCtrl.text.trim().isNotEmpty)
                                  'notes': notesCtrl.text.trim(),
                              },
                            );
                            if (ctx.mounted) Navigator.of(ctx).pop(true);
                          } catch (e) {
                            setSheetState(() {
                              saving = false;
                              formError = e is AuthProblem
                                  ? e.message
                                  : 'No se pudo registrar el kilometraje.';
                            });
                          }
                        },
                  child: Text(saving ? 'Guardando…' : 'Guardar lectura'),
                ),
              ],
            ),
          ),
        ),
      ),
    );

    kmCtrl.dispose();
    notesCtrl.dispose();

    if (saved == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Kilometraje registrado correctamente.')),
      );
      await _load(syncOnline: true);
    }
  }

  Widget _vehicleCard(Json row) => Card(
    margin: const EdgeInsets.only(bottom: 10),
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
        if (_canManage && widget.cubit.state.phase == AuthPhase.online) ...[
          const SizedBox(height: 12),
          FilledButton.tonalIcon(
            onPressed: _busy ? null : () => _openOdometerDialog(row),
            icon: const Icon(Icons.speed_outlined, size: 18),
            label: const Text('Registrar kilometraje'),
          ),
        ],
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
