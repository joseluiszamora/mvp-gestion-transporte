import 'dart:typed_data';

import 'package:flutter_bloc/flutter_bloc.dart';

import '../../core/ids.dart';
import '../../core/sync/sync_store.dart';
import '../auth/auth_cubit.dart';
import '../auth/auth_data.dart';

class MovementState {
  const MovementState({
    this.busy = false,
    this.loaded = false,
    this.movements = const [],
    this.categories = const [],
    this.paymentMethods = const [],
    this.periods = const [],
    this.suppliers = const [],
    this.vehicles = const [],
    this.operations = const [],
    this.error,
    this.message,
  });

  final bool busy;
  final bool loaded;
  final List<Json> movements;
  final List<Json> categories;
  final List<Json> paymentMethods;
  final List<Json> periods;
  final List<Json> suppliers;
  final List<Json> vehicles;
  final List<PendingSyncOperation> operations;
  final String? error;
  final String? message;
}

class MovementCubit extends Cubit<MovementState> {
  MovementCubit(this.auth) : super(const MovementState());

  final AuthCubit auth;

  bool get canCreate =>
      auth.state.profile?.permissions.contains('movements.create') ?? false;

  bool get canManage =>
      auth.state.profile?.permissions.contains('movements.manage') ?? false;

  bool get canRead =>
      auth.state.profile?.permissions.any(
        (permission) =>
            permission == 'movements.read_all' ||
            permission == 'movements.read_own',
      ) ??
      false;

  bool get online => auth.state.phase == AuthPhase.online;

  Future<void> load({bool synchronize = false}) async {
    emit(
      MovementState(
        busy: true,
        movements: state.movements,
        categories: state.categories,
        paymentMethods: state.paymentMethods,
        periods: state.periods,
        suppliers: state.suppliers,
        vehicles: state.vehicles,
        operations: state.operations,
      ),
    );
    try {
      var didSynchronize = false;
      String? syncError;
      if (synchronize) {
        final connected = online || await auth.reconnectIfOffline();
        if (connected) {
          try {
            await auth.syncNow();
            didSynchronize = true;
          } catch (_) {
            syncError = 'No se pudo actualizar con el servidor; se muestran los datos locales.';
          }
        } else if (auth.state.phase == AuthPhase.offline) {
          syncError = 'Sin conexión; se muestran los datos guardados en este dispositivo.';
        }
      }
      final values = await Future.wait([
        auth.cachedMovements(),
        auth.cachedCatalog('financial-categories'),
        auth.cachedCatalog('payment-methods'),
        auth.cachedCatalog('financial-periods'),
        auth.cachedCatalog('suppliers'),
        auth.cachedVehicles(),
        auth.outbox(),
      ]);
      final serverMovements = values[0] as List<Json>;
      final operations = values[6] as List<PendingSyncOperation>;
      final history = <String, Json>{
        for (final movement in serverMovements)
          movement['id'] as String: movement,
      };
      for (final operation in operations.where(
        (row) => row.action == 'CREATE_MOVEMENT',
      )) {
        final existing = history[operation.entityId];
        if (existing == null) {
          history[operation.entityId] = {
            ...operation.payload,
            'id': operation.entityId,
            'status': 'ACTIVE',
          };
        }
        final movement = history[operation.entityId]!;
        movement['localSyncStatus'] = operation.status.name;
        movement['localSyncErrorCode'] = operation.lastErrorCode;
        movement['localAttachment'] = operation.attachment;
        movement['localOperationId'] = operation.operationId;
        movement['localAttempts'] = operation.attempts;
      }
      final movements = history.values.toList()
        ..sort((left, right) {
          final leftDate = DateTime.tryParse(
            left['operationDate'] as String? ?? '',
          );
          final rightDate = DateTime.tryParse(
            right['operationDate'] as String? ?? '',
          );
          return (rightDate ?? DateTime(1970)).compareTo(
            leftDate ?? DateTime(1970),
          );
        });
      final periods = (values[3] as List<Json>).toList()
        ..sort((a, b) => (b['code'] as String? ?? '').compareTo(a['code'] as String? ?? ''));
      emit(
        MovementState(
          loaded: true,
          movements: movements,
          categories: values[1] as List<Json>,
          paymentMethods: values[2] as List<Json>,
          periods: periods,
          suppliers: values[4] as List<Json>,
          vehicles: values[5] as List<Json>,
          operations: operations,
          error: syncError,
          message: didSynchronize ? 'Sincronización actualizada.' : null,
        ),
      );
    } catch (_) {
      emit(
        MovementState(
          loaded: true,
          movements: state.movements,
          categories: state.categories,
          paymentMethods: state.paymentMethods,
          suppliers: state.suppliers,
          vehicles: state.vehicles,
          operations: state.operations,
          error: 'No se pudo cargar la información financiera guardada.',
        ),
      );
    }
  }

