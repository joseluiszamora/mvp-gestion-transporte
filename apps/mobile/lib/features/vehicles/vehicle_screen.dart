import 'dart:async';

import 'package:flutter/material.dart';

import '../auth/auth_data.dart';

class VehicleScreen extends StatefulWidget {
  const VehicleScreen({required this.load, super.key});

  final Future<Json> Function(String? cursor) load;

  @override
  State<VehicleScreen> createState() => _VehicleScreenState();
}

class _VehicleScreenState extends State<VehicleScreen>
    with WidgetsBindingObserver {
  List<Json> _rows = [];
  String? _cursor;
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
    _load();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state != AppLifecycleState.resumed) return;
    if (_busy) {
      _refreshPending = true;
      setState(() {
        _rows = [];
        _cursor = null;
      });
      return;
    }
    unawaited(_load());
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<void> _load({bool more = false}) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
      if (!more) _rows = [];
    });
    try {
      final result = await widget.load(more ? _cursor : null);
      if (!mounted || _refreshPending) return;
      final page = List<Json>.from(result['data'] as List);
      setState(() {
        _rows = [..._rows, ...page];
        _cursor = result['nextCursor'] as String?;
      });
    } on AuthProblem catch (error) {
      if (mounted && !_refreshPending) {
        setState(() {
          _rows = [];
          _cursor = null;
          _error = error.message;
        });
      }
    } catch (_) {
      if (mounted && !_refreshPending) {
        setState(() {
          _rows = [];
          _cursor = null;
          _error = 'No se pudo consultar los vehículos.';
        });
      }
    } finally {
      if (mounted) {
        final refresh = _refreshPending;
        _refreshPending = false;
        setState(() => _busy = false);
        if (refresh) unawaited(_load());
      }
    }
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: const Text('Vehículos'),
      actions: [
        IconButton(
          tooltip: 'Actualizar vehículos',
          onPressed: _busy ? null : _load,
          icon: const Icon(Icons.refresh),
        ),
      ],
    ),
    body: SafeArea(
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (_error != null) ...[
            Semantics(liveRegion: true, child: Text(_error!)),
            TextButton(
              onPressed: _busy ? null : _load,
              child: const Text('Reintentar'),
            ),
          ],
          if (_busy) const Center(child: CircularProgressIndicator()),
          if (!_busy && _error == null && _rows.isEmpty)
            const Center(child: Text('No hay vehículos disponibles.')),
          for (final row in _rows)
            Card(
              child: ExpansionTile(
                title: Text(
                  '${row['plate']} · ${row['brand']} ${row['model']}',
                ),
                subtitle: Text(
                  _states[row['status']] ?? 'Estado no disponible',
                ),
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
            ),
          if (_cursor != null && !_busy && _error == null)
            TextButton(
              onPressed: () => _load(more: true),
              child: const Text('Ver más vehículos'),
            ),
        ],
      ),
    ),
  );
}
