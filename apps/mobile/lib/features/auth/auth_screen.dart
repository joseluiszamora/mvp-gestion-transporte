import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import '../../main.dart' show appThemeMode, setAppThemeMode;
import '../vehicles/vehicle_screen.dart';
import '../maintenance/fault_report_screen.dart';
import '../movements/movement_screen.dart';
import '../sync/sync_screen.dart';
import '../trips/trip_screen.dart';
import 'auth_cubit.dart';

class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key});

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> with WidgetsBindingObserver {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      unawaited(context.read<AuthCubit>().onForeground());
    }
  }

  @override
  Widget build(BuildContext context) {
    final cubit = context.read<AuthCubit>();
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return BlocBuilder<AuthCubit, AuthState>(
      builder: (context, state) {
        final profile = state.profile;
        final signedIn =
            state.phase == AuthPhase.online || state.phase == AuthPhase.offline;
        final canTrips = profile != null &&
            (profile.permissions.contains('trips.read') ||
                profile.permissions.contains('trips.manage'));
        final canVehicles = profile != null &&
            (profile.permissions.contains('vehicles.read_assigned') ||
                profile.permissions.contains('vehicles.read_all'));
        final canMaintenance = profile != null &&
            (profile.permissions.contains('maintenance.read') ||
                profile.permissions.contains('maintenance.manage'));
        final canMovements = profile != null &&
            profile.permissions.any(
              (permission) =>
                  permission == 'movements.read_all' ||
                  permission == 'movements.read_own' ||
                  permission == 'movements.create',
            );

        final destinations = <({
          String label,
          IconData icon,
          IconData selectedIcon,
          VoidCallback? onTap,
        })>[
          if (canTrips)
            (
              label: 'Viajes',
              icon: Icons.alt_route_outlined,
              selectedIcon: Icons.alt_route,
              onTap: () => Navigator.of(context).push<void>(
                MaterialPageRoute(builder: (_) => TripScreen(auth: cubit)),
              ),
            ),
          if (canVehicles)
            (
              label: 'Vehículos',
              icon: Icons.local_shipping_outlined,
              selectedIcon: Icons.local_shipping,
              onTap: () => Navigator.of(context).push<void>(
                MaterialPageRoute(builder: (_) => VehicleScreen(cubit: cubit)),
              ),
            ),
          if (canMovements)
            (
              label: 'Finanzas',
              icon: Icons.account_balance_wallet_outlined,
              selectedIcon: Icons.account_balance_wallet,
              onTap: () => Navigator.of(context).push<void>(
                MaterialPageRoute(builder: (_) => MovementScreen(auth: cubit)),
              ),
            ),
          if (canMaintenance)
            (
              label: 'Fallas',
              icon: Icons.report_problem_outlined,
              selectedIcon: Icons.report_problem,
              onTap: () => Navigator.of(context).push<void>(
                MaterialPageRoute(
                  builder: (_) => FaultReportScreen(auth: cubit),
                ),
              ),
            ),
          (
            label: 'Sync',
            icon: Icons.sync_outlined,
            selectedIcon: Icons.sync,
            onTap: () => Navigator.of(context).push<void>(
              MaterialPageRoute(builder: (_) => SyncScreen(cubit: cubit)),
            ),
          ),
          (
            label: 'Perfil',
            icon: Icons.person_outline,
            selectedIcon: Icons.person,
            onTap: null,
          ),
        ];

        final Widget content = switch (state.phase) {
              AuthPhase.loading => const Center(
                child: CircularProgressIndicator(),
              ),
              AuthPhase.signedOut => _CredentialsForm(
                cubit: cubit,
                state: state,
              ),
              AuthPhase.offlineLocked => Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(
                    'Acceso sin conexión',
                    style: Theme.of(context).textTheme.headlineSmall,
                  ),
                  const SizedBox(height: 12),
                  const Text(
                    'Confirma tu identidad con el bloqueo de tu dispositivo.',
                  ),
                  if (state.error != null) _Notice(state.error!),
                  const SizedBox(height: 20),
                  FilledButton(
                    onPressed: state.busy ? null : cubit.unlock,
                    child: const Text('Desbloquear'),
                  ),
                  TextButton(
                    onPressed: state.busy ? null : cubit.restore,
                    child: const Text('Reintentar conexión'),
                  ),
                  TextButton(
                    onPressed: state.busy ? null : cubit.logout,
                    child: const Text('Cerrar sesión'),
                  ),
                ],
              ),
              AuthPhase.online || AuthPhase.offline => Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    mainAxisAlignment: MainAxisAlignment.spaceBetween,
                    children: [
                      Text(
                        'Mi perfil',
                        style: Theme.of(context).textTheme.headlineSmall,
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 10,
                          vertical: 4,
                        ),
                        decoration: BoxDecoration(
                          color: state.phase == AuthPhase.online
                              ? Theme.of(context).colorScheme.primaryContainer
                              : Theme.of(context).colorScheme.error.withValues(alpha: 0.12),
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Row(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Icon(
                              state.phase == AuthPhase.online
                                  ? Icons.cloud_done_outlined
                                  : Icons.cloud_off_outlined,
                              size: 14,
                              color: state.phase == AuthPhase.online
                                  ? Theme.of(context).colorScheme.onPrimaryContainer
                                  : Theme.of(context).colorScheme.error,
                            ),
                            const SizedBox(width: 5),
                            Text(
                              state.phase == AuthPhase.online
                                  ? 'En línea'
                                  : 'Sin conexión',
                              style: TextStyle(
                                fontSize: 12,
                                fontWeight: FontWeight.w600,
                                color: state.phase == AuthPhase.online
                                    ? Theme.of(context).colorScheme.onPrimaryContainer
                                    : Theme.of(context).colorScheme.error,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  if (state.phase == AuthPhase.offline)
                    const _Notice(
                      'Sin conexión. Se muestran los últimos datos guardados.',
                    ),
                  if (profile != null) ...[
                    const SizedBox(height: 16),
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                CircleAvatar(
                                  radius: 22,
                                  backgroundColor:
                                      Theme.of(context).colorScheme.primary,
                                  foregroundColor:
                                      Theme.of(context).colorScheme.onPrimary,
                                  child: Text(
                                    profile.name.trim().isNotEmpty
                                        ? profile.name
                                            .trim()
                                            .split(RegExp(r'\s+'))
                                            .take(2)
                                            .map((p) => p[0].toUpperCase())
                                            .join()
                                        : 'US',
                                    style: const TextStyle(
                                      fontWeight: FontWeight.w700,
                                      fontSize: 15,
                                    ),
                                  ),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        profile.name,
                                        style: Theme.of(context)
                                            .textTheme
                                            .titleMedium,
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        profile.email,
                                        style: Theme.of(context)
                                            .textTheme
                                            .bodySmall,
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                            const Padding(
                              padding: EdgeInsets.symmetric(vertical: 12),
                              child: Divider(),
                            ),
                            Row(
                              children: [
                                Icon(
                                  Icons.business_outlined,
                                  size: 16,
                                  color: Theme.of(context)
                                      .colorScheme
                                      .onSurfaceVariant,
                                ),
                                const SizedBox(width: 8),
                                Expanded(
                                  child: Text(
                                    profile.company,
                                    style: const TextStyle(
                                      fontSize: 13,
                                      fontWeight: FontWeight.w500,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            if (profile.roles.isNotEmpty) ...[
                              const SizedBox(height: 10),
                              Wrap(
                                spacing: 6,
                                runSpacing: 6,
                                children: [
                                  for (final role in profile.roles)
                                    Container(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: 8,
                                        vertical: 3,
                                      ),
                                      decoration: BoxDecoration(
                                        color: Theme.of(context)
                                            .colorScheme
                                            .secondary,
                                        borderRadius: BorderRadius.circular(6),
                                      ),
                                      child: Text(
                                        role,
                                        style: const TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ),
                                ],
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                  ],
                  if (state.error != null) _Notice(state.error!),
                  const SizedBox(height: 12),
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(14),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Apariencia',
                            style: Theme.of(context).textTheme.bodySmall
                                ?.copyWith(fontWeight: FontWeight.w600),
                          ),
                          const SizedBox(height: 10),
                          ValueListenableBuilder<ThemeMode>(
                            valueListenable: appThemeMode,
                            builder: (context, mode, _) =>
                                SizedBox(
                                  width: double.infinity,
                                  child: SegmentedButton<ThemeMode>(
                                    showSelectedIcon: false,
                                    segments: const [
                                      ButtonSegment<ThemeMode>(
                                        value: ThemeMode.system,
                                        icon: Icon(
                                          Icons.brightness_auto_outlined,
                                          size: 16,
                                        ),
                                        label: Text('Sistema'),
                                      ),
                                      ButtonSegment<ThemeMode>(
                                        value: ThemeMode.light,
                                        icon: Icon(
                                          Icons.light_mode_outlined,
                                          size: 16,
                                        ),
                                        label: Text('Claro'),
                                      ),
                                      ButtonSegment<ThemeMode>(
                                        value: ThemeMode.dark,
                                        icon: Icon(
                                          Icons.dark_mode_outlined,
                                          size: 16,
                                        ),
                                        label: Text('Oscuro'),
                                      ),
                                    ],
                                    selected: {mode},
                                    onSelectionChanged: (selection) {
                                      unawaited(
                                        setAppThemeMode(selection.first),
                                      );
                                    },
                                  ),
                                ),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  if (state.phase == AuthPhase.offline) ...[
                    OutlinedButton.icon(
                      onPressed: state.busy ? null : cubit.restore,
                      icon: const Icon(Icons.refresh, size: 18),
                      label: const Text('Reintentar conexión'),
                    ),
                    const SizedBox(height: 8),
                  ],
                  if (canTrips) ...[
                    OutlinedButton.icon(
                      onPressed: state.busy
                          ? null
                          : () {
                              Navigator.of(context).push<void>(
                                MaterialPageRoute(
                                  builder: (_) => TripScreen(auth: cubit),
                                ),
                              );
                            },
                      icon: const Icon(Icons.alt_route_outlined, size: 18),
                      label: const Text('Salidas y viajes'),
                    ),
                    const SizedBox(height: 8),
                  ],
                  if (canVehicles) ...[
                    OutlinedButton.icon(
                      onPressed: state.busy
                          ? null
                          : () {
                              Navigator.of(context).push<void>(
                                MaterialPageRoute(
                                  builder: (_) => VehicleScreen(cubit: cubit),
                                ),
                              );
                            },
                      icon: const Icon(Icons.local_shipping_outlined, size: 18),
                      label: const Text('Consultar vehículos'),
                    ),
                    const SizedBox(height: 8),
                  ],
                  if (canMovements) ...[
                    OutlinedButton.icon(
                      onPressed: state.busy
                          ? null
                          : () {
                              Navigator.of(context).push<void>(
                                MaterialPageRoute(
                                  builder: (_) => MovementScreen(auth: cubit),
                                ),
                              );
                            },
                      icon: const Icon(
                        Icons.account_balance_wallet_outlined,
                        size: 18,
                      ),
                      label: const Text('Finanzas'),
                    ),
                    const SizedBox(height: 8),
                  ],
                  if (canMaintenance) ...[
                    OutlinedButton.icon(
                      onPressed: state.busy
                          ? null
                          : () {
                              Navigator.of(context).push<void>(
                                MaterialPageRoute(
                                  builder: (_) =>
                                      FaultReportScreen(auth: cubit),
                                ),
                              );
                            },
                      icon: const Icon(Icons.report_problem_outlined, size: 18),
                      label: const Text('Reportar falla / avería'),
                    ),
                    const SizedBox(height: 8),
                  ],
                  OutlinedButton.icon(
                    onPressed: state.busy
                        ? null
                        : () {
                            Navigator.of(context).push<void>(
                              MaterialPageRoute(
                                builder: (_) => SyncScreen(cubit: cubit),
                              ),
                            );
                          },
                    icon: const Icon(Icons.sync_outlined, size: 18),
                    label: const Text('Estado de sincronización'),
                  ),
                  const SizedBox(height: 14),
                  FilledButton.tonalIcon(
                    onPressed: state.busy ? null : cubit.logout,
                    icon: const Icon(Icons.logout, size: 18),
                    label: const Text('Cerrar sesión'),
                  ),
                ],
              ),
            };
        final body = state.phase == AuthPhase.loading
            ? content
            : Center(
                child: SingleChildScrollView(
                  padding: const EdgeInsets.all(24),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(maxWidth: 420),
                    child: content,
                  ),
                ),
              );

        return Scaffold(
          appBar: AppBar(
            title: Image.asset(
              isDark
                  ? 'assets/brand/goliat-dark.jpg'
                  : 'assets/brand/goliat-light.jpg',
              height: 24,
              fit: BoxFit.contain,
              semanticLabel: 'GOLIAT',
            ),
          ),
          body: SafeArea(child: body),
          bottomNavigationBar: signedIn && destinations.length >= 2
              ? NavigationBar(
                  selectedIndex: destinations.length - 1,
                  onDestinationSelected: (index) {
                    if (state.busy) return;
                    destinations[index].onTap?.call();
                  },
                  destinations: [
                    for (final item in destinations)
                      NavigationDestination(
                        icon: Icon(item.icon),
                        selectedIcon: Icon(item.selectedIcon),
                        label: item.label,
                      ),
                  ],
                )
              : null,
        );
      },
    );
  }
}

class _CredentialsForm extends StatefulWidget {
  const _CredentialsForm({required this.cubit, required this.state});

  final AuthCubit cubit;
  final AuthState state;

  @override
  State<_CredentialsForm> createState() => _CredentialsFormState();
}

class _CredentialsFormState extends State<_CredentialsForm> {
  final _form = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_form.currentState!.validate()) return;
    final password = _password.text;
    _password.clear();
    await widget.cubit.login(_email.text, password);
  }

  @override
  Widget build(BuildContext context) {
    final busy = widget.state.busy;
    final error = widget.state.error;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Card(
      margin: EdgeInsets.zero,
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: AutofillGroup(
          child: Form(
            key: _form,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Center(
                  child: ClipRRect(
                    borderRadius: BorderRadius.circular(8),
                    child: Image.asset(
                      isDark ? 'assets/brand/goliat-dark.jpg' : 'assets/brand/goliat-light.jpg',
                      height: 36,
                      fit: BoxFit.contain,
                      semanticLabel: 'GOLIAT',
                    ),
                  ),
                ),
                const SizedBox(height: 16),
                Text(
                  'Iniciar sesión',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.headlineSmall?.copyWith(
                    fontWeight: FontWeight.w700,
                  ),
                ),
                if (error != null) _Notice(error),
                const SizedBox(height: 20),
                TextFormField(
                  controller: _email,
                  enabled: !busy,
                  keyboardType: TextInputType.emailAddress,
                  autofillHints: const [AutofillHints.username],
                  decoration: const InputDecoration(
                    labelText: 'Correo electrónico',
                    prefixIcon: Icon(Icons.email_outlined),
                  ),
                  validator: (value) => (value ?? '').trim().contains('@')
                      ? null
                      : 'Ingresa un correo válido.',
                ),
                const SizedBox(height: 14),
                TextFormField(
                  controller: _password,
                  enabled: !busy,
                  obscureText: true,
                  autofillHints: const [AutofillHints.password],
                  decoration: const InputDecoration(
                    labelText: 'Contraseña',
                    prefixIcon: Icon(Icons.lock_outline),
                  ),
                  validator: (value) {
                    final length = (value ?? '').length;
                    return length == 0 || length > 128
                        ? 'Verifica la longitud de la contraseña.'
                        : null;
                  },
                ),
                const SizedBox(height: 20),
                FilledButton(
                  onPressed: busy ? null : _submit,
                  child: Text(busy ? 'Procesando…' : 'Entrar'),
                ),
                const _Notice(
                  'Si olvidaste tu contraseña, contacta al administrador de tu empresa.',
                ),
                if (widget.state.canRetry)
                  TextButton(
                    onPressed: busy ? null : widget.cubit.restore,
                    child: const Text('Verificar sesión guardada'),
                  ),
                if (widget.state.canRetry)
                  TextButton(
                    onPressed: busy ? null : widget.cubit.logout,
                    child: const Text('Eliminar sesión guardada'),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _Notice extends StatelessWidget {
  const _Notice(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Semantics(
    liveRegion: true,
    child: Padding(padding: const EdgeInsets.only(top: 14), child: Text(text)),
  );
}
