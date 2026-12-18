import 'dart:convert';
import 'dart:typed_data';

import 'package:cryptography/cryptography.dart';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../core/ids.dart';
import '../../core/sync/sync_store.dart';
import '../auth/auth_cubit.dart';
import '../auth/auth_data.dart';
import 'movement_cubit.dart';

class MovementScreen extends StatefulWidget {
  const MovementScreen({required this.auth, super.key});

  final AuthCubit auth;

  @override
  State<MovementScreen> createState() => _MovementScreenState();
}

class _MovementScreenState extends State<MovementScreen> {
  late final MovementCubit _cubit = MovementCubit(widget.auth);

  @override
  void initState() {
    super.initState();
    _cubit.load(synchronize: widget.auth.state.phase == AuthPhase.online);
  }

  @override
  void dispose() {
    _cubit.close();
    super.dispose();
  }

  @override
  Widget build(
    BuildContext context,
  ) => BlocBuilder<MovementCubit, MovementState>(
    bloc: _cubit,
    builder: (context, state) {
      final operations = state.operations
          .where((operation) => operation.action == 'CREATE_MOVEMENT')
          .toList();
      final pendingCount = operations
          .where((operation) => operation.status != OutboxStatus.synced)
          .length;
      return Scaffold(
        appBar: AppBar(
          title: const Text('Finanzas'),
          actions: [
            IconButton(
              tooltip: 'Actualizar movimientos',
              onPressed: state.busy
                  ? null
                  : () => _cubit.load(synchronize: true),
              icon: const Icon(Icons.refresh),
            ),
          ],
        ),
        floatingActionButton: _cubit.canCreate
            ? FloatingActionButton.extended(
                onPressed: state.busy || !state.loaded
                    ? null
                    : () => _openForm(state),
                icon: const Icon(Icons.add),
                label: const Text('Registrar movimiento'),
              )
            : null,
        body: SafeArea(
          child: !state.loaded && state.busy
              ? const Center(child: CircularProgressIndicator())
              : RefreshIndicator(
                  onRefresh: () => _cubit.load(synchronize: true),
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 96),
                    children: [
                      if (widget.auth.state.phase == AuthPhase.offline)
                        _Banner(
                          icon: Icons.cloud_off_outlined,
                          text: 'Sin conexión. Los registros nuevos quedarán guardados en este dispositivo.',
                        ),
                      if (pendingCount > 0)
                        _Banner(
                          icon: Icons.sync_outlined,
                          text:
                              '$pendingCount movimiento(s) esperan sincronización o revisión.',
                        ),
                      if (state.message != null)
                        _Banner(
                          icon: Icons.check_circle_outline,
                          text: state.message!,
                        ),
                      if (state.error != null)
                        _Banner(
                          icon: Icons.error_outline,
                          text: state.error!,
                          action: TextButton(
                            onPressed: () => _cubit.load(synchronize: true),
                            child: const Text('Reintentar'),
                          ),
                        ),
                      if (state.busy && state.loaded)
                        const LinearProgressIndicator(),
                      if (state.movements.isEmpty)
                        Padding(
                          padding: const EdgeInsets.symmetric(vertical: 48),
                          child: Column(
                            children: [
                              const Icon(Icons.receipt_long_outlined, size: 44),
                              const SizedBox(height: 12),
                              Text(
                                widget.auth.state.phase == AuthPhase.offline
                                    ? 'No hay movimientos guardados en este dispositivo.'
                                    : 'Todavía no hay movimientos.',
                                textAlign: TextAlign.center,
                              ),
                              if (_cubit.canCreate &&
                                  (state.categories.isEmpty ||
                                      state.paymentMethods.isEmpty)) ...[
                                const SizedBox(height: 8),
                                const Text(
                                  'Conéctate para descargar categorías y formas de pago.',
                                  textAlign: TextAlign.center,
                                ),
                              ],
                            ],
                          ),
                        )
                      else ...[
                        Text(
                          'Historial',
                          style: Theme.of(context).textTheme.titleLarge,
                        ),
                        const SizedBox(height: 8),
                        for (final movement in state.movements)
                          _MovementCard(
                            movement: movement,
                            categories: state.categories,
                            paymentMethods: state.paymentMethods,
                            vehicles: state.vehicles,
                            suppliers: state.suppliers,
                            operations: operations,
                            canManage: _cubit.canCreate,
                            canEditSynced:
                                _cubit.canManage &&
                                widget.auth.state.phase == AuthPhase.online,
                            onEdit: (operation) =>
                                _openForm(state, editing: operation),
                            onViewDetail: () =>
                                _openDetailSheet(state, movement),
                            onEditSynced: () =>
                                _openEditSyncedSheet(state, movement),
                            onRetryAttachment: _cubit.retryAttachment,
                          ),
                      ],
                    ],
                  ),
                ),
        ),
      );
    },
  );

  Future<void> _openDetailSheet(MovementState state, Json movement) async {
    final type = movement['type'] as String? ?? 'EXPENSE';
    String? pickName(Object? nested, List<Json> list, Object? id) {
      if (nested is Json && nested['name'] is String) {
        return nested['name'] as String;
      }
      if (id is String) {
        for (final item in list) {
          if (item['id'] == id && item['name'] is String) {
            return item['name'] as String;
          }
        }
      }
      return null;
    }

    String? pickVehicle(Object? nested, List<Json> list, Object? id) {
      if (nested is Json) {
        return '${nested['code'] ?? ''} · ${nested['plate'] ?? ''}';
      }
      if (id is String) {
        for (final item in list) {
          if (item['id'] == id) {
            return '${item['code'] ?? ''} · ${item['plate'] ?? ''}';
          }
        }
      }
      return null;
    }

    final category = pickName(
      movement['category'],
      state.categories,
      movement['categoryId'],
    );
    final paymentMethod = pickName(
      movement['paymentMethod'],
      state.paymentMethods,
      movement['paymentMethodId'],
    );
    final vehicle = pickVehicle(
      movement['vehicle'],
      state.vehicles,
      movement['vehicleId'],
    );
    final supplier = pickName(
      movement['supplier'],
      state.suppliers,
      movement['supplierId'],
    );
    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.all(20),
        child: SingleChildScrollView(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                '${type == 'INCOME' ? 'Ingreso' : 'Egreso'} · Bs ${movement['amount'] ?? '0.00'}',
                style: Theme.of(ctx).textTheme.titleLarge,
              ),
              const SizedBox(height: 12),
              Text('Fecha: ${movement['operationDate'] ?? '—'}'),
              Text('Categoría: ${category ?? '—'}'),
              Text('Forma de pago: ${paymentMethod ?? '—'}'),
              Text('Vehículo: ${vehicle ?? 'General'}'),
              if (supplier != null) Text('Proveedor: $supplier'),
              if (movement['reference'] != null &&
                  (movement['reference'] as String).isNotEmpty)
                Text('Referencia: ${movement['reference']}'),
              if (movement['description'] != null &&
                  (movement['description'] as String).isNotEmpty)
                Text('Descripción: ${movement['description']}'),
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () => Navigator.of(ctx).pop(),
                child: const Text('Cerrar'),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openEditSyncedSheet(MovementState state, Json movement) async {
    final id = movement['id'] as String;
    final type = movement['type'] as String? ?? 'EXPENSE';
    final version = (movement['version'] as num?)?.toInt() ?? 1;
    final amountCtrl = TextEditingController(
      text: movement['amount']?.toString() ?? '',
    );
    final dateCtrl = TextEditingController(
      text: movement['operationDate']?.toString() ?? '',
    );
    final refCtrl = TextEditingController(
      text: movement['reference']?.toString() ?? '',
    );
    final descCtrl = TextEditingController(
      text: movement['description']?.toString() ?? '',
    );
    final availableCategories = state.categories
        .where((c) => c['active'] != false && c['type'] == type)
        .toList();
    String? categoryId =
        (movement['category'] is Json
            ? (movement['category'] as Json)['id'] as String?
            : null) ??
        movement['categoryId'] as String?;
    if (!availableCategories.any((c) => c['id'] == categoryId)) {
      categoryId = availableCategories.isNotEmpty
          ? availableCategories.first['id'] as String?
          : null;
    }
    final availableMethods = state.paymentMethods
        .where((m) => m['active'] != false)
        .toList();
    String? paymentMethodId =
        (movement['paymentMethod'] is Json
            ? (movement['paymentMethod'] as Json)['id'] as String?
            : null) ??
        movement['paymentMethodId'] as String?;
    if (!availableMethods.any((m) => m['id'] == paymentMethodId)) {
      paymentMethodId = availableMethods.isNotEmpty
          ? availableMethods.first['id'] as String?
          : null;
    }
    final availablePeriods = state.periods
        .where((p) => p['active'] != false)
        .toList();
    String? periodId =
        (movement['period'] is Json
            ? (movement['period'] as Json)['id'] as String?
            : null) ??
        movement['periodId'] as String?;
    if (!availablePeriods.any((p) => p['id'] == periodId)) {
      final currentCode = _laPazToday().substring(0, 7);
      final match = availablePeriods.where((p) => p['code'] == currentCode);
      periodId = match.isNotEmpty
          ? match.first['id'] as String?
          : (availablePeriods.isNotEmpty
                ? availablePeriods.first['id'] as String?
                : null);
    }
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
                  'Editar ${type == 'INCOME' ? 'ingreso' : 'egreso'}',
                  style: Theme.of(ctx).textTheme.titleMedium,
                ),
                if (formError != null) ...[
                  const SizedBox(height: 8),
                  Text(
                    formError!,
                    style: TextStyle(color: Theme.of(ctx).colorScheme.error),
                  ),
                ],
                const SizedBox(height: 12),
                TextField(
                  controller: amountCtrl,
                  keyboardType: const TextInputType.numberWithOptions(
                    decimal: true,
                  ),
                  decoration: const InputDecoration(labelText: 'Importe (Bs)'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: dateCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Fecha de operación (YYYY-MM-DD)',
                  ),
                ),
                const SizedBox(height: 12),
                if (availableCategories.isNotEmpty) ...[
                  DropdownButtonFormField<String>(
                    initialValue: categoryId,
                    decoration: const InputDecoration(labelText: 'Categoría'),
                    items: [
                      for (final c in availableCategories)
                        DropdownMenuItem(
                          value: c['id'] as String,
                          child: Text(c['name'] as String? ?? ''),
                        ),
                    ],
                    onChanged: (v) => setSheetState(() => categoryId = v),
                  ),
                  const SizedBox(height: 12),
                ],
                if (availableMethods.isNotEmpty) ...[
                  DropdownButtonFormField<String>(
                    initialValue: paymentMethodId,
                    decoration: const InputDecoration(
                      labelText: 'Método de pago',
                    ),
                    items: [
                      for (final m in availableMethods)
                        DropdownMenuItem(
                          value: m['id'] as String,
                          child: Text(m['name'] as String? ?? ''),
                        ),
                    ],
                    onChanged: (v) => setSheetState(() => paymentMethodId = v),
                  ),
                  const SizedBox(height: 12),
                ],
                if (availablePeriods.isNotEmpty) ...[
                  DropdownButtonFormField<String>(
                    initialValue: periodId,
                    decoration: const InputDecoration(labelText: 'Periodo'),
                    items: [
                      for (final p in availablePeriods)
                        DropdownMenuItem(
                          value: p['id'] as String,
                          child: Text(p['name'] as String? ?? ''),
                        ),
                    ],
                    onChanged: (v) => setSheetState(() => periodId = v),
                  ),
                  const SizedBox(height: 12),
                ],
                TextField(
                  controller: refCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Referencia (opcional)',
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: descCtrl,
                  maxLines: 2,
                  decoration: const InputDecoration(
                    labelText: 'Descripción (opcional)',
                  ),
                ),
                const SizedBox(height: 16),
                FilledButton(
                  onPressed: saving
                      ? null
                      : () async {
                          final amount = normalizeMovementAmount(
                            amountCtrl.text,
                          );
                          if (amount == null) {
                            setSheetState(
                              () => formError = 'Ingresa un importe válido.',
                            );
                            return;
                          }
                          setSheetState(() {
                            saving = true;
                            formError = null;
                          });
                          try {
                            await widget.auth.updateMovement(id, {
                              'version': version,
                              'amount': amount,
                              'operationDate': dateCtrl.text.trim(),
                              'categoryId': ?categoryId,
                              'paymentMethodId': ?paymentMethodId,
                              'periodId': ?periodId,
                              'reference': refCtrl.text.trim().isEmpty
                                  ? null
                                  : refCtrl.text.trim(),
                              'description': descCtrl.text.trim().isEmpty
                                  ? null
                                  : descCtrl.text.trim(),
                            });
                            if (ctx.mounted) Navigator.of(ctx).pop(true);
                          } catch (e) {
                            setSheetState(() {
                              saving = false;
                              formError = e is AuthProblem
                                  ? e.message
                                  : 'No se pudo actualizar el movimiento.';
                            });
                          }
                        },
                  child: Text(saving ? 'Guardando…' : 'Guardar cambios'),
                ),
              ],
            ),
          ),
        ),
      ),
    );

    amountCtrl.dispose();
    dateCtrl.dispose();
    refCtrl.dispose();
    descCtrl.dispose();

    if (saved == true && mounted) {
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Movimiento actualizado correctamente.')),
      );
      await _cubit.load(synchronize: true);
    }
  }

  Future<void> _openForm(
    MovementState state, {
    PendingSyncOperation? editing,
  }) async {
    await Navigator.of(context).push<void>(
      MaterialPageRoute(
        builder: (_) => MovementFormScreen(
          cubit: _cubit,
          categories: state.categories,
          paymentMethods: state.paymentMethods,
          periods: state.periods,
          suppliers: state.suppliers,
          vehicles: state.vehicles,
          requireVehicle: !_cubit.canManage,
          editing: editing,
        ),
      ),
    );
  }
}

