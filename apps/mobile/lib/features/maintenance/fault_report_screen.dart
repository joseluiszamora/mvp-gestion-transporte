import 'package:flutter/material.dart';

import '../auth/auth_cubit.dart';
import '../auth/auth_data.dart';

const _severityLabels = <String, String>{
  'LOW': 'Bajo',
  'MEDIUM': 'Medio',
  'HIGH': 'Alto',
  'CRITICAL': 'Crítico',
};

const _availabilityLabels = <String, String>{
  'OPERATIONAL': 'Operativo',
  'LIMITED': 'Con restricción',
  'OUT_OF_SERVICE': 'Fuera de servicio',
};

const _statusLabels = <String, String>{
  'REPORTED': 'Reportado',
  'EVALUATING': 'En evaluación',
  'APPROVED': 'Aprobado',
  'REJECTED': 'Rechazado',
  'LINKED_TO_ORDER': 'En orden de trabajo',
  'RESOLVED': 'Resuelto',
  'CLOSED': 'Cerrado',
};

class FaultReportScreen extends StatefulWidget {
  const FaultReportScreen({super.key, required this.auth});

  final AuthCubit auth;

  @override
  State<FaultReportScreen> createState() => _FaultReportScreenState();
}

class _FaultReportScreenState extends State<FaultReportScreen> {
  final _formKey = GlobalKey<FormState>();
  final _descCtrl = TextEditingController();
  final _kmCtrl = TextEditingController();
  final _tripCtrl = TextEditingController();
  final _gpsCtrl = TextEditingController();
  final _obsCtrl = TextEditingController();

