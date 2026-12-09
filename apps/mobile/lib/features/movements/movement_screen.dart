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
                            onEdit: (operation) =>
                                _openForm(state, editing: operation),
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
    required this.suppliers,
    required this.vehicles,
    required this.requireVehicle,
    this.editing,
    super.key,
  });

  final MovementCubit cubit;
  final List<Json> categories;
  final List<Json> paymentMethods;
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
  late String _type;
  late String? _incomeMode;
  late String? _categoryId;
  late String? _paymentMethodId;
  late String? _supplierId;
  late String? _vehicleId;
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
            (row['kind'] == null || row['kind'] == 'GENERAL'),
      )
      .toList();
  List<Json> get _availableVehicles =>
      widget.vehicles.where((row) => row['status'] == 'ACTIVE').toList();

  @override
  void initState() {
    super.initState();
    final payload = widget.editing?.payload ?? const <String, dynamic>{};
    _type = payload['type'] as String? ?? 'EXPENSE';
    _incomeMode = payload['incomeMode'] as String? ?? 'SERVICE';
    _categoryId = payload['categoryId'] as String?;
    _paymentMethodId = payload['paymentMethodId'] as String?;
    _supplierId = payload['supplierId'] as String?;
    _vehicleId = payload['vehicleId'] as String?;
    _operationDate = payload['operationDate'] as String? ?? _laPazToday();
    _amount = TextEditingController(text: payload['amount'] as String? ?? '');
    _description = TextEditingController(
      text: payload['description'] as String? ?? '',
    );
    _reference = TextEditingController(
      text: payload['reference'] as String? ?? '',
    );
  }

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    _reference.dispose();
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
                  : (value) => setState(() => _categoryId = value),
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
            DropdownButtonFormField<String>(
              key: ValueKey('vehicle-$_type-${widget.requireVehicle}'),
              initialValue: _availableVehicles.any((row) => row['id'] == _vehicleId)
                  ? _vehicleId
                  : null,
              decoration: InputDecoration(
                labelText: _type == 'INCOME' || widget.requireVehicle
                    ? 'Vehículo'
                    : 'Vehículo (opcional)',
              ),
              items: [
                if (_type == 'EXPENSE' && !widget.requireVehicle)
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
                  : (value) => setState(() => _vehicleId = value),
              validator: (value) =>
                  (_type == 'INCOME' || widget.requireVehicle) && value == null
                  ? 'Selecciona el vehículo.'
                  : null,
            ),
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
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              decoration: const InputDecoration(
                labelText: 'Importe',
                prefixText: 'Bs ',
                helperText: 'Usa hasta dos decimales.',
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
          reportedSize > 10 * 1024 * 1024) {
        throw const FormatException(
          'El comprobante debe pesar entre 1 byte y 10 MiB.',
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
    final normalized = normalizeMovementAmount(_amount.text);
    if (normalized == null || _categoryId == null || _paymentMethodId == null) {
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
        'supplierId': _supplierId,
        'amount': normalized,
        'description': _description.text.trim().isEmpty
            ? null
            : _description.text.trim(),
        'reference': _reference.text.trim().isEmpty
            ? null
            : _reference.text.trim(),
        'operationDate': _operationDate,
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
    required this.onEdit,
    required this.onRetryAttachment,
  });

  final Json movement;
  final List<Json> categories;
  final List<Json> paymentMethods;
  final List<Json> vehicles;
  final List<Json> suppliers;
  final List<PendingSyncOperation> operations;
  final bool canManage;
  final ValueChanged<PendingSyncOperation> onEdit;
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
                if (editableOperation case final operationToEdit?)
                  IconButton(
                    tooltip: 'Editar antes de enviar',
                    onPressed: () => onEdit(operationToEdit),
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