class MovementFormScreen extends StatefulWidget {
  const MovementFormScreen({
    required this.cubit,
    required this.categories,
    required this.paymentMethods,
    required this.periods,
    required this.suppliers,
    required this.vehicles,
    required this.requireVehicle,
    this.editing,
    super.key,
  });

  final MovementCubit cubit;
  final List<Json> categories;
  final List<Json> paymentMethods;
  final List<Json> periods;
  final List<Json> suppliers;
  final List<Json> vehicles;
  final bool requireVehicle;
  final PendingSyncOperation? editing;

  @override
  State<MovementFormScreen> createState() => _MovementFormScreenState();
}

class _MovementFormScreenState extends State<MovementFormScreen> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _amount;
  late final TextEditingController _description;
  late final TextEditingController _reference;
  late final TextEditingController _fuelQuantity;
  late final TextEditingController _fuelUnitPrice;
  late final TextEditingController _fuelOdometerKm;
  late final TextEditingController _fuelStation;
  late String _type;
  late String? _incomeMode;
  late String? _categoryId;
  late String? _paymentMethodId;
  late String? _periodId;
  late String? _supplierId;
  late String? _vehicleId;
  late String? _fuelTypeId;
  late bool _fuelFullTank;
  late String _operationDate;
  MovementAttachmentInput? _attachment;
  bool _preserveAttachment = true;
  bool _busy = false;
  String? _error;
  String? _attachmentError;

  bool get _isEditing => widget.editing != null;
  List<Json> get _availableCategories => widget.categories
      .where(
        (row) =>
            row['type'] == _type &&
            row['active'] != false &&
            (row['kind'] == null ||
                row['kind'] == 'GENERAL' ||
                row['kind'] == 'FUEL' ||
                row['kind'] == 'PART'),
      )
      .toList();
  Json? get _selectedCategory {
    for (final row in _availableCategories) {
      if (row['id'] == _categoryId) return row;
    }
    return null;
  }
  bool get _isFuel => _type == 'EXPENSE' && _selectedCategory?['kind'] == 'FUEL';
  bool get _isParts => _type == 'EXPENSE' && _selectedCategory?['kind'] == 'PART';
  final List<_PartItemControllers> _partItems = [];
  List<Json> get _availableVehicles =>
      widget.vehicles.where((row) => row['status'] == 'ACTIVE').toList();
  Json? get _selectedVehicle {
    for (final row in _availableVehicles) {
      if (row['id'] == _vehicleId) return row;
    }
    return null;
  }
  List<Json> get _vehicleFuelTypes {
    final raw = _selectedVehicle?['fuelTypes'];
    if (raw is! List) return const [];
    return raw
        .whereType<Json>()
        .where((row) => row['active'] != false)
        .toList();
  }
  String get _selectedFuelUnitCode {
    for (final row in _vehicleFuelTypes) {
      if (row['id'] == _fuelTypeId) {
        final unit = row['unit'];
        if (unit is Json && unit['code'] is String) {
          return unit['code'] as String;
        }
      }
    }
    return 'unidad';
  }

  void _syncFuelAmount() {
    if (!_isFuel) return;
    final total = calculateFuelAmount(_fuelQuantity.text, _fuelUnitPrice.text);
    _amount.text = total ?? '';
  }

  void _syncPartsAmount() {
    if (!_isParts) return;
    final total = sumMoneyStrings(
      _partItems.map(
        (item) => calculatePartItemSubtotal(
          item.quantity.text,
          item.unitPrice.text,
        ),
      ),
    );
    _amount.text = total ?? '';
  }

  @override
  void initState() {
    super.initState();
    final payload = widget.editing?.payload ?? const <String, dynamic>{};
    final fuel = payload['fuel'] is Json
        ? payload['fuel'] as Json
        : const <String, dynamic>{};
    _type = payload['type'] as String? ?? 'EXPENSE';
    _incomeMode = payload['incomeMode'] as String? ?? 'SERVICE';
    _categoryId = payload['categoryId'] as String?;
    _paymentMethodId = payload['paymentMethodId'] as String?;
    final activePeriods = widget.periods.where((p) => p['active'] != false).toList();
    final savedPeriod = payload['periodId'] as String?;
    if (savedPeriod != null && activePeriods.any((p) => p['id'] == savedPeriod)) {
      _periodId = savedPeriod;
    } else {
      final currentCode = _laPazToday().substring(0, 7);
      final match = activePeriods.where((p) => p['code'] == currentCode);
      _periodId = match.isNotEmpty
          ? match.first['id'] as String?
          : (activePeriods.isNotEmpty ? activePeriods.first['id'] as String? : null);
    }
    _supplierId = payload['supplierId'] as String?;
    _vehicleId = payload['vehicleId'] as String?;
    _fuelTypeId = fuel['fuelTypeId'] as String?;
    _fuelFullTank = fuel['fullTank'] == true;
    _operationDate = payload['operationDate'] as String? ?? _laPazToday();
    _amount = TextEditingController(text: payload['amount'] as String? ?? '');
    _description = TextEditingController(
      text: payload['description'] as String? ?? '',
    );
    _reference = TextEditingController(
      text: payload['reference'] as String? ?? '',
    );
    _fuelQuantity = TextEditingController(
      text: fuel['quantity'] as String? ?? '',
    );
    _fuelUnitPrice = TextEditingController(
      text: fuel['unitPrice'] as String? ?? '',
    );
    _fuelOdometerKm = TextEditingController(
      text: fuel['odometerKm']?.toString() ?? '',
    );
    _fuelStation = TextEditingController(
      text: fuel['station'] as String? ?? '',
    );
    final rawItems = payload['items'];
    if (rawItems is List && rawItems.isNotEmpty) {
      for (final raw in rawItems.whereType<Json>()) {
        _partItems.add(_PartItemControllers.fromJson(raw));
      }
    }
    if (_partItems.isEmpty) {
      _partItems.add(_PartItemControllers());
    }
  }

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    _reference.dispose();
    _fuelQuantity.dispose();
    _fuelUnitPrice.dispose();
    _fuelOdometerKm.dispose();
    _fuelStation.dispose();
    for (final item in _partItems) {
      item.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => Scaffold(
    appBar: AppBar(
      title: Text(
        _isEditing ? 'Editar movimiento pendiente' : 'Nuevo movimiento',
      ),
    ),
    body: SafeArea(
      child: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.all(16),
          children: [
            if (_error != null)
              _Banner(icon: Icons.error_outline, text: _error!),
            DropdownButtonFormField<String>(
              initialValue: _type,
              decoration: const InputDecoration(labelText: 'Tipo'),
              items: const [
                DropdownMenuItem(value: 'INCOME', child: Text('Ingreso')),
                DropdownMenuItem(value: 'EXPENSE', child: Text('Egreso')),
              ],
              onChanged: _busy
                  ? null
                  : (value) {
                      if (value == null) return;
                      setState(() {
                        _type = value;
                        if (!_availableCategories.any(
                          (row) => row['id'] == _categoryId,
                        )) {
                          _categoryId = null;
                        }
                        if (_type == 'EXPENSE') _incomeMode = null;
                        if (_type == 'INCOME') _incomeMode ??= 'SERVICE';
                      });
                    },
            ),
            if (_type == 'INCOME') ...[
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: _incomeMode,
                decoration: const InputDecoration(labelText: 'Modalidad'),
                items: const [
                  DropdownMenuItem(
                    value: 'SERVICE',
                    child: Text('Por servicio'),
                  ),
                  DropdownMenuItem(
                    value: 'DAILY',
                    child: Text('Jornada diaria'),
                  ),
                ],
                onChanged: _busy
                    ? null
                    : (value) => setState(() => _incomeMode = value),
                validator: (value) =>
                    value == null ? 'Selecciona la modalidad.' : null,
              ),
            ],
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              key: ValueKey('category-$_type'),
              initialValue: _availableCategories.any((row) => row['id'] == _categoryId)
                  ? _categoryId
                  : null,
              decoration: const InputDecoration(labelText: 'Categoría'),
              items: _availableCategories
                  .map(
                    (row) => DropdownMenuItem<String>(
                      value: row['id'] as String,
                      child: Text(row['name'] as String),
                    ),
                  )
                  .toList(),
              onChanged: _busy
                  ? null
                  : (value) => setState(() {
                      _categoryId = value;
                      if (_isFuel) _syncFuelAmount();
                    }),
              validator: (value) =>
                  value == null ? 'Selecciona una categoría.' : null,
            ),
            const SizedBox(height: 12),
            DropdownButtonFormField<String>(
              initialValue: _paymentMethodId,
              decoration: const InputDecoration(labelText: 'Forma de pago'),
              items: widget.paymentMethods
                  .where((row) => row['active'] != false)
                  .map(
                    (row) => DropdownMenuItem<String>(
                      value: row['id'] as String,
                      child: Text(row['name'] as String),
                    ),
                  )
                  .toList(),
              onChanged: _busy
                  ? null
                  : (value) => setState(() => _paymentMethodId = value),
              validator: (value) =>
                  value == null ? 'Selecciona una forma de pago.' : null,
            ),
            const SizedBox(height: 12),
            if (widget.periods.where((row) => row['active'] != false).isNotEmpty) ...[
              DropdownButtonFormField<String>(
                initialValue: _periodId,
                decoration: const InputDecoration(labelText: 'Periodo'),
                items: widget.periods
                    .where((row) => row['active'] != false)
                    .map(
                      (row) => DropdownMenuItem<String>(
                        value: row['id'] as String,
                        child: Text(row['name'] as String),
                      ),
                    )
                    .toList(),
                onChanged: _busy
                    ? null
                    : (value) => setState(() => _periodId = value),
                validator: (value) =>
                    value == null ? 'Selecciona un periodo.' : null,
              ),
              const SizedBox(height: 12),
            ],
            DropdownButtonFormField<String>(
              key: ValueKey('vehicle-$_type-$_isFuel-${widget.requireVehicle}'),
              initialValue: _availableVehicles.any((row) => row['id'] == _vehicleId)
                  ? _vehicleId
                  : null,
              decoration: InputDecoration(
                labelText: _type == 'INCOME' || _isFuel || widget.requireVehicle
                    ? 'Vehículo'
                    : 'Vehículo (opcional)',
              ),
              items: [
                if (_type == 'EXPENSE' && !_isFuel && !widget.requireVehicle)
                  const DropdownMenuItem<String>(
                    value: null,
                    child: Text('Sin vehículo'),
                  ),
                ..._availableVehicles.map(
                  (row) => DropdownMenuItem<String>(
                    value: row['id'] as String,
                    child: Text('${row['plate']} · ${row['code']}'),
                  ),
                ),
              ],
              onChanged: _busy
                  ? null
                  : (value) => setState(() {
                      _vehicleId = value;
                      if (!_vehicleFuelTypes.any(
                        (row) => row['id'] == _fuelTypeId,
                      )) {
                        _fuelTypeId = _vehicleFuelTypes.isEmpty
                            ? null
                            : _vehicleFuelTypes.first['id'] as String?;
                      }
                    }),
              validator: (value) =>
                  (_type == 'INCOME' || _isFuel || widget.requireVehicle) &&
                      value == null
                  ? 'Selecciona el vehículo.'
                  : null,
            ),
            if (_isFuel) ...[
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                key: ValueKey('fuel-$_vehicleId'),
                initialValue: _vehicleFuelTypes.any(
                  (row) => row['id'] == _fuelTypeId,
                )
                    ? _fuelTypeId
                    : null,
                decoration: const InputDecoration(labelText: 'Combustible'),
                items: _vehicleFuelTypes
                    .map(
                      (row) => DropdownMenuItem<String>(
                        value: row['id'] as String,
                        child: Text(
                          '${row['name']} (${(row['unit'] as Json?)?['code'] ?? ''})',
                        ),
                      ),
                    )
                    .toList(),
                onChanged: _busy
                    ? null
                    : (value) => setState(() => _fuelTypeId = value),
                validator: (value) =>
                    value == null ? 'Selecciona un combustible del vehículo.' : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _fuelQuantity,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                decoration: InputDecoration(
                  labelText: 'Cantidad ($_selectedFuelUnitCode)',
                  helperText: 'Hasta cuatro decimales.',
                ),
                onChanged: (_) => setState(_syncFuelAmount),
                validator: (value) => normalizeDecimal4(value ?? '') == null
                    ? 'Ingresa una cantidad mayor que cero (hasta 4 decimales).'
                    : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _fuelUnitPrice,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                decoration: const InputDecoration(
                  labelText: 'Precio unitario',
                  prefixText: 'Bs ',
                  helperText: 'Hasta cuatro decimales.',
                ),
                onChanged: (_) => setState(_syncFuelAmount),
                validator: (value) => normalizeDecimal4(value ?? '') == null
                    ? 'Ingresa un precio unitario mayor que cero (hasta 4 decimales).'
                    : null,
              ),
              const SizedBox(height: 12),
              TextFormField(
                controller: _fuelOdometerKm,
                keyboardType: TextInputType.number,
                decoration: InputDecoration(
                  labelText: 'Kilometraje',
                  suffixText: 'km',
                  helperText: _selectedVehicle?['latestOdometer'] is Json
                      ? 'Última lectura: ${(_selectedVehicle!['latestOdometer'] as Json)['km']} km.'
                      : 'Entero mayor o igual a cero.',
                ),
                validator: (value) {
                  final parsed = int.tryParse((value ?? '').trim());
                  return parsed == null || parsed < 0
                      ? 'Ingresa un kilometraje entero válido.'
                      : null;
                },
              ),
              SwitchListTile(
                contentPadding: EdgeInsets.zero,
                title: const Text('Tanque lleno'),
                value: _fuelFullTank,
                onChanged: _busy
                    ? null
                    : (value) => setState(() => _fuelFullTank = value),
              ),
              TextFormField(
                controller: _fuelStation,
                maxLength: 120,
                decoration: const InputDecoration(
                  labelText: 'Estación (opcional)',
                ),
              ),
            ],
            if (_isParts) ...[
              const SizedBox(height: 12),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'Ítems de repuestos (${_partItems.length})',
                      style: Theme.of(context).textTheme.titleMedium,
                    ),
                  ),
                  TextButton.icon(
                    onPressed: _busy
                        ? null
                        : () => setState(() {
                            _partItems.add(_PartItemControllers());
                            _syncPartsAmount();
                          }),
                    icon: const Icon(Icons.add),
                    label: const Text('Agregar ítem'),
                  ),
                ],
              ),
              for (var index = 0; index < _partItems.length; index++) ...[
                Card(
                  margin: const EdgeInsets.symmetric(vertical: 6),
                  child: Padding(
                    padding: const EdgeInsets.all(12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            Expanded(
                              child: Text(
                                'Ítem #${index + 1} · Subtotal: Bs '
                                '${calculatePartItemSubtotal(_partItems[index].quantity.text, _partItems[index].unitPrice.text) ?? '—'}',
                                style: Theme.of(context).textTheme.titleSmall,
                              ),
                            ),
                            if (_partItems.length > 1)
                              IconButton(
                                tooltip: 'Quitar ítem',
                                onPressed: _busy
                                    ? null
                                    : () => setState(() {
                                        final removed = _partItems.removeAt(index);
                                        removed.dispose();
                                        _syncPartsAmount();
                                      }),
                                icon: const Icon(Icons.delete_outline),
                              ),
                          ],
                        ),
                        TextFormField(
                          controller: _partItems[index].name,
                          maxLength: 160,
                          decoration: const InputDecoration(
                            labelText: 'Nombre del repuesto',
                          ),
                          validator: (value) => (value ?? '').trim().isEmpty
                              ? 'Ingresa el nombre del repuesto.'
                              : null,
                        ),
                        Row(
                          children: [
                            Expanded(
                              child: TextFormField(
                                controller: _partItems[index].quantity,
                                keyboardType: const TextInputType.numberWithOptions(
                                  decimal: true,
                                ),
                                decoration: const InputDecoration(
                                  labelText: 'Cantidad',
                                ),
                                onChanged: (_) => setState(_syncPartsAmount),
                                validator: (value) =>
                                    normalizeDecimal4(value ?? '') == null
                                    ? 'Cantidad > 0'
                                    : null,
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: TextFormField(
                                controller: _partItems[index].unitPrice,
                                keyboardType: const TextInputType.numberWithOptions(
                                  decimal: true,
                                ),
                                decoration: const InputDecoration(
                                  labelText: 'Precio unit.',
                                  prefixText: 'Bs ',
                                ),
                                onChanged: (_) => setState(_syncPartsAmount),
                                validator: (value) =>
                                    normalizeNonNegativeDecimal4(value ?? '') == null
                                    ? 'Precio >= 0'
                                    : null,
                              ),
                            ),
                          ],
                        ),
                        TextFormField(
                          controller: _partItems[index].brand,
                          maxLength: 100,
                          decoration: const InputDecoration(
                            labelText: 'Marca (opcional)',
                          ),
                        ),
                        TextFormField(
                          controller: _partItems[index].installationKm,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(
                            labelText: 'Km de instalación (opcional)',
                            suffixText: 'km',
                          ),
                          validator: (value) {
                            final trimmed = (value ?? '').trim();
                            if (trimmed.isEmpty) return null;
                            final parsed = int.tryParse(trimmed);
                            return parsed == null || parsed < 0
                                ? 'Entero >= 0'
                                : null;
                          },
                        ),
                      ],
                    ),
                  ),
                ),
              ],
            ],
            const SizedBox(height: 12),
            if (_type == 'EXPENSE')
              DropdownButtonFormField<String>(
                initialValue: _supplierId,
                decoration: const InputDecoration(
                  labelText: 'Proveedor (opcional)',
                ),
                items: [
                  const DropdownMenuItem<String>(
                    value: null,
                    child: Text('Sin proveedor'),
                  ),
                  ...widget.suppliers
                      .where((row) => row['active'] != false)
                      .map(
                        (row) => DropdownMenuItem<String>(
                          value: row['id'] as String,
                          child: Text(row['name'] as String),
                        ),
                      ),
                ],
                onChanged: _busy
                    ? null
                    : (value) => setState(() => _supplierId = value),
              ),
            TextFormField(
              controller: _amount,
              readOnly: _isFuel || _isParts,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              decoration: InputDecoration(
                labelText: 'Importe',
                prefixText: 'Bs ',
                helperText: _isFuel
                    ? 'Calculado exactamente (cantidad × precio, half-up).'
                    : _isParts
                    ? 'Suma exacta de subtotales redondeados (half-up).'
                    : 'Usa hasta dos decimales.',
              ),
              validator: (value) => normalizeMovementAmount(value ?? '') == null
                  ? 'Ingresa un importe mayor que cero con hasta dos decimales.'
                  : null,
            ),
            const SizedBox(height: 8),
            ListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Fecha de operación'),
              subtitle: Text(_displayDate(_operationDate)),
              trailing: IconButton(
                tooltip: 'Elegir fecha',
                onPressed: _busy ? null : _selectDate,
                icon: const Icon(Icons.calendar_month_outlined),
              ),
            ),
            TextFormField(
              controller: _description,
              maxLength: 500,
              decoration: const InputDecoration(
                labelText: 'Descripción (opcional)',
              ),
            ),
            TextFormField(
              controller: _reference,
              maxLength: 120,
              decoration: const InputDecoration(
                labelText: 'Referencia (opcional)',
              ),
            ),
            const SizedBox(height: 12),
            OutlinedButton.icon(
              onPressed: _busy ? null : _pickAttachment,
              icon: const Icon(Icons.attach_file),
              label: const Text('Adjuntar comprobante'),
            ),
            if (_attachment != null || widget.editing?.attachment != null)
              _attachmentCard(),
            if (_attachmentError != null)
              _Banner(icon: Icons.error_outline, text: _attachmentError!),
            const SizedBox(height: 12),
            FilledButton(
              onPressed: _busy ? null : _save,
              child: Text(_busy ? 'Guardando…' : 'Guardar movimiento'),
            ),
          ],
        ),
      ),
    ),
  );

  Widget _attachmentCard() {
    final existing = widget.editing?.attachment;
    final name =
        _attachment?.name ?? existing?.name ?? 'Comprobante seleccionado';
    final size = _attachment?.size ?? existing?.size ?? 0;
    return Card(
      child: ListTile(
        leading: const Icon(Icons.description_outlined),
        title: Text(name, maxLines: 1, overflow: TextOverflow.ellipsis),
        subtitle: Text(
          '${(size / 1024).ceil()} KiB · Se cargará después de sincronizar el movimiento.',
        ),
        trailing: IconButton(
          tooltip: 'Quitar comprobante',
          onPressed: _busy
              ? null
              : () => setState(() {
                  _attachment = null;
                  _preserveAttachment = false;
                  _attachmentError = null;
                }),
          icon: const Icon(Icons.close),
        ),
      ),
    );
  }

  Future<void> _selectDate() async {
    final current = DateTime.parse('${_operationDate}T00:00:00');
    final selected = await showDatePicker(
      context: context,
      initialDate: current,
      firstDate: DateTime(2000),
      lastDate: DateTime(2100),
      helpText: 'Elige la fecha de operación',
    );
    if (selected == null || !mounted) return;
    setState(() {
      _operationDate =
          '${selected.year.toString().padLeft(4, '0')}-'
          '${selected.month.toString().padLeft(2, '0')}-'
          '${selected.day.toString().padLeft(2, '0')}';
    });
  }

  Future<void> _pickAttachment() async {
    try {
      final file = await FilePicker.pickFile(
        type: FileType.custom,
        allowedExtensions: const ['pdf', 'jpg', 'jpeg', 'png', 'webp'],
      );
      if (file == null || !mounted) return;
      final reportedSize = await file.length();
      if (reportedSize == null ||
          reportedSize < 1 ||
          reportedSize > 4 * 1024 * 1024) {
        throw const FormatException(
          'El comprobante debe pesar entre 1 byte y 4 MiB.',
        );
      }
      final bytes = await file.readAsBytes();
      if (bytes.length != reportedSize) {
        throw const FormatException('No se pudo leer el comprobante completo.');
      }
      final mime = _detectMime(bytes);
      if (mime == null) {
        throw const FormatException(
          'Selecciona un PDF o una imagen JPEG, PNG o WebP válida.',
        );
      }
      final digest = await Sha256().hash(bytes);
      if (!mounted) return;
      setState(() {
        _attachment = MovementAttachmentInput(
          id: newUuidV4(),
          name: file.name,
          mime: mime,
          size: bytes.length,
          checksum: digest.bytes
              .map((byte) => byte.toRadixString(16).padLeft(2, '0'))
              .join(),
          bytes: Uint8List.fromList(bytes),
        );
        _preserveAttachment = false;
        _attachmentError = null;
      });
    } catch (error) {
      if (!mounted) return;
      setState(() {
        _attachmentError = error is FormatException
            ? error.message
            : 'No se pudo leer el archivo seleccionado.';
      });
    }
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    if (widget.paymentMethods.isEmpty || _availableCategories.isEmpty) {
      setState(
        () => _error =
            'Sincroniza categorías y formas de pago antes de registrar.',
      );
      return;
    }
    Json? fuelPayload;
    List<Json>? itemsPayload;
    var finalAmount = normalizeMovementAmount(_amount.text);
    if (_isFuel) {
      final q = normalizeDecimal4(_fuelQuantity.text);
      final p = normalizeDecimal4(_fuelUnitPrice.text);
      final total = calculateFuelAmount(_fuelQuantity.text, _fuelUnitPrice.text);
      final km = int.tryParse(_fuelOdometerKm.text.trim());
      if (q == null || p == null || total == null || km == null || km < 0 || _fuelTypeId == null) {
        setState(
          () => _error = 'Completa combustible, cantidad, precio unitario y kilometraje válidos.',
        );
        return;
      }
      finalAmount = total;
      fuelPayload = {
        'fuelTypeId': _fuelTypeId,
        'quantity': q,
        'unitPrice': p,
        'odometerKm': km,
        'fullTank': _fuelFullTank,
        'station': _fuelStation.text.trim().isEmpty
            ? null
            : _fuelStation.text.trim(),
      };
    }
    if (_isParts) {
      final parsed = <Json>[];
      final subtotals = <String>[];
      for (final item in _partItems) {
        final name = item.name.text.trim();
        final q = normalizeDecimal4(item.quantity.text);
        final p = normalizeNonNegativeDecimal4(item.unitPrice.text);
        final sub = calculatePartItemSubtotal(
          item.quantity.text,
          item.unitPrice.text,
        );
        final kmText = item.installationKm.text.trim();
        final km = kmText.isEmpty ? null : int.tryParse(kmText);
        if (name.isEmpty || q == null || p == null || sub == null || (kmText.isNotEmpty && (km == null || km < 0))) {
          setState(
            () => _error = 'Completa nombre, cantidad (> 0) y precio (>= 0) en cada ítem.',
          );
          return;
        }
        if ((item.installedOn != null || km != null) && _vehicleId == null) {
          setState(
            () => _error = 'Para registrar instalación o kilometraje debes seleccionar un vehículo.',
          );
          return;
        }
        subtotals.add(sub);
        parsed.add({
          'name': name,
          'quantity': q,
          'unitPrice': p,
          'subtotal': sub,
          'brand': item.brand.text.trim().isEmpty ? null : item.brand.text.trim(),
          'warrantyUntil': item.warrantyUntil,
          'installedOn': item.installedOn,
          'installationKm': km,
        });
      }
      final total = sumMoneyStrings(subtotals);
      if (parsed.isEmpty || total == null) {
        setState(
          () => _error = 'La suma de subtotales de repuestos debe ser mayor que cero.',
        );
        return;
      }
      finalAmount = total;
      itemsPayload = parsed;
    }
    if (finalAmount == null || _categoryId == null || _paymentMethodId == null) {
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final saved = await widget.cubit.save(
      editing: widget.editing,
      payload: {
        'type': _type,
        'incomeMode': _type == 'INCOME' ? _incomeMode : null,
        'vehicleId': _vehicleId,
        'categoryId': _categoryId,
        'paymentMethodId': _paymentMethodId,
        'periodId': ?_periodId,
        'supplierId': _supplierId,
        'amount': finalAmount,
        'description': _description.text.trim().isEmpty
            ? null
            : _description.text.trim(),
        'reference': _reference.text.trim().isEmpty
            ? null
            : _reference.text.trim(),
        'operationDate': _operationDate,
        'fuel': ?fuelPayload,
        'items': ?itemsPayload,
      },
      attachment: _attachment,
      preserveAttachment: _preserveAttachment,
    );
    if (!mounted) return;
    setState(() {
      _busy = false;
      _error = saved ? null : widget.cubit.state.error;
    });
    if (saved) Navigator.of(context).pop();
  }
}

