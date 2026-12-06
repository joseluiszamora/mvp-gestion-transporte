import 'package:flutter_test/flutter_test.dart';
import 'package:gestion_transporte/features/movements/movement_screen.dart';

void main() {
  group('normalizeMovementAmount', () {
    test('mantiene exactitud decimal como string', () {
      expect(normalizeMovementAmount('15'), '15.00');
      expect(normalizeMovementAmount('0,5'), '0.50');
      expect(normalizeMovementAmount('999999999999.99'), '999999999999.99');
    });

    test('rechaza importes inválidos sin conversión flotante', () {
      for (final value in ['', '0', '0.00', '-1', '1.234', '01.00', '1e3']) {
        expect(normalizeMovementAmount(value), isNull, reason: value);
      }
    });
  });
}
