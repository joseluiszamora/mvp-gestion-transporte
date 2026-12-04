import 'package:flutter_test/flutter_test.dart';
import 'package:gestion_transporte/features/auth/auth_data.dart';

void main() {
  final access = OfflineAccess();
  const anchor = (boot: 12, elapsedMs: 1000);

  test('permite acceso hasta el límite de siete días en el mismo arranque', () {
    final limit = anchor.elapsedMs + const Duration(days: 7).inMilliseconds;
    expect(
      access.remaining(anchor, (boot: 12, elapsedMs: limit - 1)),
      const Duration(milliseconds: 1),
    );
    expect(
      access.remaining(anchor, (boot: 12, elapsedMs: limit)),
      Duration.zero,
    );
    expect(
      access.remaining(anchor, (boot: 12, elapsedMs: limit + 1)),
      Duration.zero,
    );
  });

  test('rechaza un reinicio, un retroceso o una lectura inexistente', () {
    expect(
      access.remaining(anchor, (boot: 13, elapsedMs: 1100)),
      Duration.zero,
    );
    expect(access.remaining(anchor, (boot: 12, elapsedMs: 999)), Duration.zero);
    expect(access.remaining(null, (boot: 12, elapsedMs: 1100)), Duration.zero);
    expect(access.remaining(anchor, null), Duration.zero);
  });
}