class _MovementCard extends StatelessWidget {
  const _MovementCard({
    required this.movement,
    required this.categories,
    required this.paymentMethods,
    required this.vehicles,
    required this.suppliers,
    required this.operations,
    required this.canManage,
    required this.canEditSynced,
    required this.onEdit,
    required this.onViewDetail,
    required this.onEditSynced,
    required this.onRetryAttachment,
  });

  final Json movement;
  final List<Json> categories;
  final List<Json> paymentMethods;
  final List<Json> vehicles;
  final List<Json> suppliers;
  final List<PendingSyncOperation> operations;
  final bool canManage;
  final bool canEditSynced;
  final ValueChanged<PendingSyncOperation> onEdit;
  final VoidCallback onViewDetail;
  final VoidCallback onEditSynced;
  final ValueChanged<String> onRetryAttachment;

  @override
  Widget build(BuildContext context) {
    final id = movement['id'] as String;
    PendingSyncOperation? operation;
    for (final candidate in operations) {
      if (candidate.entityId == id) {
        operation = candidate;
        break;
      }
    }
    final type = movement['type'] as String? ?? 'EXPENSE';
    final localStatus = movement['localSyncStatus'] as String? ?? 'synced';
    final amount = movement['amount'] as String? ?? '0.00';
    final category = _relatedName(
      movement['category'],
      categories,
      movement['categoryId'],
    );
    final paymentMethod = _relatedName(
      movement['paymentMethod'],
      paymentMethods,
      movement['paymentMethodId'],
    );
    final vehicle = _vehicleLabel(
      movement['vehicle'],
      vehicles,
      movement['vehicleId'],
    );
    final supplier = _relatedName(
      movement['supplier'],
      suppliers,
      movement['supplierId'],
    );
    final attachment = movement['localAttachment'];
    final canEdit =
        canManage &&
        operation != null &&
        operation.status == OutboxStatus.pending &&
        operation.attempts == 0;
    final editableOperation = canEdit ? operation : null;
    final hasAttachmentError =
        attachment is MovementAttachmentInfo &&
        attachment.errorCode != null &&
        operation?.status == OutboxStatus.synced;
    return Card(
      margin: const EdgeInsets.symmetric(vertical: 6),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Icon(type == 'INCOME' ? Icons.south_west : Icons.north_east),
                const SizedBox(width: 10),
                Expanded(
                  child: Text(
                    type == 'INCOME' ? 'Ingreso' : 'Egreso',
                    style: Theme.of(context).textTheme.titleMedium,
                  ),
                ),
                Text(
                  'Bs $amount',
                  style: Theme.of(context).textTheme.titleMedium,
                ),
                IconButton(
                  tooltip: 'Ver detalle',
                  onPressed: onViewDetail,
                  icon: const Icon(Icons.visibility_outlined),
                ),
                if (editableOperation case final operationToEdit?)
                  IconButton(
                    tooltip: 'Editar antes de enviar',
                    onPressed: () => onEdit(operationToEdit),
                    icon: const Icon(Icons.edit_outlined),
                  )
                else if (canEditSynced &&
                    localStatus == 'synced' &&
                    (movement['status'] ?? 'ACTIVE') == 'ACTIVE')
                  IconButton(
                    tooltip: 'Editar movimiento',
                    onPressed: onEditSynced,
                    icon: const Icon(Icons.edit_outlined),
                  ),
              ],
            ),
            Text(
              '${category ?? 'Categoría'} · ${paymentMethod ?? 'Forma de pago'}',
            ),
            if (vehicle != null) Text('Vehículo: $vehicle'),
            if (supplier != null) Text('Proveedor: $supplier'),
            if (movement['incomeMode'] == 'DAILY')
              const Text('Modalidad: jornada diaria'),
            if (movement['incomeMode'] == 'SERVICE')
              const Text('Modalidad: por servicio'),
            if (movement['fuel'] case final Json fuel) ...[
              Text(_fuelSummary(fuel, vehicles, movement['vehicleId'])),
              if (fuel['station'] case final String station when station.isNotEmpty)
                Text('Estación: $station'),
            ],
            if (movement['items'] is List &&
                (movement['items'] as List).isNotEmpty) ...[
              Text(
                'Repuestos (${(movement['items'] as List).length}): '
                '${(movement['items'] as List).whereType<Json>().map((item) => '${item['name']} (Bs ${item['subtotal']})').join(', ')}',
              ),
            ],
            Text(
              'Fecha: ${_displayDate(movement['operationDate'] as String? ?? '')}',
            ),
            if (movement['description'] case final String description
                when description.isNotEmpty)
              Text(description),
            if (movement['reference'] case final String reference
                when reference.isNotEmpty)
              Text('Referencia: $reference'),
            const SizedBox(height: 8),
            Chip(
              avatar: Icon(_statusIcon(localStatus), size: 18),
              label: Text(_statusLabel(localStatus)),
            ),
            if (localStatus == 'rejected')
              Text(
                _rejectionMessage(movement['localSyncErrorCode'] as String?),
                style: TextStyle(color: Theme.of(context).colorScheme.error),
              ),
            if (attachment is MovementAttachmentInfo)
              Text(
                attachment.uploaded
                    ? 'Comprobante cargado: ${attachment.name}'
                    : 'Comprobante pendiente: ${attachment.name}',
              ),
            if (movement['attachments'] is List &&
                (movement['attachments'] as List).isNotEmpty)
              const Text('Comprobante cargado en el servidor.'),
            if (hasAttachmentError)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  onPressed: () => onRetryAttachment(operation!.operationId),
                  icon: const Icon(Icons.upload_outlined),
                  label: const Text('Reintentar comprobante'),
                ),
              ),
            if (movement['status'] == 'VOIDED')
              const Text('Movimiento anulado; se conserva en el historial.'),
          ],
        ),
      ),
    );
  }

  String _fuelSummary(Json fuel, List<Json> vehicles, dynamic vehicleId) {
    String? fuelName;
    String? unitCode;
    final nested = fuel['fuelType'];
    if (nested is Json) {
      fuelName = nested['name'] as String?;
      final unit = nested['unit'];
      if (unit is Json) unitCode = unit['code'] as String?;
    } else if (fuel['fuelTypeId'] is String) {
      for (final vehicle in vehicles) {
        if (vehicleId != null && vehicle['id'] != vehicleId) continue;
        final fuels = vehicle['fuelTypes'];
        if (fuels is! List) continue;
        for (final entry in fuels.whereType<Json>()) {
          if (entry['id'] == fuel['fuelTypeId']) {
            fuelName = entry['name'] as String?;
            final unit = entry['unit'];
            if (unit is Json) unitCode = unit['code'] as String?;
            break;
          }
        }
      }
    }
    final label = fuelName ?? 'Combustible';
    final unit = unitCode != null && unitCode.isNotEmpty ? ' $unitCode' : '';
    final qty = fuel['quantity'] ?? '';
    final price = fuel['unitPrice'] ?? '';
    final km = fuel['odometerKm'];
    final tank = fuel['fullTank'] == true ? ' · Tanque lleno' : '';
    return '$label: $qty$unit × Bs $price · $km km$tank';
  }

  String? _vehicleLabel(dynamic nested, List<Json> rows, dynamic id) {
    String? format(Json row) {
      final code = row['code'] as String?;
      final plate = row['plate'] as String?;
      if (code != null && plate != null) return '$code · $plate';
      return plate ?? code;
    }
    if (nested is Json) return format(nested);
    if (id is! String) return null;
    for (final row in rows) {
      if (row['id'] == id) return format(row);
    }
    return null;
  }

  String? _relatedName(dynamic nested, List<Json> rows, dynamic id) {
    if (nested is Json && nested['name'] is String) {
      return nested['name'] as String;
    }
    if (id is! String) return null;
    for (final row in rows) {
      if (row['id'] == id) return row['name'] as String?;
    }
    return null;
  }

  IconData _statusIcon(String value) => switch (value) {
    'pending' => Icons.schedule,
    'sending' => Icons.sync,
    'rejected' => Icons.error_outline,
    _ => Icons.check_circle_outline,
  };

  String _statusLabel(String value) => switch (value) {
    'pending' => 'Pendiente de enviar',
    'sending' => 'Enviando',
    'rejected' => 'Requiere revisión',
    _ => 'Sincronizado',
  };

  String _rejectionMessage(String? code) => switch (code) {
    'FORBIDDEN' || 'MEMBERSHIP_REVOKED' => 'El servidor rechazó el registro porque el acceso cambió. Contacta a un administrador.',
    'INVALID_MOVEMENT_REFERENCE' => 'La categoría, forma de pago o vehículo ya no está disponible. Revisa el registro.',
    'MOVEMENT_CONFLICT' || 'IDEMPOTENCY_KEY_REUSED' => 'El movimiento entra en conflicto con un registro existente. Revisa el historial antes de volver a registrarlo.',
    _ => 'El servidor rechazó el movimiento. Revisa los datos o sincroniza para ver si cambió el acceso.',
  };
}

