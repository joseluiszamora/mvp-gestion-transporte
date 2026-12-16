import 'package:flutter/material.dart';

import '../auth/auth_cubit.dart';
import '../auth/auth_data.dart';

class TripScreen extends StatefulWidget {
  const TripScreen({super.key, required this.auth});

  final AuthCubit auth;

  @override
  State<TripScreen> createState() => _TripScreenState();
}

class _TripScreenState extends State<TripScreen> {
  List<Json> _trips = const [];
  List<Json> _clients = const [];
  List<Json> _vehicles = const [];
  List<Json> _users = const [];
  String? _filterType;
  bool _loading = true;
  bool _busy = false;
  String? _error;

  bool get _canManage =>
      widget.auth.state.profile?.permissions.contains('vehicles.manage') ??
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
        widget.auth.listTrips(),
        widget.auth.listClients(),
        widget.auth.tripLookups(),
      ]);
      final lookups = results[2] as Json;
      setState(() {
        _trips = results[0] as List<Json>;
        _clients = results[1] as List<Json>;
        _vehicles = (lookups['vehicles'] as List? ?? const [])
            .whereType<Json>()
            .toList();
        _users = (lookups['users'] as List? ?? const [])
            .whereType<Json>()
            .toList();
      });
    } catch (e) {
      setState(() {
        _error = e is AuthProblem ? e.message : 'No se pudieron cargar los viajes.';
      });
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  Future<void> _updateStatus(String id, String status, {int? endKm}) async {
    setState(() => _busy = true);
    try {
      await widget.auth.updateTrip(id, {
        'status': status,
        'endOdometerKm': ?endKm,
      });
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Estado actualizado a ${_statusLabel(status)}.')),
      );
      await _load();
    } catch (e) {
      if (!mounted) return;
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(e is AuthProblem ? e.message : 'Error al actualizar.'),
        ),
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _openCreateTrip() async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _CreateTripSheet(
        auth: widget.auth,
        clients: _clients.where((c) => c['active'] != false).toList(),
        vehicles: _vehicles,
        users: _users,
      ),
    );
    if (created == true) await _load();
  }

  Future<void> _openCreateClient() async {
    final created = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _CreateClientSheet(auth: widget.auth),
    );
    if (created == true) await _load();
  }

  static String _serviceLabel(String? type) => switch (type) {
    'CONTRACT' => 'Viaje por contrato',
    'DISTRIBUTION' => 'Distribución',
    'CRATE_PICKUP' => 'Recojo de canastillas',
    _ => 'Servicio',
  };

  static IconData _serviceIcon(String? type) => switch (type) {
    'CONTRACT' => Icons.local_shipping_outlined,
    'DISTRIBUTION' => Icons.inventory_2_outlined,
    'CRATE_PICKUP' => Icons.alt_route_outlined,
    _ => Icons.route_outlined,
  };

  static String _statusLabel(String? status) => switch (status) {
    'SCHEDULED' => 'Programado',
    'IN_PROGRESS' => 'En ruta',
    'COMPLETED' => 'Finalizado',
    'CANCELLED' => 'Cancelado',
    _ => status ?? '',
  };

  @override
  Widget build(BuildContext context) {
    final visibleTrips = _filterType == null
        ? _trips
        : _trips.where((t) => t['serviceType'] == _filterType).toList();

    return DefaultTabController(
      length: 2,
      child: Scaffold(
        appBar: AppBar(
          title: const Text('Salidas y viajes'),
          actions: [
            IconButton(
              onPressed: _loading ? null : _load,
              icon: const Icon(Icons.refresh),
              tooltip: 'Actualizar',
            ),
          ],
          bottom: TabBar(
            tabs: [
              Tab(text: 'Viajes (${_trips.length})'),
              Tab(text: 'Clientes (${_clients.length})'),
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
                      _buildTripsTab(visibleTrips),
                      _buildClientsTab(),
                    ],
                  ),
        floatingActionButton: _canManage
            ? Builder(
                builder: (ctx) => FloatingActionButton.extended(
                  onPressed: () {
                    final tabIndex = DefaultTabController.of(ctx).index;
                    if (tabIndex == 1) {
                      _openCreateClient();
                    } else {
                      _openCreateTrip();
                    }
                  },
                  icon: const Icon(Icons.add),
                  label: const Text('Nuevo'),
                ),
              )
            : null,
      ),
    );
  }

  Widget _buildTripsTab(List<Json> items) {
    return Column(
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 4),
          child: Row(
            children: [
              for (final opt in const [
                (null, 'Todos'),
                ('CONTRACT', 'Contrato'),
                ('DISTRIBUTION', 'Distribución'),
                ('CRATE_PICKUP', 'Canastillas'),
              ])
                Padding(
                  padding: const EdgeInsets.only(right: 8),
                  child: FilterChip(
                    label: Text(opt.$2),
                    selected: _filterType == opt.$1,
                    onSelected: (_) => setState(() => _filterType = opt.$1),
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: items.isEmpty
              ? const Center(
                  child: Text('No hay salidas ni viajes registrados.'),
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 8, 16, 88),
                    itemCount: items.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 10),
                    itemBuilder: (context, index) => _buildTripCard(items[index]),
                  ),
                ),
        ),
      ],
    );
  }

  Widget _buildTripCard(Json item) {
    final cs = Theme.of(context).colorScheme;
    final serviceType = item['serviceType'] as String?;
    final status = item['status'] as String?;
    final client = item['client'] as Json?;
    final vehicle = item['vehicle'] as Json?;
    final driver = item['driver'] as Json?;
    final helper = item['helper'] as Json?;
    final financials = item['financials'] as Json?;
    final routeText = serviceType == 'DISTRIBUTION'
        ? (item['routeName'] as String? ?? 'Ruta sin especificar')
        : '${item['origin'] ?? '—'} → ${item['destination'] ?? '—'}';

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Icon(_serviceIcon(serviceType), size: 18, color: cs.primary),
                const SizedBox(width: 8),
                Expanded(
                  child: Text(
                    '${item['code'] ?? ''} · ${_serviceLabel(serviceType)}',
                    style: const TextStyle(
                      fontWeight: FontWeight.w700,
                      fontSize: 14,
                    ),
                  ),
                ),
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                  decoration: BoxDecoration(
                    color: status == 'IN_PROGRESS'
                        ? cs.primaryContainer
                        : cs.secondary,
                    borderRadius: BorderRadius.circular(999),
                  ),
                  child: Text(
                    _statusLabel(status),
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
            const SizedBox(height: 8),
            Text(
              '${client?['name'] ?? 'Sin cliente'} · $routeText',
              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500),
            ),
            const SizedBox(height: 4),
            Text(
              '${item['departureDate'] ?? ''} · ${vehicle?['code'] ?? ''} (${vehicle?['plate'] ?? ''})',
              style: Theme.of(context).textTheme.bodySmall,
            ),
            Text(
              'Chofer: ${driver?['name'] ?? '—'}${helper != null ? ' · Ayudante: ${helper['name']}' : ''}',
              style: Theme.of(context).textTheme.bodySmall,
            ),
            if (item['agreedAmount'] != null ||
                (financials != null && (financials['movementsCount'] as num? ?? 0) > 0)) ...[
              const SizedBox(height: 6),
              Text(
                'Tarifa: ${item['agreedAmount'] != null ? 'Bs ${item['agreedAmount']}' : '—'}'
                '${financials != null && (financials['movementsCount'] as num? ?? 0) > 0 ? ' · Neto: Bs ${financials['netMargin']}' : ''}',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w600,
                  color: cs.primary,
                ),
              ),
            ],
            if (_canManage && (status == 'SCHEDULED' || status == 'IN_PROGRESS')) ...[
              const SizedBox(height: 10),
              Row(
                children: [
                  if (status == 'SCHEDULED')
                    FilledButton.tonalIcon(
                      onPressed: _busy
                          ? null
                          : () => _updateStatus(item['id'] as String, 'IN_PROGRESS'),
                      icon: const Icon(Icons.play_arrow, size: 16),
                      label: const Text('Iniciar ruta'),
                    ),
                  if (status == 'IN_PROGRESS')
                    FilledButton.icon(
                      onPressed: _busy
                          ? null
                          : () => _updateStatus(item['id'] as String, 'COMPLETED'),
                      icon: const Icon(Icons.check_circle_outline, size: 16),
                      label: const Text('Finalizar'),
                    ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }

  Widget _buildClientsTab() {
    if (_clients.isEmpty) {
      return const Center(child: Text('No hay clientes registrados.'));
    }
    return RefreshIndicator(
      onRefresh: _load,
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 88),
        itemCount: _clients.length,
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (context, index) {
          final c = _clients[index];
          return Card(
            child: Padding(
              padding: const EdgeInsets.all(14),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      const Icon(Icons.business_outlined, size: 18),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          c['name'] as String? ?? '',
                          style: const TextStyle(
                            fontWeight: FontWeight.w700,
                            fontSize: 14,
                          ),
                        ),
                      ),
                      if (c['nit'] != null && (c['nit'] as String).isNotEmpty)
                        Text(
                          'NIT ${c['nit']}',
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                    ],
                  ),
                  if (c['contactName'] != null &&
                      (c['contactName'] as String).isNotEmpty) ...[
                    const SizedBox(height: 6),
                    Text(
                      'Contacto: ${c['contactName']}',
                      style: const TextStyle(fontSize: 13),
                    ),
                  ],
                  if (c['phone'] != null && (c['phone'] as String).isNotEmpty) ...[
                    const SizedBox(height: 2),
                    Text(
                      'Teléfono: ${c['phone']}',
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ],
                  if (c['address'] != null &&
                      (c['address'] as String).isNotEmpty) ...[
                    const SizedBox(height: 2),
                    Text(
                      'Dirección: ${c['address']}',
                      style: Theme.of(context).textTheme.bodySmall,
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
}

class _CreateTripSheet extends StatefulWidget {
  const _CreateTripSheet({
    required this.auth,
    required this.clients,
    required this.vehicles,
    required this.users,
  });

  final AuthCubit auth;
  final List<Json> clients;
  final List<Json> vehicles;
  final List<Json> users;

  @override
  State<_CreateTripSheet> createState() => _CreateTripSheetState();
}

class _CreateTripSheetState extends State<_CreateTripSheet> {
  final _formKey = GlobalKey<FormState>();
  String _serviceType = 'CONTRACT';
  String _tripMode = 'ONE_WAY';
  String? _clientId;
  String? _vehicleId;
  String? _driverUserId;
  String? _helperUserId;
  final _origin = TextEditingController(text: 'La Paz');
  final _destination = TextEditingController();
  final _routeName = TextEditingController();
  final _points = TextEditingController();
  final _crates = TextEditingController();
  final _agreedAmount = TextEditingController();
  final _startKm = TextEditingController();
  final _notes = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    if (widget.vehicles.isNotEmpty) {
      _vehicleId = widget.vehicles.first['id'] as String?;
    }
    if (widget.users.isNotEmpty) {
      _driverUserId = widget.users.first['id'] as String?;
    }
    if (widget.clients.isNotEmpty) {
      _clientId = widget.clients.first['id'] as String?;
    }
  }

  @override
  void dispose() {
    _origin.dispose();
    _destination.dispose();
    _routeName.dispose();
    _points.dispose();
    _crates.dispose();
    _agreedAmount.dispose();
    _startKm.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (_vehicleId == null || _driverUserId == null) {
      setState(() => _error = 'Selecciona vehículo y conductor.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final today = DateTime.now().toIso8601String().substring(0, 10);
    try {
      await widget.auth.createTrip({
        'serviceType': _serviceType,
        'vehicleId': _vehicleId,
        'driverUserId': _driverUserId,
        'departureDate': today,
        if (_clientId != null) 'clientId': _clientId,
        if (_serviceType == 'CONTRACT') 'tripMode': _tripMode,
        if (_serviceType == 'DISTRIBUTION' && _helperUserId != null)
          'helperUserId': _helperUserId,
        if (_origin.text.trim().isNotEmpty) 'origin': _origin.text.trim(),
        if (_destination.text.trim().isNotEmpty)
          'destination': _destination.text.trim(),
        if (_routeName.text.trim().isNotEmpty)
          'routeName': _routeName.text.trim(),
        if (_points.text.trim().isNotEmpty)
          'deliveryPointsCount': int.tryParse(_points.text.trim()),
        if (_crates.text.trim().isNotEmpty)
          'crateCount': int.tryParse(_crates.text.trim()),
        if (_agreedAmount.text.trim().isNotEmpty)
          'agreedAmount': _agreedAmount.text.trim(),
        if (_startKm.text.trim().isNotEmpty)
          'startOdometerKm': int.tryParse(_startKm.text.trim()),
        if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
      });
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      setState(() {
        _error = e is AuthProblem ? e.message : 'No se pudo registrar el viaje.';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        20,
        20,
        20,
        MediaQuery.of(context).viewInsets.bottom + 20,
      ),
      child: SingleChildScrollView(
        child: Form(
          key: _formKey,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                'Registrar viaje / salida',
                style: Theme.of(context).textTheme.headlineSmall,
              ),
              const SizedBox(height: 14),
              SegmentedButton<String>(
                showSelectedIcon: false,
                segments: const [
                  ButtonSegment(value: 'CONTRACT', label: Text('Contrato')),
                  ButtonSegment(value: 'DISTRIBUTION', label: Text('Distribución')),
                  ButtonSegment(value: 'CRATE_PICKUP', label: Text('Canastillas')),
                ],
                selected: {_serviceType},
                onSelectionChanged: (s) {
                  setState(() {
                    _serviceType = s.first;
                    if (_serviceType == 'CRATE_PICKUP') {
                      _origin.text = '';
                      _destination.text = 'Planta Sofía';
                    } else if (_serviceType == 'CONTRACT') {
                      _origin.text = 'La Paz';
                    }
                  });
                },
              ),
              if (_error != null) ...[
                const SizedBox(height: 10),
                Text(
                  _error!,
                  style: TextStyle(color: Theme.of(context).colorScheme.error),
                ),
              ],
              const SizedBox(height: 14),
              DropdownButtonFormField<String>(
                initialValue: _clientId,
                decoration: const InputDecoration(labelText: 'Cliente'),
                items: [
                  for (final c in widget.clients)
                    DropdownMenuItem(
                      value: c['id'] as String,
                      child: Text(c['name'] as String? ?? ''),
                    ),
                ],
                onChanged: (v) => setState(() => _clientId = v),
              ),
              const SizedBox(height: 12),
              if (_serviceType == 'CONTRACT') ...[
                DropdownButtonFormField<String>(
                  initialValue: _tripMode,
                  decoration: const InputDecoration(labelText: 'Modalidad'),
                  items: const [
                    DropdownMenuItem(value: 'ONE_WAY', child: Text('Solo ida')),
                    DropdownMenuItem(
                      value: 'ROUND_TRIP',
                      child: Text('Ida y vuelta'),
                    ),
                  ],
                  onChanged: (v) => setState(() => _tripMode = v ?? 'ONE_WAY'),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _origin,
                  decoration: const InputDecoration(labelText: 'Origen'),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _destination,
                  decoration: const InputDecoration(
                    labelText: 'Destino (Oruro, Potosí, Sucre…)',
                  ),
                ),
              ],
              if (_serviceType == 'DISTRIBUTION') ...[
                TextFormField(
                  controller: _routeName,
                  decoration: const InputDecoration(labelText: 'Zona / Ruta'),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _points,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Cantidad de puntos',
                  ),
                ),
              ],
              if (_serviceType == 'CRATE_PICKUP') ...[
                TextFormField(
                  controller: _origin,
                  decoration: const InputDecoration(
                    labelText: 'Dirección de recojo',
                  ),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _destination,
                  decoration: const InputDecoration(labelText: 'Destino'),
                ),
                const SizedBox(height: 12),
                TextFormField(
                  controller: _crates,
                  keyboardType: TextInputType.number,
                  decoration: const InputDecoration(
                    labelText: 'Cantidad de canastillas',
                  ),
                ),
              ],
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: _vehicleId,
                decoration: const InputDecoration(labelText: 'Vehículo'),
                items: [
                  for (final v in widget.vehicles)
                    DropdownMenuItem(
                      value: v['id'] as String,
                      child: Text('${v['code']} · ${v['plate']}'),
                    ),
                ],
                onChanged: (v) => setState(() => _vehicleId = v),
              ),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: _driverUserId,
                decoration: const InputDecoration(labelText: 'Conductor'),
                items: [
                  for (final u in widget.users)
                    DropdownMenuItem(
                      value: u['id'] as String,
                      child: Text(u['name'] as String? ?? ''),
                    ),
                ],
                onChanged: (v) => setState(() => _driverUserId = v),
              ),
              if (_serviceType == 'DISTRIBUTION') ...[
                const SizedBox(height: 12),
                DropdownButtonFormField<String?>(
                  initialValue: _helperUserId,
                  decoration: const InputDecoration(labelText: 'Ayudante'),
                  items: [
                    const DropdownMenuItem<String?>(
                      value: null,
                      child: Text('Sin ayudante'),
                    ),
                    for (final u in widget.users)
                      DropdownMenuItem<String?>(
                        value: u['id'] as String,
                        child: Text(u['name'] as String? ?? ''),
                      ),
                  ],
                  onChanged: (v) => setState(() => _helperUserId = v),
                ),
              ],
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: TextFormField(
                      controller: _agreedAmount,
                      keyboardType: const TextInputType.numberWithOptions(
                        decimal: true,
                      ),
                      decoration: const InputDecoration(
                        labelText: 'Tarifa (Bs)',
                      ),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: TextFormField(
                      controller: _startKm,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(
                        labelText: 'Odómetro (km)',
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _notes,
                maxLines: 2,
                decoration: const InputDecoration(labelText: 'Observaciones'),
              ),
              const SizedBox(height: 18),
              FilledButton(
                onPressed: _busy ? null : _submit,
                child: Text(_busy ? 'Guardando…' : 'Registrar'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class _CreateClientSheet extends StatefulWidget {
  const _CreateClientSheet({required this.auth});

  final AuthCubit auth;

  @override
  State<_CreateClientSheet> createState() => _CreateClientSheetState();
}

class _CreateClientSheetState extends State<_CreateClientSheet> {
  final _name = TextEditingController();
  final _contactName = TextEditingController();
  final _phone = TextEditingController();
  final _nit = TextEditingController();
  final _address = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _contactName.dispose();
    _phone.dispose();
    _nit.dispose();
    _address.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_name.text.trim().length < 2) {
      setState(() => _error = 'Ingresa el nombre del cliente.');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.auth.createClient({
        'name': _name.text.trim(),
        if (_contactName.text.trim().isNotEmpty)
          'contactName': _contactName.text.trim(),
        if (_phone.text.trim().isNotEmpty) 'phone': _phone.text.trim(),
        if (_nit.text.trim().isNotEmpty) 'nit': _nit.text.trim(),
        if (_address.text.trim().isNotEmpty) 'address': _address.text.trim(),
      });
      if (mounted) Navigator.of(context).pop(true);
    } catch (e) {
      setState(() {
        _error = e is AuthProblem ? e.message : 'No se pudo registrar el cliente.';
      });
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(
        20,
        20,
        20,
        MediaQuery.of(context).viewInsets.bottom + 20,
      ),
      child: SingleChildScrollView(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              'Registrar cliente',
              style: Theme.of(context).textTheme.headlineSmall,
            ),
            if (_error != null) ...[
              const SizedBox(height: 10),
              Text(
                _error!,
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            ],
            const SizedBox(height: 14),
            TextField(
              controller: _name,
              decoration: const InputDecoration(
                labelText: 'Nombre / Razón social',
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _contactName,
              decoration: const InputDecoration(
                labelText: 'Persona de contacto',
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _phone,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(
                labelText: 'Número de contacto',
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _nit,
              decoration: const InputDecoration(labelText: 'NIT (opcional)'),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: _address,
              decoration: const InputDecoration(
                labelText: 'Dirección (opcional)',
              ),
            ),
            const SizedBox(height: 18),
            FilledButton(
              onPressed: _busy ? null : _submit,
              child: Text(_busy ? 'Guardando…' : 'Guardar cliente'),
            ),
          ],
        ),
      ),
    );
  }
}
