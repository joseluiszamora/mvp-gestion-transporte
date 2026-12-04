# TASK-004 — Login web y móvil

Estado: validada en desarrollo

Dependencias: TASK-003

## Implementación

- La web ofrece login, perfil, restauración de sesión al abrir y cierre de sesión. El refresh vive en la cookie segura de la API. El access se usa en memoria para obtener el perfil. Web Locks serializa la rotación y el cierre entre pestañas en navegadores compatibles.
- Android ofrece login, perfil y cierre local. Para cambiar una contraseña, las pantallas de acceso indican contactar al administrador de la empresa. Conserva el refresh y el último perfil en el almacenamiento seguro, separados por URL de API.
- El desbloqueo sin conexión requiere haber validado antes la sesión con la API y confirmar el bloqueo del dispositivo. La ventana dura hasta siete días según el reloj monotónico del arranque actual. Reiniciar Android, detectar un reloj inconsistente o recibir un rechazo de sesión obliga a validar con la API antes de dar acceso. El acceso sin red muestra el perfil guardado.
- El cierre sin red elimina la sesión local y muestra cuando falta confirmar la revocación en el servidor.
- En el perfil web, el permiso `users.password.reset` habilita **Contraseñas de usuarios**. El administrador selecciona una cuenta y confirma la nueva contraseña. La API revoca sus sesiones en el servidor y registra el cambio. Un dispositivo que ya está sin conexión detecta la revocación al volver a validar su sesión con la API.

## Configuración

Para web, el proxy Vite dirige `/api/v1` a `http://127.0.0.1:3000` por defecto. `ADMIN_DEV_API_TARGET` permite indicar un destino local distinto. En despliegue se puede mantener API y web en el mismo origen con un proxy inverso. Si la API usa otro origen, configura `VITE_API_BASE_URL` al compilar y añade el origen web a `WEB_ALLOWED_ORIGINS`. La cookie `SameSite=Strict` exige que la web y la API pertenezcan al mismo sitio.

Android recibe `API_BASE_URL` con el prefijo `/api/v1` mediante `--dart-define`. El APK de release exige HTTPS. [Autenticación local en Flutter](https://pub.dev/packages/local_auth) y [almacenamiento seguro en Flutter](https://pub.dev/packages/flutter_secure_storage).

## Validación

- Chromium Headless con Playwright verificó login, credencial incorrecta, cookie segura, restauración simultánea en dos pestañas, perfil, permisos y cierre persistente al recargar.
- En un Android 12 físico (M2007J20CG) se verificaron el inicio de sesión, la restauración después de terminar el proceso, el bloqueo sin API, el desbloqueo con huella y la consulta del perfil guardado. Se usó ARTEMIS para observar la interfaz y ADB para las acciones del recorrido.
- Mientras Android estaba sin acceso a la API, el administrador cambió la contraseña de esa cuenta desde el panel. Al reconectar, Android rechazó la sesión anterior, permitió ingresar con la nueva contraseña y al cerrar sesión quedó en el formulario de acceso incluso después de reiniciar el proceso. PostgreSQL confirmó cero sesiones activas de esa cuenta de prueba.
- `flutter test --no-pub` pasó las tres pruebas. El límite de siete días, el cambio de arranque y el retroceso del reloj se comprobaron de forma automatizada con valores simulados. `flutter analyze --no-pub` y la compilación del APK de depuración también pasaron.
- La prueba se ejecutó en una copia aislada de PostgreSQL local con cuentas sintéticas. No se ejecutó contra Neon.