class _Banner extends StatelessWidget {
  const _Banner({required this.icon, required this.text, this.action});

  final IconData icon;
  final String text;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Card(
    color: Theme.of(context).colorScheme.surfaceContainerHighest,
    child: Padding(
      padding: const EdgeInsets.all(12),
      child: Row(
        children: [
          Icon(icon),
          const SizedBox(width: 10),
          Expanded(child: Text(text)),
          ?action,
        ],
      ),
    ),
  );
}

String? normalizeMovementAmount(String value) {
  final normalized = value.trim().replaceAll(',', '.');
  if (!RegExp(r'^(?:0|[1-9][0-9]{0,11})(?:\.[0-9]{1,2})?$')
      .hasMatch(normalized)) {
    return null;
  }
  if (RegExp(r'^0(?:\.0{1,2})?$').hasMatch(normalized)) return null;
  final parts = normalized.split('.');
  return '${parts.first}.${(parts.length == 1 ? '' : parts[1]).padRight(2, '0')}';
}

BigInt? _parseScaled4(String value) {
  final normalized = value.trim().replaceAll(',', '.');
  if (!RegExp(r'^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?$')
      .hasMatch(normalized)) {
    return null;
  }
  final parts = normalized.split('.');
  final whole = BigInt.parse(parts.first);
  final frac = BigInt.parse(
    (parts.length == 1 ? '' : parts[1]).padRight(4, '0'),
  );
  final scaled = whole * BigInt.from(10000) + frac;
  return scaled > BigInt.zero ? scaled : null;
}

