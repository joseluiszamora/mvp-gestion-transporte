import 'package:flutter_test/flutter_test.dart';
import 'package:gestion_transporte/main.dart';

void main() {
  testWidgets('muestra la pantalla inicial de Gestión de Transporte', (
    tester,
  ) async {
    await tester.pumpWidget(const GestionTransporteApp());
    await tester.pumpAndSettle();

    expect(find.text('Gestión de Transporte'), findsOneWidget);
    expect(find.text('Entorno de desarrollo'), findsOneWidget);
  });
}
