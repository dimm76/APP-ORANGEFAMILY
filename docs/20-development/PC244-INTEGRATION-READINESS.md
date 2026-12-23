# PC244 — Preparación de integración

El propietario autorizó cerrar el desarrollo con reservas. El paso 22 está aprobado. Siguen pendientes el recorrido completo de recuperación desde Chrome y regreso a Android, la prueba física de subida con corte, reanudación y deduplicación, y el aprovisionamiento y la comprobación operativa de D10. Los criterios correspondientes de los pasos 19, 23 y 24 conservan su estado parcial. El paso 25 queda fuera de esta preparación.

## Git y alcance

HEAD de PC244 y main remoto consultado coinciden en `beb0271fa98922653d95d520b4c46f1d068ee174`. Todos los cambios PC244 son locales. El checkout principal local está en `d4d4ea8`, un commit de auditorías por delante y siete commits por detrás de origin/main. Su commit modifica tres documentos de auditoría sin solapamiento con PC244. También contiene archivos sin seguimiento. Mantener ese checkout y su commit. Al autorizar la integración, usar una base actualizada de origin/main en un espacio limpio y comprobar otra vez la ascendencia y los checks. La divergencia del main local impide un fast-forward directo sobre ese checkout.

Verificados los nueve SHA-256 del prototipo y el del lockfile fijados en la spec. Las evidencias de navegador, las APK de laboratorio, las sesiones y la base desechable se conservan como artefactos locales. El inventario excluye .agent-runtime, dist y salidas Gradle. La herramienta bloqueó retirar la salida regenerable dist. Sigue ignorada.

## Verificación

- Node 24.18.0 y PostgreSQL local: 17 de 18 en la primera ejecución. El caso de rollback se omitió por falta de PC244_ROLLBACK_BACKEND y pasó al ejecutarlo con el backend base. En conjunto, 18 de 18 casos cubiertos. Incluye convivencia of_session y Better Auth y conservación del UUID y el contrato /api/auth/me.
- JVM Android: 29 de 29 tras forzar la ejecución. Compilación debug superada. El artefacto debug queda fuera del paquete de integración.
- Build React superado con aviso de tamaño de chunk. ESLint dirigido superado. ESLint global frente a beb0271 con las mismas exclusiones: 266 errores y 4 avisos en la base, 239 errores y 4 avisos en PC244, cero diagnósticos nuevos y 27 retirados.
- Control de alcance y git diff --check superados. Git avisó sobre conversiones LF/CRLF.

## Backend, migraciones y reversión

Instalar con el lockfile de backend, que fija better-auth 1.7.30. Verificar con Node 22 en el gate remoto. Provisionar BETTER_AUTH_URL y BETTER_AUTH_SECRET y una TOTP_ENCRYPTION_KEY estable e independiente, de 32 bytes aleatorios en base64url sin relleno. Custodiar y respaldar la clave TOTP separadamente de PostgreSQL. Revisar cookies seguras y la frontera del proxy, conservando AUTH_TRUST_LOCAL_PROXY desactivado salvo configuración justificada. Verificar SMTP y URL pública para recuperación web. Si hay semillas v1, aplicar el procedimiento explícito de recifrado del ADR TOTP bajo autorización operativa.

Revisar el catálogo y el registro de migraciones del destino antes de aplicar esta secuencia creciente. Ensayarla con una copia desechable antes de cualquier intervención autorizada.

1. `20261213200000_better_auth_web_sessions.sql`
2. `20261214090000_keep_current_web_session_on_password_change.sql`
3. `20261214100000_auth_request_limits.sql`
4. `20261214110000_android_session_refresh_credentials.sql`
5. `20261214120000_auth_session_usage_observation.sql`
6. `20261214130000_auth_totp.sql`
7. `20261214140000_auth_totp_recovery_codes.sql`
8. `20261214150000_owner_totp_emergency_recovery.sql`
9. `20261214160000_preserve_owner_totp_continuation.sql`
10. `20261214170000_owner_assisted_recovery_authorization.sql`

Conservar el esquema aditivo, los triggers TOTP, los consumos y las revocaciones al revertir el backend. El SHA base ensayado admite of_session legítimas y mantiene el bloqueo de nuevos accesos sin TOTP para cuentas protegidas. La vuelta al motor anterior puede requerir un nuevo acceso web. Para completar recuperaciones D09 o D10 en curso, restaurar una versión compatible. Evitar una revisión intermedia que solo entienda semillas v1 sin un procedimiento de recifrado validado. La APK 1.8.3 conserva la compatibilidad HTTP heredada para sesiones válidas. Las nuevas autenticaciones en cuentas con TOTP requieren un cliente compatible. La actualización física de la instalación personal 1.8.3 queda sin probar.