String? normalizeDecimal4(String value) {
  final scaled = _parseScaled4(value);
  if (scaled == null) return null;
  final scale = BigInt.from(10000);
  final whole = scaled ~/ scale;
  final frac = (scaled % scale).toString().padLeft(4, '0');
  return '$whole.$frac';
}

BigInt? _parseScaled4NonNegative(String value) {
  final normalized = value.trim().replaceAll(',', '.');
  if (!RegExp(r'^(?:0|[1-9][0-9]{0,9})(?:\.[0-9]{1,4})?$').hasMatch(normalized)) {
    return null;
  }
  final parts = normalized.split('.');
  final whole = BigInt.parse(parts.first);
  final frac = BigInt.parse(
    (parts.length == 1 ? '' : parts[1]).padRight(4, '0'),
  );
  return whole * BigInt.from(10000) + frac;
}

String? normalizeNonNegativeDecimal4(String value) {
  final scaled = _parseScaled4NonNegative(value);
  if (scaled == null) return null;
  final scale = BigInt.from(10000);
  final whole = scaled ~/ scale;
  final frac = (scaled % scale).toString().padLeft(4, '0');
  return '$whole.$frac';
}

String? calculateFuelAmount(String quantity, String unitPrice) {
  final q = _parseScaled4(quantity);
  final p = _parseScaled4(unitPrice);
  if (q == null || p == null) return null;
  final cents = (q * p + BigInt.from(500000)) ~/ BigInt.from(1000000);
  if (cents <= BigInt.zero) return null;
  final hundred = BigInt.from(100);
  final whole = cents ~/ hundred;
  final frac = (cents % hundred).toString().padLeft(2, '0');
  return '$whole.$frac';
}

