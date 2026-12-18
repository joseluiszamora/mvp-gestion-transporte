import 'package:flutter/material.dart';

import '../auth/auth_cubit.dart';
import '../auth/auth_data.dart';
import 'fault_report_screen.dart';

class MaintenanceScreen extends StatefulWidget {
  const MaintenanceScreen({super.key, required this.auth});

  final AuthCubit auth;

  @override
  State<MaintenanceScreen> createState() => _MaintenanceScreenState();
}

class _MaintenanceScreenState extends State<MaintenanceScreen> {
  List<Json> _orders = const [];
  List<Json> _plans = const [];
  List<Json> _faults = const [];
  bool _loading = true;
  bool _busy = false;
  String? _error;

  bool get _canManage =>
      widget.auth.state.profile?.permissions.contains('maintenance.manage') ??
      false;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        widget.auth.listMaintenanceOrders(),
        widget.auth.listMaintenancePlans(),
        widget.auth.listFaultReports(),
      ]);
      setState(() {
        _orders = results[0];
        _plans = results[1];
        _faults = results[2];
      });
    } catch (e) {
      setState(() {
        _error = e is AuthProblem
            ? e.message
            : 'No se pudo cargar el módulo de mantenimientos.';
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _advanceOrder(String id, String nextStatus) async {
    setState(() => _busy = true);
    try {
      await widget.auth.transitionMaintenanceOrder(id, {
        'status': nextStatus,
      });
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Orden actualizada a ${_orderStatus(nextStatus)}.')),
      );
      await _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            e is AuthProblem ? e.message : 'No se pudo cambiar el estado.',
          ),
        ),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  static String _orderStatus(String? status) => switch (status) {
    'DRAFT' => 'Borrador',
    'PENDING_APPROVAL' => 'Pendiente aprob.',
    'APPROVED' => 'Aprobada',
    'REJECTED' => 'Rechazada',
    'SCHEDULED' => 'Programada',
    'IN_PROGRESS' => 'En ejecución',
    'WAITING_PARTS' => 'Esperando repuestos',
    'COMPLETED' => 'Finalizada',
    'VERIFICATION' => 'Verificación',
    'CLOSED' => 'Cerrada',
    'CANCELLED' => 'Cancelada',
    _ => status ?? '—',
  };

  static String? _nextOrderStatus(String? status) => switch (status) {
    'DRAFT' => 'PENDING_APPROVAL',
    'PENDING_APPROVAL' => 'APPROVED',
    'APPROVED' => 'SCHEDULED',
    'SCHEDULED' => 'IN_PROGRESS',
    'WAITING_PARTS' => 'IN_PROGRESS',
    _ => null,
  };

  static String _planStatus(String? status) => switch (status) {
    'OK' || 'ACTIVE' => 'Vigente',
    'DUE_SOON' || 'UPCOMING' => 'Próximo',
    'OVERDUE' => 'Vencido',
    'SCHEDULED' => 'Programado',
    'IN_PROGRESS' => 'En ejecución',
    'SUSPENDED' => 'Suspendido',
    _ => status ?? '—',
  };

  static String _severityLabel(String? severity) => switch (severity) {
    'LOW' => 'Baja',
    'MEDIUM' => 'Media',
    'HIGH' => 'Alta',
    'CRITICAL' => 'Crítica',
    _ => severity ?? '—',
  };

  @override
  Widget build(BuildContext context) {
    return DefaultTabController(
      length: 3,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Mantenimientos'),
          actions: [
            IconButton(
              onPressed: _loading ? null : _load,
              icon: const Icon(Icons.refresh),
              tooltip: 'Actualizar',
            ),
          ],
          bottom: TabBar(
            tabs: [
              Tab(text: 'Órdenes (${_orders.length})'),
              Tab(text: 'Planes (${_plans.length})'),
              Tab(text: 'Fallas (${_faults.length})'),
            ],
          ),
        ),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? Center(
                    child: Padding(
                      padding: const EdgeInsets.all(24),
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          Text(_error!, textAlign: TextAlign.center),
                          const SizedBox(height: 12),
                          FilledButton(
                            onPressed: _load,
                            child: const Text('Reintentar'),
                          ),
                        ],
                      ),
                    ),
                  )
                : TabBarView(
                    children: [
                      _buildOrdersTab(),
                      _buildPlansTab(),
                      _buildFaultsTab(),
                    ],
                  ),
        floatingActionButton: FloatingActionButton.extended(
          onPressed: () async {
            await Navigator.of(context).push<void>(
              MaterialPageRoute(
                builder: (_) => FaultReportScreen(auth: widget.auth),
              ),
            );
            await _load();
          },
          icon: const Icon(Icons.report_problem_outlined),
          label: const Text('Reportar falla'),
        ),
      ),
    );
  }

  Widget _buildOrdersTab() {
    if (_orders.isEmpty) {
      return const Center(child: Text('No hay órdenes de trabajo registradas.'));
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
        itemCount: _orders.length,
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (context, index) {
          final item = _orders[index];
          final cs = Theme.of(context).colorScheme;
          final vehicle = item['vehicle'] as Json?;
          final workshop = item['workshop'] as Json?;
          final status = item['status'] as String?;
          final nextStatus = _nextOrderStatus(status);
          return Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(Icons.build_outlined, size: 18, color: cs.primary),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          item['orderNumber'] as String? ?? 'Orden de trabajo',
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 14,
                          ),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: status == 'IN_PROGRESS'
                              ? cs.primaryContainer
                              : cs.secondary,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          _orderStatus(status),
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: status == 'IN_PROGRESS'
                                ? cs.onPrimaryContainer
                                : cs.onSecondary,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${vehicle?['code'] ?? ''} · ${vehicle?['plate'] ?? 'Vehículo'}',
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  if (item['description'] != null &&
                      (item['description'] as String).isNotEmpty)
                    Text(
                      item['description'] as String,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  if (workshop != null)
                    Text(
                      'Taller: ${workshop['name']}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  if (item['totalCost'] != null || item['estimatedCost'] != null)
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(
                        'Costo: Bs ${item['totalCost'] ?? item['estimatedCost']}',
                        style: TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w600,
                          color: cs.primary,
                        ),
                      ),
                    ),
                  if (_canManage && nextStatus != null) ...[
                    const SizedBox(height: 10),
                    FilledButton.tonalIcon(
                      onPressed: _busy
                          ? null
                          : () => _advanceOrder(
                              item['id'] as String,
                              nextStatus,
                            ),
                      icon: const Icon(Icons.arrow_forward, size: 16),
                      label: Text('Pasar a ${_orderStatus(nextStatus)}'),
                    ),
                  ],
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildPlansTab() {
    if (_plans.isEmpty) {
      return const Center(
        child: Text('No hay planes preventivos configurados.'),
      );
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
        itemCount: _plans.length,
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (context, index) {
          final plan = _plans[index];
          final cs = Theme.of(context).colorScheme;
          final vehicle = plan['vehicle'] as Json?;
          final computedStatus =
              (plan['computedStatus'] ?? plan['status']) as String?;
          final isOverdue = computedStatus == 'OVERDUE';
          return Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(
                        Icons.event_repeat_outlined,
                        size: 18,
                        color: isOverdue ? cs.error : cs.primary,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          plan['serviceName'] as String? ?? 'Plan preventivo',
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 14,
                          ),
                        ),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 8,
                          vertical: 3,
                        ),
                        decoration: BoxDecoration(
                          color: isOverdue
                              ? cs.error.withValues(alpha: 0.14)
                              : cs.secondary,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          _planStatus(computedStatus),
                          style: TextStyle(
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                            color: isOverdue ? cs.error : cs.onSecondary,
                          ),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${vehicle?['code'] ?? ''} · ${vehicle?['plate'] ?? ''}',
                    style: const TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w500,
                    ),
                  ),
                  if (plan['nextDueKm'] != null)
                    Text(
                      'Próximo mantenimiento: ${plan['nextDueKm']} km'
                      '${plan['remainingKm'] != null ? ' (restante: ${plan['remainingKm']} km)' : ''}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  if (plan['nextDueDate'] != null)
                    Text(
                      'Próxima fecha: ${plan['nextDueDate']}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Widget _buildFaultsTab() {
    if (_faults.isEmpty) {
      return const Center(child: Text('No hay reportes de fallas registrados.'));
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
        itemCount: _faults.length,
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (context, index) {
          final f = _faults[index];
          final cs = Theme.of(context).colorScheme;
          final vehicle = f['vehicle'] as Json?;
          final severity = f['severity'] as String?;
          final critical = severity == 'CRITICAL' || severity == 'HIGH';
          return Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Icon(
                        Icons.report_problem_outlined,
                        size: 18,
                        color: critical ? cs.error : cs.primary,
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          '${vehicle?['code'] ?? ''} · ${vehicle?['plate'] ?? 'Vehículo'}',
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 14,
                          ),
                        ),
                      ),
                      Text(
                        _severityLabel(severity),
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          color: critical ? cs.error : cs.primary,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    f['description'] as String? ?? 'Sin descripción',
                    style: const TextStyle(fontSize: 13),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Estado: ${f['status'] ?? '—'}',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}
