# TASK-001 — Inicializar monorepo

Estado: en validación

Dependencias: —

## Entregables

- Workspaces npm para API Express/TypeScript, administración React/Vite/Tailwind y paquetes compartidos. La configuración de shadcn prepara los alias para incorporar componentes en las tareas de interfaz.
- Aplicación Flutter para Android con pantalla inicial y prueba de widget.
- PostgreSQL 17.12 en Docker Compose con volumen persistente, puerto local y comprobación de arranque. Los valores de `.env.example` son de desarrollo.
- `GET /api/v1/health` y `GET /api/v1/openapi.json`, con pruebas HTTP y validación del contrato OpenAPI 3.1.
- Flujos de GitHub Actions para Node/PostgreSQL y Android. Los requisitos y comandos están en el [README](../../README.md).

## Validación local

| Validación | Resultado |
|---|---|
| `npm ci --offline --no-audit` | Instalación desde el lockfile en copia limpia con el caché local de npm. |
| `npm run lint`, `npm run typecheck`, `npm run build` | Correctos para API y web. |
| `npm test` | Pasaron las dos pruebas HTTP de health y OpenAPI. |
| `flutter pub get --enforce-lockfile` y `flutter analyze` | Correctos en copia limpia. |
| `flutter test --no-pub` | Pasó la prueba de pantalla inicial. |
| `flutter build apk --debug --no-pub` | Compiló en copia limpia. |
| Arranque en Android 12 físico | ADB instaló y abrió el APK. ARTEMIS confirmó el título «Gestión de Transporte» y el mensaje «Entorno de desarrollo» en la jerarquía visible. |
| Compose y flujos de CI | YAML validado localmente. Pendientes el arranque del contenedor PostgreSQL y la ejecución de GitHub Actions. |

El entorno local carece de Docker. El flujo Node incluye un arranque de Compose y una consulta `SELECT 1` para verificar PostgreSQL en CI. El cierre de TASK-001 requiere esa comprobación y ambos flujos en verde. TASK-002 incorpora Prisma, el esquema de tenencia y las pruebas de aislamiento.