String? calculatePartItemSubtotal(String quantity, String unitPrice) {
  final q = _parseScaled4(quantity);
  final p = _parseScaled4NonNegative(unitPrice);
  if (q == null || p == null) return null;
  final cents = (q * p + BigInt.from(500000)) ~/ BigInt.from(1000000);
  final hundred = BigInt.from(100);
  final whole = cents ~/ hundred;
  final frac = (cents % hundred).toString().padLeft(2, '0');
  return '$whole.$frac';
}

String? sumMoneyStrings(Iterable<String?> values) {
  var totalCents = BigInt.zero;
  var count = 0;
  for (final value in values) {
    if (value == null || !RegExp(r'^(?:0|[1-9][0-9]{0,11})\.[0-9]{2}$').hasMatch(value)) {
      return null;
    }
    final parts = value.split('.');
    totalCents += BigInt.parse(parts[0]) * BigInt.from(100) + BigInt.parse(parts[1]);
    count += 1;
  }
  if (count == 0 || totalCents <= BigInt.zero) return null;
  final hundred = BigInt.from(100);
  final whole = totalCents ~/ hundred;
  final frac = (totalCents % hundred).toString().padLeft(2, '0');
  return '$whole.$frac';
}

class _PartItemControllers {
  _PartItemControllers({
    String name = '',
    String quantity = '1',
    String unitPrice = '',
    String brand = '',
    this.warrantyUntil,
    this.installedOn,
    String installationKm = '',
  }) : name = TextEditingController(text: name),
       quantity = TextEditingController(text: quantity),
       unitPrice = TextEditingController(text: unitPrice),
       brand = TextEditingController(text: brand),
       installationKm = TextEditingController(text: installationKm);

