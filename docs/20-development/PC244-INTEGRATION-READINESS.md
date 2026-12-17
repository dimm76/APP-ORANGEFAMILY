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
