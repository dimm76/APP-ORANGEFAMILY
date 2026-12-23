# PC244 · Almacenamiento y transiciones del segundo factor

## Decisión

El acceso común de Node conserva los UUID, contraseñas y permisos de `auth_users`. Comprueba TOTP o consume un código de respaldo antes de entregar una sesión web o una credencial Android. Una revisión protege el cierre de la autenticación si el factor cambia durante la petición. El trigger de PostgreSQL también impide insertar una sesión heredada nueva para una cuenta con TOTP cuando el backend anterior no acredita la verificación. Las sesiones preexistentes conservan su vigencia mientras no caduquen ni se revoquen.

### Clave de cifrado independiente

`TOTP_ENCRYPTION_KEY` es una clave de 32 bytes aleatorios codificada en base64url sin relleno. AES-256-GCM conserva un IV aleatorio por semilla. Los nuevos registros tienen prefijo `v2.`. Cuando Better Auth se configura, Node valida al arrancar el formato de la clave y su independencia de `BETTER_AUTH_SECRET`. Los códigos de respaldo mantienen su verificador y consumo atómico. La aplicación no toma el secreto de sesión como alternativa de decifrado.

- Provisionar y custodiar la clave en el gestor de secretos. Mantener una copia de seguridad cifrada, con acceso controlado, separada de la copia de PostgreSQL. Probar restauración en un entorno desechable y conservar las claves históricas solamente durante la retención de respaldos que las requieran.
- Para migrar formato v1 o rotar una clave v2, detener los escritores de autenticación y respaldar PostgreSQL antes de cambiar procesos. Configurar como `TOTP_ENCRYPTION_KEY` la clave nueva. Inyectar temporalmente `TOTP_LEGACY_ENCRYPTION_SECRET` para filas v1 o `TOTP_PREVIOUS_ENCRYPTION_KEY` para filas v2 cifradas con la clave anterior. Entregar esos valores por el entorno seguro del proceso, nunca por argumentos, repositorio o logs.
- Ejecutar `node scripts/reencrypt-totp.cjs` desde `backend` solo en el entorno autorizado. El proceso comprueba y recifra ambas columnas, activa y pendiente, dentro de una transacción. Si una fila falla, toda la operación se revierte. Volver a ejecutar sin las variables anteriores confirma que todas las semillas pueden abrirse con la nueva clave y que no hay filas pendientes de recifrar. Solo entonces levantar el backend y verificar una cuenta de prueba con TOTP y un código de respaldo. El arranque valida la configuración, y el recifrado comprueba la correspondencia con los datos.

### Continuación D09

El primer uso válido de la clave de emergencia la consume, conserva solo el hash de un identificador de continuación separado y revoca sesiones, renovaciones y códigos anteriores en la misma transacción. El navegador guarda ese identificador antes de enviar la petición y usa Web Locks para coordinar pestañas. El almacenamiento del navegador no recibe la clave de emergencia, contraseña ni semilla. Para reanudar, el mismo perfil de navegador presenta el identificador y la contraseña vigente, con el campo de clave de emergencia vacío. La presentación de una clave consumida se rechaza incluso con el identificador correcto. Ambas fases verifican usuario activo y autorizado y el plazo del servidor.

La ventana fija del servidor es de 24 horas desde el inicio. La continuación anterior a este cambio conserva su plazo original. Reintentar recupera la misma configuración pendiente sin extender el plazo ni emitir una sesión. El reset de contraseña preserva la continuación válida y mantiene la revocación global. Para reanudar se exige la contraseña nueva. Al confirmar, Node verifica el nuevo TOTP, borra la continuación, rota las credenciales de recuperación y devuelve los nuevos valores una sola vez. Si se pierde esa respuesta, el nuevo autenticador ya permite entrar con un código fresco y emitir otras credenciales desde Ajustes. Si se borra el almacenamiento del navegador o se agota el plazo antes de confirmar, sigue siendo necesaria la asistencia del paso 19, que permanece bloqueada a falta de procedimiento aprobado.

## Reversibilidad

El rollback técnico verificado utiliza el SHA base anterior a PC244 con el esquema y el trigger que exigen TOTP conservados. Ese backend sigue aceptando sesiones heredadas legítimas y rechaza nuevos accesos para cuentas con TOTP. Una revisión intermedia que espere el formato v1 no puede abrir semillas v2. Volver a ella requiere recifrado inverso diseñado y validado o restauración coordinada y comprobación de que ninguna revocación se pierde. Los consumos de credenciales de un solo uso y las revocaciones permanecen efectivos.