  factory _PartItemControllers.fromJson(Json raw) => _PartItemControllers(
    name: raw['name'] as String? ?? '',
    quantity: raw['quantity'] as String? ?? '1',
    unitPrice: raw['unitPrice'] as String? ?? '',
    brand: raw['brand'] as String? ?? '',
    warrantyUntil: raw['warrantyUntil'] as String?,
    installedOn: raw['installedOn'] as String?,
    installationKm: raw['installationKm']?.toString() ?? '',
  );

  final TextEditingController name;
  final TextEditingController quantity;
  final TextEditingController unitPrice;
  final TextEditingController brand;
  final TextEditingController installationKm;
  final String? warrantyUntil;
  final String? installedOn;

  void dispose() {
    name.dispose();
    quantity.dispose();
    unitPrice.dispose();
    brand.dispose();
    installationKm.dispose();
  }
}

String _laPazToday() {
  final bolivia = DateTime.now().toUtc().subtract(const Duration(hours: 4));
  return '${bolivia.year.toString().padLeft(4, '0')}-'
      '${bolivia.month.toString().padLeft(2, '0')}-'
      '${bolivia.day.toString().padLeft(2, '0')}';
}

String _displayDate(String value) {
  final parsed = DateTime.tryParse(value);
  if (parsed == null) return value;
  return '${parsed.day.toString().padLeft(2, '0')}/'
      '${parsed.month.toString().padLeft(2, '0')}/${parsed.year}';
}