## Android y publicación futura

Candidato previsto: versionCode 16, versionName 1.9.0 propuesto por el alcance funcional, a reconfirmar contra la última versión publicada antes del bump. La referencia local de 1.8.3 es el commit 300e4c6, código 15.

1. Tras la revisión remota y la autorización correspondiente, construir la APK de prueba firmada con el identificador com.orangefamily.photossync, la firma de release existente y la numeración vigente. Validar una actualización autorizada sobre la instalación de referencia conservando datos y sesión. Obtener la aprobación física.
2. Solo después, aprobar el bump y construir el binario definitivo mediante clean assembleRelease desde el SHA exacto de main. Verificar paquete, versión, certificado y SHA-256. Ejecutar el smoke de instalación o recorrido de actualización correspondiente y conservar exactamente el binario probado.
3. Con autorización de publicación, transferir el binario, servirlo por HTTPS y comprobar que coinciden los SHA-256 local, temporal, en el servidor y de la descarga HTTPS. Registrar la versión mediante el mecanismo autorizado de application_releases y validar la detección de actualización y el registro de auditoría.

La variante com.orangefamily.photossync.pc244test queda exclusivamente para laboratorio. El flujo oficial es [ANDROID_RELEASE_WORKFLOW.md](../40-features/orange-photos/ANDROID_RELEASE_WORKFLOW.md).

## Operaciones Git pendientes de autorización

Preparar el stage con la lista exacta de abajo y revisarlo. Crear el commit de PC244 y publicar la rama. Completar revisión remota antes de autorizar una integración fast-forward en origin/main o decidir cómo proceder si main avanza. Las operaciones de entrega Git, migración y release requieren sus autorizaciones respectivas.

## Inventario exacto

- Modificado `backend/.env.example`
- Modificado `backend/app.js`
- Modificado `backend/package-lock.json`
- Modificado `backend/package.json`
- Modificado `backend/src/auth.js`
- Modificado `mobile/orange-photos-sync-agent/app/build.gradle.kts`
- Modificado `mobile/orange-photos-sync-agent/app/src/main/java/com/orangefamily/photossync/MainActivity.kt`
- Modificado `mobile/orange-photos-sync-agent/app/src/main/java/com/orangefamily/photossync/auth/AuthController.kt`
- Modificado `mobile/orange-photos-sync-agent/app/src/main/java/com/orangefamily/photossync/auth/OrangeFamilyAuthApi.kt`
- Modificado `mobile/orange-photos-sync-agent/app/src/main/java/com/orangefamily/photossync/auth/SecureSessionStore.kt`
- Modificado `mobile/orange-photos-sync-agent/app/src/main/java/com/orangefamily/photossync/sync/OrangePhotosSyncWorker.kt`
- Modificado `mobile/orange-photos-sync-agent/app/src/main/java/com/orangefamily/photossync/ui/LoginScreen.kt`
- Modificado `mobile/orange-photos-sync-agent/app/src/main/res/values/strings.xml`
- Modificado `src/App.jsx`
- Modificado `src/app/AuthActionPage.jsx`
- Modificado `src/app/AuthGate.jsx`
- Modificado `src/app/LoginPage.jsx`
- Modificado `src/app/app-login.css`
- Modificado `src/features/settings/FamilyMembersPage.jsx`
- Modificado `src/features/settings/SettingsSidebar.jsx`
- Modificado `src/features/settings/familyMembersApi.js`
- Modificado `src/shared/api/authApi.js`
- Nuevo `backend/scripts/owner-assisted-recovery.cjs`
- Nuevo `backend/scripts/reencrypt-totp.cjs`
- Nuevo `backend/src/betterAuth/androidSessions.cjs`
- Nuevo `backend/src/betterAuth/ownerTotpRecovery.cjs`
- Nuevo `backend/src/betterAuth/requestLimits.cjs`
- Nuevo `backend/src/betterAuth/sessionDevices.cjs`
- Nuevo `backend/src/betterAuth/totp.cjs`
- Nuevo `backend/src/betterAuth/totpRoutes.cjs`
- Nuevo `backend/src/betterAuth/webSessions.cjs`
- Nuevo `backend/test/betterAuthStep01.test.js`
- Nuevo `docs/20-development/PC244-ANDROID-SESSION-USAGE.md`
- Nuevo `docs/20-development/PC244-IMPLEMENTATION-LESSONS.md`
- Nuevo `docs/20-development/PC244-INTEGRATION-READINESS.md`
- Nuevo `docs/20-development/PLAN-BETTER-AUTH-PC244.md`
- Nuevo `docs/30-database/migration/20261213200000_better_auth_web_sessions.sql`
- Nuevo `docs/30-database/migration/20261214090000_keep_current_web_session_on_password_change.sql`
- Nuevo `docs/30-database/migration/20261214100000_auth_request_limits.sql`
- Nuevo `docs/30-database/migration/20261214110000_android_session_refresh_credentials.sql`
- Nuevo `docs/30-database/migration/20261214120000_auth_session_usage_observation.sql`
- Nuevo `docs/30-database/migration/20261214130000_auth_totp.sql`
- Nuevo `docs/30-database/migration/20261214140000_auth_totp_recovery_codes.sql`
- Nuevo `docs/30-database/migration/20261214150000_owner_totp_emergency_recovery.sql`
- Nuevo `docs/30-database/migration/20261214160000_preserve_owner_totp_continuation.sql`
- Nuevo `docs/30-database/migration/20261214170000_owner_assisted_recovery_authorization.sql`
- Nuevo `docs/40-features/SPEC-BETTER-AUTH-PC244.md`
- Nuevo `docs/decisions/PC244-android-renewable-session-contract.md`
- Nuevo `docs/decisions/PC244-auth-request-limit-storage.md`
- Nuevo `docs/decisions/PC244-better-auth-web-session-boundary.md`
- Nuevo `docs/decisions/PC244-d08-transaction-scoped-session-retention.md`
- Nuevo `docs/decisions/PC244-d10-assisted-owner-recovery.md`
- Nuevo `docs/decisions/PC244-totp-gate-and-recovery.md`
- Nuevo `mobile/orange-photos-sync-agent/app/src/main/java/com/orangefamily/photossync/auth/AndroidSessionRestorer.kt`
- Nuevo `src/app/OwnerEmergencyForm.jsx`
- Nuevo `src/features/settings/AccountSecurityPage.jsx`
- Nuevo `src/features/settings/MemberTotpReset.jsx`
- Nuevo `src/features/settings/SessionsPage.jsx`
- Nuevo `src/features/settings/TotpPanel.jsx`
- Nuevo `src/features/settings/sessions.css`