  List<Json> _reports = const [];
  List<Json> _vehicles = const [];
  String? _vehicleId;
  String _severity = 'MEDIUM';
  String _availability = 'OPERATIONAL';
  bool _loading = true;
  bool _saving = false;
  bool _showForm = false;
  String? _error;
  String? _message;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _descCtrl.dispose();
    _kmCtrl.dispose();
    _tripCtrl.dispose();
    _gpsCtrl.dispose();
    _obsCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final v = await widget.auth.cachedVehicles();
      _vehicles = v;
      _vehicleId ??= v.isNotEmpty ? v.first['id'] as String? : null;
      if (widget.auth.state.phase == AuthPhase.online) {
        _reports = await widget.auth.listFaultReports();
      }
    } on AuthProblem catch (e) {
      _error = e.message;
    } catch (_) {
      _error = 'No se pudieron cargar los reportes de fallas.';
    } finally {
      if (mounted) {
        setState(() => _loading = false);
      }
    }
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    if (_vehicleId == null) {
      setState(() => _error = 'Selecciona un vehículo asignado.');
      return;
    }
    setState(() {
      _saving = true;
      _error = null;
      _message = null;
    });
    try {
      final kmText = _kmCtrl.text.trim();
      await widget.auth.createFaultReport({
        'vehicleId': _vehicleId,
        if (kmText.isNotEmpty) 'odometerKm': int.parse(kmText),
        if (_gpsCtrl.text.trim().isNotEmpty) 'gpsLabel': _gpsCtrl.text.trim(),
        'description': _descCtrl.text.trim(),
        'severity': _severity,
        'availability': _availability,
        if (_tripCtrl.text.trim().isNotEmpty) 'tripReference': _tripCtrl.text.trim(),
        if (_obsCtrl.text.trim().isNotEmpty) 'observations': _obsCtrl.text.trim(),
      });
      _descCtrl.clear();
      _kmCtrl.clear();
      _tripCtrl.clear();
      _gpsCtrl.clear();
      _obsCtrl.clear();
      setState(() {
        _showForm = false;
        _message = 'Reporte de falla enviado al administrador.';
      });
      await _load();
    } on AuthProblem catch (e) {
      setState(() => _error = e.message);
    } catch (_) {
      setState(() => _error = 'No se pudo enviar el reporte.');
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Color _severityColor(String severity) => switch (severity) {
        'CRITICAL' => Colors.red,
        'HIGH' => Colors.orange,
        'MEDIUM' => Colors.amber.shade700,
        _ => Colors.green,
      };

  @override
  Widget build(BuildContext context) {
    final offline = widget.auth.state.phase == AuthPhase.offline;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Fallas y averías'),
        actions: [
          IconButton(
            onPressed: _loading ? null : _load,
            icon: const Icon(Icons.refresh),
            tooltip: 'Actualizar',
          ),
        ],
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => setState(() {
          _showForm = !_showForm;
          _error = null;
        }),
        icon: Icon(_showForm ? Icons.close : Icons.report_problem_outlined),
        label: Text(_showForm ? 'Cerrar' : 'Reportar falla'),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
          children: [
            if (offline)
              const Card(
                child: Padding(
                  padding: EdgeInsets.all(12),
                  child: Text('Sin conexión. Conéctate para enviar nuevos reportes de fallas.'),
                ),
              ),
            if (_error != null)
              Card(
                color: Theme.of(context).colorScheme.errorContainer,
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Text(_error!),
                ),
              ),
            if (_message != null)
              Card(
                color: Theme.of(context).colorScheme.primaryContainer,
                child: Padding(
                  padding: const EdgeInsets.all(12),
                  child: Text(_message!),
                ),
              ),
            if (_showForm)
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: Form(
                    key: _formKey,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Text('Nuevo reporte de falla', style: Theme.of(context).textTheme.titleMedium),
                        const SizedBox(height: 12),
                        DropdownButtonFormField<String>(
                          initialValue: _vehicleId,
                          decoration: const InputDecoration(labelText: 'Vehículo *'),
                          items: _vehicles
                              .map((v) => DropdownMenuItem(
                                    value: v['id'] as String?,
                                    child: Text('${v['code'] ?? ''} · ${v['plate'] ?? v['id'] ?? ''}'),
                                  ))
                              .toList(),
                          onChanged: (val) => setState(() => _vehicleId = val),
                          validator: (v) => v == null ? 'Selecciona un vehículo' : null,
                        ),
                        const SizedBox(height: 10),
                        DropdownButtonFormField<String>(
                          initialValue: _severity,
                          decoration: const InputDecoration(labelText: 'Nivel de gravedad *'),
                          items: _severityLabels.entries
                              .map((e) => DropdownMenuItem(value: e.key, child: Text(e.value)))
                              .toList(),
                          onChanged: (val) => setState(() => _severity = val ?? 'MEDIUM'),
                        ),
                        const SizedBox(height: 10),
                        DropdownButtonFormField<String>(
                          initialValue: _availability,
                          decoration: const InputDecoration(labelText: 'Disponibilidad operativa *'),
                          items: _availabilityLabels.entries
                              .map((e) => DropdownMenuItem(value: e.key, child: Text(e.value)))
                              .toList(),
                          onChanged: (val) => setState(() => _availability = val ?? 'OPERATIONAL'),
                        ),
                        const SizedBox(height: 10),
                        TextFormField(
                          controller: _kmCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: 'Kilometraje actual (opcional)'),
                        ),
                        const SizedBox(height: 10),
                        TextFormField(
                          controller: _gpsCtrl,
                          decoration: const InputDecoration(labelText: 'Ubicación / referencia (opcional)'),
                        ),
                        const SizedBox(height: 10),
                        TextFormField(
                          controller: _tripCtrl,
                          decoration: const InputDecoration(labelText: 'Viaje o ruta relacionada (opcional)'),
                        ),
                        const SizedBox(height: 10),
                        TextFormField(
                          controller: _descCtrl,
                          maxLines: 3,
                          decoration: const InputDecoration(labelText: 'Descripción de la falla *'),
                          validator: (v) => (v == null || v.trim().length < 3) ? 'Describe el problema (mín. 3 caracteres)' : null,
                        ),
                        const SizedBox(height: 10),
                        TextFormField(
                          controller: _obsCtrl,
                          decoration: const InputDecoration(labelText: 'Observaciones (opcional)'),
                        ),
                        const SizedBox(height: 16),
                        FilledButton(
                          onPressed: _saving || offline ? null : _submit,
                          child: Text(_saving ? 'Enviando…' : 'Enviar reporte'),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
            const SizedBox(height: 12),
            if (_loading)
              const Center(child: Padding(padding: EdgeInsets.all(24), child: CircularProgressIndicator()))
            else if (_reports.isEmpty)
              const Padding(
                padding: EdgeInsets.all(24),
                child: Center(child: Text('No hay reportes de fallas registrados.')),
              )
            else
              ..._reports.map((r) {
                final vehicle = r['vehicle'] as Json? ?? const {};
                final severity = r['severity'] as String? ?? 'MEDIUM';
                final status = r['status'] as String? ?? 'REPORTED';
                return Card(
                  child: ListTile(
                    leading: CircleAvatar(
                      backgroundColor: _severityColor(severity).withValues(alpha: 0.15),
                      child: Icon(Icons.warning_amber_rounded, color: _severityColor(severity)),
                    ),
                    title: Text('${vehicle['plate'] ?? ''} · ${r['description'] ?? ''}'),
                    subtitle: Text(
                      '${_severityLabels[severity] ?? severity} · ${_statusLabels[status] ?? status}',
                    ),
                  ),
                );
              }),
          ],
        ),
      ),
    );
  }
}