String? _detectMime(Uint8List bytes) {
  if (bytes.length >= 10 &&
      RegExp(r'^%PDF-[12]\.\d[\r\n]$')
          .hasMatch(latin1.decode(bytes.sublist(0, 9), allowInvalid: true)) &&
      RegExp(r'%%EOF[\r\n\t ]*$').hasMatch(
        latin1.decode(
          bytes.sublist(bytes.length > 1024 ? bytes.length - 1024 : 0),
          allowInvalid: true,
        ),
      )) {
    return 'application/pdf';
  }
  const pngHeader = <int>[
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    0x00,
    0x00,
    0x00,
    0x0d,
    0x49,
    0x48,
    0x44,
    0x52,
  ];
  const pngFooter = <int>[
    0x00,
    0x00,
    0x00,
    0x00,
    0x49,
    0x45,
    0x4e,
    0x44,
    0xae,
    0x42,
    0x60,
    0x82,
  ];
  if (bytes.length >= 45 &&
      _matches(bytes, 0, pngHeader) &&
      _matches(bytes, bytes.length - pngFooter.length, pngFooter)) {
    return 'image/png';
  }
  if (bytes.length >= 6 &&
      bytes[0] == 0xff &&
      bytes[1] == 0xd8 &&
      bytes[2] == 0xff &&
      bytes[bytes.length - 2] == 0xff &&
      bytes.last == 0xd9) {
    return 'image/jpeg';
  }
  if (bytes.length >= 20 &&
      latin1.decode(bytes.sublist(0, 4)) == 'RIFF' &&
      (bytes[4] | bytes[5] << 8 | bytes[6] << 16 | bytes[7] << 24) ==
          bytes.length - 8 &&
      RegExp(r'^WEBPVP8[ LX]$').hasMatch(latin1.decode(bytes.sublist(8, 16)))) {
    return 'image/webp';
  }
  return null;
}

bool _matches(Uint8List bytes, int offset, List<int> expected) {
  if (offset < 0 || offset + expected.length > bytes.length) return false;
  for (var index = 0; index < expected.length; index++) {
    if (bytes[offset + index] != expected[index]) return false;
  }
  return true;
}