  Future<bool> save({
    required Json payload,
    PendingSyncOperation? editing,
    MovementAttachmentInput? attachment,
    bool preserveAttachment = false,
  }) async {
    emit(
      MovementState(
        busy: true,
        movements: state.movements,
        categories: state.categories,
        paymentMethods: state.paymentMethods,
        periods: state.periods,
        suppliers: state.suppliers,
        vehicles: state.vehicles,
        operations: state.operations,
      ),
    );
    try {
      var operationId = editing?.operationId;
      var savedAttachment = attachment;
      final existingAttachment = editing?.attachment;
      if (existingAttachment != null &&
          savedAttachment == null &&
          preserveAttachment) {
        final bytes = await auth.pendingAttachmentBytes(editing!.operationId);
        if (bytes == null) {
          throw StateError('No se pudo leer el comprobante local.');
        }
        savedAttachment = MovementAttachmentInput(
          id: existingAttachment.id,
          name: existingAttachment.name,
          mime: existingAttachment.mime,
          size: existingAttachment.size,
          checksum: existingAttachment.checksum,
          bytes: Uint8List.fromList(bytes),
        );
      }
      if (editing != null) {
        final updated = await auth.editOfflineOperation(
          operationId: editing.operationId,
          payload: {'id': editing.entityId, ...payload},
          attachment: savedAttachment,
        );
        if (!updated) {
          throw StateError(
            'Este movimiento ya comenzó a enviarse y no se puede editar.',
          );
        }
      } else {
        final movementId = newUuidV4();
        final newOperationId = newUuidV4();
        operationId = newOperationId;
        await auth.enqueueOfflineOperation(
          operationId: newOperationId,
          entityId: movementId,
          action: 'CREATE_MOVEMENT',
          payload: {'id': movementId, ...payload},
          attachment: savedAttachment,
        );
      }
      var syncSucceeded = false;
      if (online) {
        try {
          await auth.syncNow();
          syncSucceeded = true;
        } catch (_) {
          // The encrypted outbox keeps the operation available for retry.
        }
      }
      await load();
      final matchingOperations = state.operations.where(
        (operation) => operation.operationId == operationId,
      );
      final operationStatus = matchingOperations.isEmpty
          ? null
          : matchingOperations.first.status;
      emit(
        MovementState(
          loaded: true,
          movements: state.movements,
          categories: state.categories,
          paymentMethods: state.paymentMethods,
          suppliers: state.suppliers,
          vehicles: state.vehicles,
          operations: state.operations,
          message: operationStatus == OutboxStatus.rejected
              ? 'Movimiento enviado; revisa el motivo indicado en el historial.'
              : operationStatus == OutboxStatus.synced && syncSucceeded
              ? 'Movimiento guardado y sincronizado.'
              : 'Movimiento guardado en el dispositivo; se enviará al recuperar conexión.',
        ),
      );
      return true;
    } catch (error) {
      final message = error is StateError || error is FormatException
          ? error.toString().replaceFirst('Bad state: ', '')
          : 'No se pudo guardar el movimiento localmente.';
      emit(
        MovementState(
          loaded: state.loaded,
          movements: state.movements,
          categories: state.categories,
          paymentMethods: state.paymentMethods,
          suppliers: state.suppliers,
          vehicles: state.vehicles,
          operations: state.operations,
          error: message,
        ),
      );
      return false;
    }
  }

  Future<void> retryAttachment(String operationId) async {
    try {
      await auth.retryPendingAttachment(operationId);
      if (online || await auth.reconnectIfOffline()) await auth.syncNow();
      await load();
    } catch (_) {
      emit(
        MovementState(
          loaded: state.loaded,
          movements: state.movements,
          categories: state.categories,
          paymentMethods: state.paymentMethods,
          suppliers: state.suppliers,
          vehicles: state.vehicles,
          operations: state.operations,
          error: 'No se pudo reintentar la carga del comprobante.',
        ),
      );
    }
  }
}