## Revisión final previa a integración del PR #3

GitHub confirmó Verify en SUCCESS para la cabeza bf4cb3b337d5679c7859e1b0df171e1a83c2ae66 sobre main beb0271fa98922653d95d520b4c46f1d068ee174. El PR sigue borrador y sin conflictos. El commit adicional modifica solo scripts/ai/verify.mjs, fuera del inventario original ya publicado con autorización específica. Las pruebas y compilación Android pasaron en CI. El backend quedó en PASS_WITH_BASELINE. [PR #3](https://github.com/dimm76/APP-ORANGEFAMILY/pull/3) · [Verify](https://github.com/dimm76/APP-ORANGEFAMILY/actions/runs/50069599064/attempts/2)

### Evidencia visual

El propietario aprobó el paso 22 el 14 de diciembre de 2026 con PC244-revision-visual.html, V01–V07, D09/D10, divergencias y los cuatro anchos. El cambio posterior del gate no cambia la UI. La revisión del PR puede registrar esta aprobación y enlazar un artefacto con acceso autorizado, declarando base, SHA revisado, alcance y aprobador. El Verify vigente no ingiere comentarios, descripciones ni adjuntos del PR. Para EVIDENCE_VERIFIED necesita un Task Contract suministrado por HARNESS_TASK_CONTRACT con performed y los cinco campos artifact, base, target, scope y confirmed_by, ligados al objetivo real de ejecución. En Actions es el commit de prueba del PR, no automáticamente su head. Vincular la aprobación al PR no cambia por sí solo PENDING_VISUAL. No repetir capturas. [Registro técnico](PC244-IMPLEMENTATION-LESSONS.md)

### Condición de integración y secuencia operativa

1. Autorizar primero la preparación productiva y la ventana de activación. Conservar el SHA productivo anterior y preparar rollback de frontend y backend. Validar respaldo y restauración en una copia desechable y cotejar el catálogo y registro de migraciones. Verificar compatibilidad de las diez migraciones con la revisión actualmente desplegada durante la ventana de transición.
2. Preparar los valores en el gestor de secretos sin inyectarlos todavía en el servicio. Configurar BETTER_AUTH_URL como origen HTTPS público efectivo de frontend/API, sin sufijo /api. Preparar BETTER_AUTH_SECRET y la clave TOTP independiente y respaldada. Revisar cookies seguras y SMTP/sender/APP_PUBLIC_URL. El proceso nuevo usa el motor heredado si URL y secreto están ausentes. Si solo se carga uno, el inicio falla. Cargar solo TOTP_ENCRYPTION_KEY valida la clave sin activar Better Auth. Con las tres variables válidas, el siguiente arranque activa el motor web. Las rutas nuevas dependientes del motor no quedan operativas si se publica el frontend dejando Better Auth desactivado.
3. Aplicar manualmente las diez migraciones del inventario en orden creciente antes del arranque del backend PC244, con los controles de la guía productiva y autorización separada. Incluso con Better Auth desactivado, las rutas heredadas del código nuevo consultan columnas nuevas. Cargar el conjunto de configuración en backend/.env o en el origen efectivo de variables solo cuando esté autorizado el siguiente reinicio. No crear credenciales operativas D10 en esta fase.
4. Integrar exclusivamente tras aprobar el despliegue. Cualquier actualización de main dispara producción. El workflow actual actualiza la copia del VPS, reconstruye y publica frontend con rsync, instala dependencias Node, reinicia orangefamily-backend.service y comprueba systemd y /api/health local. No aplica SQL ni revierte automáticamente. Este orden expone temporalmente el frontend nuevo ante el backend anterior. Para exigir backend validado antes del frontend, autorizar y ensayar una secuencia de despliegue coordinada que cambie ese orden. Si se usa el workflow tal cual, aprobar una ventana controlada que cubra la publicación y verificar el servicio antes de reabrir el acceso normal. La salud solo prueba conectividad PostgreSQL, no la autenticación.
5. Con el backend y frontend desplegados, verificar HTTPS público, acceso Better Auth, recurso protegido, of_session y /api/auth/me desde el contrato 1.8.3, permisos, reset SMTP y revocación. Probar inicio nuevo con TOTP y respuesta de actualización de la APK antigua. Las sesiones heredadas legítimas permanecen mientras sean válidas y no se revoquen. Coordinar la activación de TOTP para usuarios de APK antiguas, ya que el nuevo login con TOTP exige APK compatible. Si fallan los controles, detener la activación o publicación Android y revertir conjuntamente frontend y backend.
6. La APK 1.9.0 puede publicarse después del backend. Sigue pendiente la actualización física firmada sobre una instalación real autorizada, conservando datos y sesión, antes del bump y registro según el workflow Android. No retirar of_session.

### Reversión y autorizaciones

Revertir mediante un cambio trazable a la versión compatible anterior que vuelva a desplegar ambos componentes. La guía permite una recuperación temporal administrativa del VPS bajo autorización de emergencia. Conservar migraciones aditivas, triggers, auditoría, consumos y revocaciones, especialmente el bloqueo TOTP y of_session revocadas. Verificar que la sesión heredada válida continúa y que las revocadas siguen sin acceso. Si existen continuaciones D09/D10, mantener o restaurar una versión que pueda completarlas. No restaurar una instantánea antigua de datos de autenticación sin preservar el estado de revocación.

El main local divergente no interviene. La ruta documentada exige fast-forward y el guard impide git push main a Codex. GitHub ofrece merge, squash y rebase; esas opciones no garantizan la publicación intacta del SHA aprobado como fast-forward. La vía compatible es escalar la publicación fast-forward al responsable humano que tenga asignado ese canal, desde una referencia limpia de origin/main y conforme a las políticas del repositorio. Si ese canal no existe, aprobar primero una ruta de integración separada con los mismos gates. No usar la API o el botón de merge como sustituto del guard. Antes de integrar hacen falta la revisión humana del PR, acordar cómo registrar el paso 22, autorizar preparación productiva y SQL, y autorizar explícitamente la actualización de main junto con el despliegue automático asociado. D10 y la APK conservan autorizaciones posteriores separadas.

[Workflow de producción](../../.github/workflows/deploy-production.yml) · [Guía productiva](../50-operations/PRODUCTION_DEPLOYMENT.md) · [Reglas Git](AI_AGENT_WORKFLOW.md) · [ADR D10](../decisions/PC244-d10-assisted-owner-recovery.md)

## Inspección productiva de solo lectura y ensayo aislado

### Verificado

- El VPS ejecuta main en beb0271. Nginx publica el frontend estático y reenvía /api/ a 127.0.0.1:4200. Node se ejecuta por systemd en orangefamily-backend.service, no por Plesk. El proceso real usa Node 22.22.1, la shell mostró npm 9.2.0 y el directorio de dependencias del backend existe. Better Auth aún no está instalado. El servicio está activo y la salud local confirmó PostgreSQL conectado.
- PostgreSQL productivo es 18.7. Las consultas de catálogo se hicieron en transacciones READ ONLY. Existen auth_users, auth_sessions y application_releases. No se encontraron better_auth_sessions, las columnas PC244 consultadas ni un registro de migraciones con nombres compatibles en el catálogo. Validar todas las precondiciones y registrar explícitamente cada aplicación autorizada sin inferir el historial únicamente por el nombre de las tablas.
- Systemd carga el archivo de entorno del backend. La configuración actual contiene los ajustes PostgreSQL y SMTP, puerto SMTP válido, remitente, APP_PUBLIC_URL con forma de origen HTTPS y cookies seguras habilitadas. BETTER_AUTH_URL, BETTER_AUTH_SECRET y TOTP_ENCRYPTION_KEY están ausentes o vacíos en el archivo y no aparecen inyectados en el proceso. Se comprobó presencia y formato sin mostrar valores.
- application_releases registra Orange Photos Android 1.8.3, versionCode 15, publicada el 28 de septiembre de 2026. HEAD sobre el binario HTTPS devolvió 200 y 8 881 974 bytes. No se descargó ni instaló el binario para verificar firma o actualización.
- El respaldo PostgreSQL más reciente localizado en los directorios inspeccionados es un pg_dump CUSTOM de orangefamily_app_prod del 5 de septiembre de 2026 a las 08:36:27 UTC. El catálogo del archivo contiene 289 entradas, incluidas 31 secciones de datos, auth_users, auth_sessions y application_releases. La lectura del catálogo no prueba integridad de todos los bloques, cobertura de ficheros multimedia ni restauración. No apareció un temporizador PostgreSQL de backup en la consulta de systemd. La existencia de respaldos externos más recientes queda por confirmar.
- La cadena de migraciones del repositorio, incluidas las diez PC244, se aplicó por orden sobre una base local desechable creada desde cero. Se verificaron la vista, tabla de sesiones, códigos y trigger TOTP tras restaurar un dump del laboratorio en otra base local. Tres regresiones contra la base del ensayo pasaron: TOTP en las tres vías, convivencia Better Auth/of_session y rollback con revocaciones persistentes. Se usaron exclusivamente datos sintéticos. Las migraciones son versionadas y varias crean objetos o columnas sin tolerar reejecución. Aplicar una vez según catálogo y registro, sin repetir automáticamente ante un fallo.

### Pendiente

- Verificar entrega SMTP y retorno por la URL pública con una cuenta autorizada durante el ensayo operativo. La inspección solo acreditó que existen los ajustes.
- Designar el gestor y responsables de custodia. Preparar allí la URL canónica y los dos secretos de manera independiente. Guardar la clave TOTP estable y su copia cifrada separada del respaldo PostgreSQL. Limitar acceso, verificar recuperación de la clave y no introducir secretos en Git, terminal, logs o chat. No se generaron ni instalaron valores productivos.
- D10 sigue sin aprovisionamiento ni comprobación operativa. Mantener el acceso administrativo excepcional deshabilitado. Las pruebas físicas de recuperación Android y sincronización permanecen pendientes. El cliente 1.8.3 puede usar of_session legítimas. Un inicio nuevo con TOTP activo requiere cliente compatible. No se acreditó actualización física de esa instalación.

### Bloqueante para producción y siguiente operación

1. Autorizar un respaldo fresco de PostgreSQL, su ubicación, cifrado, acceso y retención, y una restauración en un destino protegido sin conexiones salientes a servicios productivos. Confirmar cobertura, catalogar el dump, restaurarlo con parada al primer error, comprobar esquema y datos esperados y registrar duración y resultado. El dump productivo localizado no se restauró. El ensayo sintético no acredita su recuperación. Definir protección de objetos multimedia aparte.
2. Autorizar el ensayo operativo de catálogo y SQL sobre la copia protegida y el mecanismo de registro de las diez migraciones. Preparar inventario de precondiciones, orden, roles, locks, verificación posmigración y parada ante el primer error. Solo con respaldo aprobado, autorizar la aplicación productiva controlada antes de iniciar el backend PC244.
3. Resolver la secuencia de despliegue. El workflow de main publica frontend antes de instalar dependencias y reiniciar Node. Para garantizar backend primero hace falta autorizar un cambio separado en la orquestación o un traspaso de control a un despliegue coordinado que impida que el job automático publique prematuramente. Preparar dependencias y artefactos del SHA aprobado, inyectar el conjunto validado de variables al backend únicamente en la ventana aprobada, arrancarlo y comprobar salud y autenticación antes de publicar frontend. Conservar señal de salud, logs de systemd, comprobaciones funcionales y una ruta de reversión para ambos componentes.
4. Si hay que revertir, restaurar la pareja de código y frontend autorizada conservando el esquema aditivo, trigger TOTP y estados de revocación. Probar acceso heredado válido y rechazo de sesiones revocadas. Mantener una versión compatible para continuaciones D09/D10. Una restauración con datos de autenticación antiguos requiere reconciliar las revocaciones antes de reabrir el acceso.
5. Autorizar por separado integración, activación productiva y publicación Android. No se transfirió el dump productivo, ejecutó SQL de escritura, reinició servicio ni modificó configuración, main o APK en esta inspección.

## Fase 1 · Respaldo productivo y orden de despliegue

### Respaldo productivo bloqueado por custodia y destino de restauración

En el VPS se confirmaron pg_dump, pg_restore y GnuPG. Las ubicaciones existentes /var/backups/orangefamily y /home/ubuntu/orangefamily-db-backups tienen permisos 0700, con propietarios postgres y ubuntu respectivamente. No se identificó allí un receptor de cifrado verificado ni un respaldo cifrado que documente una custodia aprobada. El inventario de clústeres PostgreSQL del VPS solo mostró el clúster productivo. El laboratorio local anterior usó datos sintéticos y no está acreditado para recibir datos familiares. No se generó, transfirió ni restauró un dump nuevo. La fecha, tamaño, SHA-256 y destino definitivo del nuevo respaldo quedan pendientes.

Para ejecutar la operación hace falta designar y verificar por un canal independiente el receptor de cifrado para backups, con su clave privada custodiada fuera del VPS y una recuperación comprobada, y aprobar un PostgreSQL de restauración segregado, con almacenamiento cifrado, acceso temporal restringido, sin salida a servicios productivos y con política de borrado y retención. La ruta existente propiedad de postgres es candidata para guardar el cifrado tras confirmar que la custodia y retención la cubren. Una vez aprobados ambos recursos:

1. Usar una cuenta de backup de solo lectura con cobertura verificada del catálogo y los datos. Ejecutar pg_dump en formato CUSTOM con snapshot consistente y enviar su salida directamente al cifrador. Comprobar el resultado de ambos procesos, registrar fecha UTC, tamaño y SHA-256 del archivo cifrado y validar el catálogo en entorno protegido. No dejar una copia en claro en el VPS.
2. Restaurar en una base segregada vacía con parada ante el primer error. Comparar catálogo, tablas críticas y recuentos con la referencia tomada según el mismo snapshot. Registrar solo resultados agregados sin filas ni identificadores.
3. Eliminar las copias temporales en claro, si se necesitaron, dentro del almacén segregado y conforme al mecanismo de borrado aprobado. Conservar el cifrado, su integridad y el procedimiento de recuperación.

### Corrección aislada del workflow

Rama local codex/pc244-deploy-order, derivada de origin/main en beb0271. El archivo .github/workflows/deploy-production.yml es el único cambio funcional. Conserva npm ci y build de frontend, instala dependencias de backend, reinicia y verifica el servicio, y solo tras un health exitoso publica dist mediante rsync. La ruta de origen usa app_path para que el cambio de directorio a backend no altere el origen del build.

Pasaron la carga sintáctica YAML, la comparación de su estructura fuera del script de despliegue, bash -n en WSL para el paso y su bloque remoto, y git diff --check. El bloque remoto real se ejecutó con comandos simulados. Fallo de reinicio: sin publicación. Fallo de salud: sin publicación. Camino sano: build, dependencias backend, reinicio, estado, health y publicación en ese orden. El workflow queda local, sin stage ni commit. No se modificaron el PR #3 ni el servicio productivo. El health sigue comprobando disponibilidad de la API y conexión a base; siguen pendientes los smoke tests de autenticación y permisos en la ventana de activación.

### Custodia de Better Auth

Designar un gestor de secretos aprobado y responsables de generación, acceso, respaldo y restauración. Tras comprobar la custodia, generar BETTER_AUTH_SECRET y TOTP_ENCRYPTION_KEY de forma independiente con un generador criptográfico. Guardar TOTP_ENCRYPTION_KEY como 32 bytes aleatorios codificados en base64url sin relleno. Mantener el respaldo cifrado de la clave TOTP separado del dump y comprobar su recuperación en un entorno desechable. Restringir acceso a los operadores autorizados y al servicio, entregar secretos por el mecanismo aprobado sin imprimirlos y verificar solo presencia, formato e independencia. Mantener estable la clave TOTP al rotar el secreto de sesión. Cualquier rotación de la clave TOTP requiere conservar la clave anterior bajo custodia hasta validar el recifrado y la recuperación de los respaldos que la necesitan. No se generaron ni instalaron secretos productivos.

Siguen bloqueados la acreditación del respaldo productivo y la aplicación del orden nuevo hasta autorizar por separado su entrega. Quedan pendientes las migraciones, la activación del backend, sus smoke tests, la preparación operativa de D10 y las pruebas físicas Android previamente documentadas.

## Respaldo productivo cifrado y restauración comprobada

**PASS para captura y recuperación local.** El 17 de diciembre de 2026 a las 21:29:57 UTC, pg_dump generó un respaldo CUSTOM de PostgreSQL 18.7 mediante el rol existente del backend, no superusuario, con la conexión en solo lectura y snapshot consistente. El flujo pasó por GnuPG en el VPS con el receptor público temporal y viajó cifrado por SSH. No se creó un archivo de dump en claro en el VPS. El directorio temporal del receptor público se retiró al terminar. El SHA-256 calculado en el VPS coincidió con el calculado al recibirlo y tras la comprobación de restauración.

| Campo | Resultado |
| --- | --- |
| Ubicación | %LOCALAPPDATA%/OrangeFamily-PC244-Recovery, fuera de Git y de carpetas públicas o sincronizadas |
| Archivo | orangefamily-20261217T212957Z.pgdump.gpg |
| Tamaño cifrado | 17 779 420 bytes |
| SHA-256 | 76b1981eb9001059d835e0d8a64c88a3d6c873538ffd5d92fbb6c352db60a56b |
| Formato | PostgreSQL CUSTOM dentro de OpenPGP, con fichero SHA-256 adjunto |

La clave privada permanece exclusivamente en el ordenador, en una bóveda GnuPG bajo EFS con ACL limitada al propietario y SYSTEM y desbloqueo protegido por DPAPI. El archivo cifrado se guarda separado de la bóveda y bajo EFS. BitLocker no se pudo consultar con los permisos disponibles. Continúa el riesgo de pérdida física del único ordenador. Una copia redundante del binario cifrado o un mecanismo de recuperación independiente de la bóveda requieren definir un destino adicional autorizado.

El primer intento de restauración no abrió la clave debido al terminador de línea de la entrada de GnuPG. Se corrigió el paso local y el descifrado se transmitió directamente a pg_restore 18.4, sin guardar un dump descifrado. La restauración transaccional con parada ante errores se completó en un clúster nuevo bajo EFS, con autenticación SCRAM y escucha exclusiva en loopback. Las consultas agregadas comprobaron 30 tablas públicas, 70 claves foráneas validadas, las tablas críticas de identidad, sesiones, familiares y releases, cero sesiones huérfanas y el registro Android 1.8.3. Se omitió restaurar propietarios y ACL del dump en este ensayo aislado. Su revisión sigue siendo relevante al preparar una restauración de servicio.

**Limpieza parcial.** Ambos clústeres temporales están detenidos y sus archivos permanecen bajo EFS. El control de ejecución rechazó la eliminación recursiva. Quedan por retirar exclusivamente los directorios locales restore-20261217-212957 y restore-20261217-212957-retry dentro de la ubicación anterior. Conservar el archivo cifrado y su SHA-256.

**Procedimiento de recuperación.** Verificar el SHA-256. En una instancia PostgreSQL 18 privada y protegida, crear una base vacía. Abrir la bóveda mediante el usuario Windows autorizado y canalizar GnuPG a pg_restore con --exit-on-error y --single-transaction, comprobando la salida de ambos procesos. Para un ensayo sin roles productivos, especificar --no-owner y --no-privileges. Comprobar catálogo, restricciones, recuentos agregados y releases, y retirar la instancia de ensayo. Una restauración operativa requiere autorización, revisión de roles y conservación de revocaciones posteriores al snapshot. Este respaldo cubre PostgreSQL; el almacenamiento de objetos se protege por separado.

Antes de activar PC244 siguen pendientes la entrega del workflow corregido, el ensayo y autorización de la ventana y migraciones, la custodia de los secretos de Better Auth, el smoke funcional y las reservas operativas y físicas ya documentadas. No se escribió en PostgreSQL productivo ni se reinició ningún servicio productivo.

## Entrega del workflow y procedimiento de activación

El [PR independiente #4](https://github.com/dimm76/APP-ORANGEFAMILY/pull/4) propone únicamente el orden de despliegue. Su commit firmado es c33f9dfbcdb2967287a7139b67e985a7d508f63c. Se conservan las comprobaciones YAML, Bash y las tres simulaciones. El PR #3 de Better Auth queda separado. El propietario confirma que el respaldo cifrado del 17/12/2026, restaurado correctamente, tiene una segunda copia en Google Drive con SHA-256 coincidente. La copia de Drive no se inspeccionó en esta intervención. La recuperación de la clave privada si se pierde el ordenador queda como riesgo aceptado y pendiente. La clave permanece fuera de Drive y Git. Sigue pendiente retirar los dos clústeres temporales detenidos que el control de ejecución impidió eliminar.

1. **Entregar primero el workflow.** Obtener revisión y CI del PR #4. Confirmar que el candidato sobre origin/main contiene solo el cambio de workflow. Autorizar por separado su integración y el despliegue automático que desencadena: republicará la aplicación vigente con el orden corregido. Mantener el PR #3 fuera de main y las variables de activación ausentes del proceso durante ese primer despliegue. Comprobar el SHA y la salud de la versión vigente. Usar el canal de integración autorizado respetando el guard de main.
2. **Preparar la ventana PC244.** Actualizar la comparación del PR #3 contra el main que ya incluye el nuevo workflow y volver a verificar alcance, CI y revisión antes de autorizar su integración. Comprobar el SHA-256 del respaldo, acceso a la bóveda y evidencia de restauración. Si el respaldo ya no cubre el punto de recuperación acordado, generar y verificar uno fresco con el mismo procedimiento. Identificar el SHA estable para revertir, capturar el estado anterior del frontend y confirmar responsables, acceso, tiempos y criterios de parada.
3. **Preparar secretos.** Custodiar BETTER_AUTH_URL como origen HTTPS público, BETTER_AUTH_SECRET y TOTP_ENCRYPTION_KEY independientes. La clave TOTP debe ser de 32 bytes aleatorios codificados en base64url sin relleno, estable y con respaldo separado. Confirmar cookies seguras y SMTP, remitente y APP_PUBLIC_URL. Verificar solo presencia, formato e independencia. Inyectar los valores únicamente para el arranque autorizado de PC244.
4. **Aplicar SQL manualmente.** Con el entorno productivo y el respaldo verificados, cotejar catálogo, roles y precondiciones. Aplicar las diez migraciones del inventario en orden creciente con parada al primer error. Registrar cada archivo y su resultado. Verificar vista, tablas, columnas, permisos y trigger TOTP antes del arranque. Ante un fallo, detener la activación y revisar el estado real antes de reintentar.
5. **Activar el backend y publicar el frontend.** Autorizar la actualización acordada de main y observar el workflow. El workflow construye el frontend, instala dependencias Node, reinicia el backend y requiere systemd activo y /api/health en 200 antes del rsync. Si la salud falla, el frontend anterior se conserva, pero puede ser necesaria la reversión del backend. La salud no acredita autenticación. Si se exige aprobar los smoke tests funcionales antes del rsync, el workflow actual carece de esa pausa y se necesita una operación coordinada adicional.
6. **Validar y monitorizar.** En la ventana, verificar acceso web Better Auth, recurso protegido, UUID y permisos, rechazo 401/403, SMTP y recuperación con revocación, sesiones heredadas vigentes con el contrato of_session y /api/auth/me de 1.8.3, y rechazo de nuevos accesos sin TOTP cuando aplique. Vigilar systemd, logs, 5xx, errores de sesión y latencia sin registrar secretos. Mantener D10 sin aprovisionar y Android 1.9.0 fuera de esta operación.
7. **Revertir si falla el arranque, la publicación o un smoke crítico.** Restaurar la pareja frontend/backend de la revisión estable mediante la vía autorizada. Conservar las migraciones aditivas, el trigger TOTP y las revocaciones. Confirmar acceso con una sesión heredada válida y rechazo de las revocadas. Conservar una revisión compatible para continuaciones D09/D10. No restaurar un snapshot anterior como sustituto de una reversión de código sin reconciliar las revocaciones posteriores.

## Preparación sobre main f08aafca

El PR #4 ya está integrado. Su despliegue satisfactorio se registra como antecedente confirmado por el propietario. La activación de PC244 sigue pendiente. Se verificó localmente que el respaldo cifrado del 17/12/2026 mantiene el SHA-256 del cuadro anterior. Antes de intervenir, confirmar el punto de recuperación y generar un respaldo fresco verificado si la copia existente no cubre la ventana acordada.

Aplicar las diez migraciones en el orden numerado de este informe contra el destino confirmado, con parada al primer error, registro por archivo y verificación del catálogo. Preparar las dos claves independientes en el gestor aprobado e inyectar el conjunto completo de variables únicamente para el arranque autorizado. El workflow reinicia y verifica systemd y /api/health antes de rsync. No ejecuta smoke tests de autenticación ni introduce una pausa para aprobarlos antes de rsync. Mantener la ventana controlada hasta completar login, permisos, sesiones web y of_session, SMTP, TOTP y compatibilidad 1.8.3. Si falla un control crítico, revertir ambos componentes a la revisión estable, preservando esquema aditivo, controles TOTP y revocaciones.

Se conserva la aprobación visual del paso 22. PC244 sigue en curso hasta la activación y las comprobaciones productivas. D10 operativo, recuperación física completa desde Chrome y sincronización física Android siguen pendientes.
