import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../core/sync/sync_store.dart';
import '../auth/auth_cubit.dart';
import '../auth/auth_data.dart';

class SyncScreen extends StatefulWidget {
  const SyncScreen({required this.cubit, super.key});

  final AuthCubit cubit;

  @override
  State<SyncScreen> createState() => _SyncScreenState();
}

class _SyncScreenState extends State<SyncScreen> {
  DateTime? _lastPull;
  List<PendingSyncOperation> _operations = [];
  String? _error;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load({bool synchronize = false}) async {
    if (_loading) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      if (synchronize &&
          (widget.cubit.state.phase == AuthPhase.online ||
              await widget.cubit.reconnectIfOffline())) {
        await widget.cubit.syncNow();
      }
      final results = await Future.wait<Object?>([
        widget.cubit.lastSyncAt(),
        widget.cubit.outbox(),
      ]);
      if (!mounted) return;
      setState(() {
        _lastPull = results[0] as DateTime?;
        _operations = results[1] as List<PendingSyncOperation>;
      });
    } on AuthProblem catch (error) {
      if (mounted) setState(() => _error = error.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'No se pudo consultar el estado local.');
      }
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  String _status(OutboxStatus status) => switch (status) {
    OutboxStatus.pending => 'Pendiente de enviar',
    OutboxStatus.sending => 'Enviando; se reintentará al abrir la aplicación',
    OutboxStatus.rejected => 'Requiere revisión',
    OutboxStatus.synced => 'Sincronizada',
  };

  String _date(DateTime value) {
    final local = value.toLocal();
    final day = local.day.toString().padLeft(2, '0');
    final month = local.month.toString().padLeft(2, '0');
    final hour = local.hour.toString().padLeft(2, '0');
    final minute = local.minute.toString().padLeft(2, '0');
    return '$day/$month/${local.year} $hour:$minute';
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Sincronización'),
      actions: [
        IconButton(
          tooltip: 'Actualizar estado',
          onPressed: _loading ? null : () => _load(synchronize: true),
          icon: const Icon(Icons.sync),
        ),
      ],
    ),
    body: SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          BlocBuilder<AuthCubit, AuthState>(
            bloc: widget.cubit,
            builder: (context, state) => Card(
              child: ListTile(
                leading: Icon(
                  state.phase == AuthPhase.offline
                      ? Icons.cloud_off
                      : Icons.cloud_done,
                ),
                title: Text(
                  state.phase == AuthPhase.offline
                      ? 'Sin conexión'
                      : 'Cuenta protegida',
                ),
                subtitle: Text(
                  _lastPull == null
                      ? 'Todavía no hay una copia local sincronizada.'
                      : 'Última actualización: ${_date(_lastPull!)}',
                ),
              ),
            ),
          ),
          if (_error != null) ...[
            Semantics(liveRegion: true, child: Text(_error!)),
            TextButton(
              onPressed: _loading ? null : () => _load(synchronize: true),
              child: const Text('Reintentar'),
            ),
          ],
          if (_loading) const Center(child: CircularProgressIndicator()),
          const SizedBox(height: 16),
          Text(
            'Operaciones guardadas',
            style: Theme.of(context).textTheme.titleMedium,
          ),
          if (_operations.isEmpty && !_loading)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: 20),
              child: Text('No hay operaciones pendientes.'),
            ),
          for (final operation in _operations)
            Card(
              child: ListTile(
                leading: Icon(switch (operation.status) {
                  OutboxStatus.synced => Icons.check_circle_outline,
                  OutboxStatus.rejected => Icons.error_outline,
                  OutboxStatus.sending => Icons.sync,
                  OutboxStatus.pending => Icons.schedule,
                }),
                title: Text(operation.action),
                subtitle: Text(
                  [
                    _status(operation.status),
                    if (operation.attempts > 0)
                      'Intentos: ${operation.attempts}',
                    if (operation.lastErrorCode != null)
                      'Código: ${operation.lastErrorCode}',
                  ].join('\n'),
                ),
                isThreeLine:
                    operation.attempts > 0 || operation.lastErrorCode != null,
              ),
            ),
          const SizedBox(height: 12),
          const Text(
            'La cola queda aislada por usuario y empresa y se conserva al cerrar sesión.',
          ),
        ],
      ),
    ),
  );
}
