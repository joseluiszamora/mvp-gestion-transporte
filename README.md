# MVP Gestión de Transporte

Monorepo de API REST, administración web y aplicación Android. La primera instalación prevista es Transportes Zamora SRL.

## Desarrollo local

Instala Node.js 24.18.0 con npm 11.16.0, Docker con Compose v2 y, para Android, Flutter 3.47.6 con Dart 3.13.5, JDK 17 y el SDK Android 36 y NDK 28.2.13676358. La plantilla Android usa Gradle 9.3.1 y AGP 9.1.0. Ejecuta `flutter doctor` para verificar el entorno Android.

Desde la raíz:

```bash
nvm use
npm ci
cp .env.example .env
docker compose --env-file .env -f infra/docker/compose.yaml up -d --wait
```

El archivo `.env.example` contiene valores de desarrollo local. PostgreSQL escucha en `127.0.0.1:5432` de forma predeterminada. Si el puerto ya está ocupado, cambia `POSTGRES_PORT` y el puerto de `DATABASE_URL` en `.env`.

Con una base dedicada de desarrollo, aplica el esquema y aprovisiona la empresa inicial.

```bash
npm run db:migrate -w @transporte/api
npm run db:seed -w @transporte/api
```

El seed local requiere `NODE_ENV=development` y la base `transporte_dev` en loopback. Crea el registro de la empresa inicial y sus catálogos de desarrollo. Se puede repetir y conserva los cambios hechos a los registros iniciales.

En terminales separadas:

```bash
npm run dev -w @transporte/api
npm run dev -w @transporte/admin
```

La web abre en `http://localhost:5173` y Vite envía `/api/v1` a la API local. Para iniciar sesión, aprovisiona el [administrador de desarrollo](docs/tasks/TASK-003.md#administrador-de-desarrollo). La API publica `GET http://127.0.0.1:3000/api/v1/health` y `GET http://127.0.0.1:3000/api/v1/openapi.json`. Health comprueba que el proceso HTTP responde. Un administrador puede abrir **Mi perfil → Contraseñas de usuarios** para cambiar la contraseña de una cuenta de su empresa. `GET /api/v1/ready` comprueba que la API puede consultar PostgreSQL y devuelve `503` si la base no está disponible.

Para habilitar las fotos y los adjuntos de vehículos, configura `FILE_STORAGE_DIR` en `.env` con una ruta absoluta privada y persistente. En web, abre un vehículo desde **Mi perfil → Vehículos**. Puedes adjuntar la foto desde el detalle y el archivo de un documento desde **Documentos**. [Volumen y restauración](docs/deployment.md#archivos-privados).

Para abrir Android en un teléfono autorizado o emulador:

```bash
cd apps/mobile
flutter pub get --enforce-lockfile
flutter devices
flutter run -d <id-del-dispositivo> --dart-define=API_BASE_URL=http://10.0.2.2:3000/api/v1
```

El ejemplo Android usa el alias del host en el emulador. Para un dispositivo físico, usa la URL HTTPS accesible desde él o la dirección del equipo en una red de desarrollo autorizada para un APK de depuración.

## Validaciones

En la raíz, ejecuta `npm run lint`, `npm run typecheck`, `npm test` y `npm run build`. La [guía de TASK-002](docs/tasks/TASK-002.md) explica cómo preparar la base aislada para verificar la tenencia. En `apps/mobile`, ejecuta `flutter analyze`, `flutter test` y `flutter build apk --debug`.

## Documentación

- [Producto](docs/product.md), [decisiones](docs/decisions.md) y [arquitectura](docs/architecture.md).
- [Modelo de datos](docs/data-model.md) y [contratos REST](docs/api/contracts.md).
- [Conexión y migraciones en Neon](docs/deployment.md#conexión-y-migraciones-en-neon).
- [Roadmap](docs/roadmap.md), [TASK-001](docs/tasks/TASK-001.md) y [estrategia de pruebas](docs/testing.md).
