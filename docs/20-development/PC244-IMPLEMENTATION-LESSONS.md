# PC244 · Lecciones del intento de implementación

## El bootstrap puede terminar y el proceso hijo seguir sin acceso al worktree

El bootstrap preparó la rama `agent/pc244-better-auth` en la base `beb0271fa98922653d95d520b4c46f1d068ee174`. En el proceso supervisado, hasta `git status --short --branch` falló antes de ejecutarse con `app runtime provisioning service is unavailable; refusing helper fallback`. Hubo fallos de aprovisionamiento en los cinco turnos, aun después de reintentar con PowerShell explícito y sin perfil. Desde la sesión directa, `git status` y `git rev-parse` sí funcionaron en el mismo worktree. El chequeo `codex --version` había pasado con la CLI 0.175.0. El [intento anterior de Harness](HARNESS-PHASE1-IMPLEMENTATION-LESSONS.md) registró el mismo mensaje.

**Prevención propuesta.** Ejecutar una prueba corta con el mismo binario y perfil que el supervisor en el worktree preparado. Debe resolver `git rev-parse --show-toplevel` y escribir un archivo inocuo en su directorio ignorado de runtime. Guardar ruta del ejecutable, salida y código de retorno. Si falla antes de crear el proceso, detener el lanzamiento de turnos adicionales y conservar el error original y el worktree.

## La ausencia del informe ocultó la causa operativa al supervisor

El agente supervisado intentó escribir `completion-report.json`. La solicitud falló con `approval request failed`; el registro indica que ese modo de ejecución no admite aprobación de cambios de archivo. El gate devolvió `missing_completion_report` cinco veces. El supervisor terminó con `BLOCKED / supervisor_no_progress` y código 5, sin poder atribuir el bloqueo al aprovisionamiento a partir del informe.

**Prevención propuesta.** Permitir que el proceso padre clasifique un fallo inequívoco de creación de proceso o escritura del informe, con evidencia de stderr y estado Git, y lo distinga de un turno que simplemente omitió el informe. Cubrir la clasificación con un fixture que devuelva salida de CLI cero y el error de aprovisionamiento en stderr. Conservar los reintentos para casos transitorios con progreso posible.

Evidencia local: `.agent-runtime/pc244-better-auth/supervisor/latest-state.json` e `iteration-01.stderr.log` a `iteration-05.stderr.log` en el mismo directorio. El walking skeleton no se inició. La caché local de npm se calentó con una versión candidata de Better Auth sin cambiar manifiestos y sin adoptar todavía esa versión.

## Reanudación directa · preflight del paso 01

Git verificó el worktree `pc244-better-auth`, la rama `agent/pc244-better-auth` y la base `beb0271fa98922653d95d520b4c46f1d068ee174`. En .agent-runtime se creó, leyó y retiró un archivo temporal de prueba. La sesión directa tiene acceso de escritura. No se volvió a iniciar el supervisor.

Se consultaron el plan y la spec en el worktree documental, el workflow y los entrypoints reales. React usa `/api/auth/login` y restaura la sesión mediante `/api/auth/me`. La APK anterior guarda una credencial vinculada a la URL de su API, presenta `Cookie: of_session=…` a `/api/auth/me` al restaurar y pasa a autenticada tras recibir la proyección de usuario. Una solicitud HTTP manual puede comprobar el contrato del backend, pero no la restauración de la sesión guardada, la transición del controlador Android ni el acceso posterior desde esa instalación.

**Bloqueo de preflight.** El SDK está instalado. `adb devices -l` devolvió una lista vacía y `emulator.exe -list-avds` no encontró dispositivos virtuales. Tampoco se encontró un directorio con imágenes Android en el SDK inspeccionado. No hay un dispositivo de prueba visible con la APK anterior y una sesión heredada válida contra un backend no productivo. El paso 01 exige comprobar la continuidad desde esa instalación y el encargo pide detenerse ante un bloqueo técnico real.

**Resultado.** No se modificó código ni se ejecutaron las pruebas web o Android del walking skeleton. Solo pasaron las comprobaciones del entorno directo. Para retomar, disponer de un dispositivo o emulador autorizado con la APK anterior intacta y accesible por ADB. Debe apuntar a un backend de pruebas donde se pueda establecer la sesión heredada antes de habilitar el nuevo recorrido web. Comprobar estos recursos al principio de la próxima ejecución evita confundir una prueba del contrato HTTP con evidencia del cliente Android.

## Paso 01 · ejecución directa con validación Android aplazada

La autorización posterior permitió implementar y verificar el recorrido web y la compatibilidad HTTP aun sin dispositivo. El entorno de prueba usó PostgreSQL 18 desechable en loopback, Node y Vite locales. Se aplicaron las migraciones a esa base y se usaron cuentas, familias y documentos sintéticos. No se conectó a producción.

| Recorrido | Estado | Evidencia |
| --- | --- | --- |
| React → Better Auth → Node → PostgreSQL → Wiki | PASS | La aplicación React real rechazó una contraseña incorrecta, autenticó la cuenta de prueba y abrió «PC244 página protegida». La misma página se volvió a cargar sin iniciar sesión. La prueba HTTP confirmó cookie web firmada y persistida, UUID, persona, familia, permisos, respuestas 401/403 y 404 para un documento de otra familia. |
| Compatibilidad HTTP de la APK anterior | PASS | La prueba emitió `of_session` con el backend sin Better Auth, habilitó el flujo web en otra instancia y conservó la misma cookie. `/api/auth/me` devolvió el mismo UUID y la cookie permitió leer un recurso autenticado de Orange Photos. Cerrar la sesión web no revocó la heredada. |
| Prueba física Android | **PENDIENTE** | Durante esta ejecución no había un dispositivo ADB disponible. La inspección posterior del Pixel confirmó la limitación vigente, documentada abajo. |

La prueba dirigida se reproduce con `PC244_TEST_DATABASE_URL` apuntando a una base local desechable cuyo nombre empieza por `pc244_`, con todas las migraciones aplicadas, y `node --test backend/test/betterAuthStep01.test.js`. Para probar la interfaz a través de Vite, configurar Node con `BETTER_AUTH_SECRET` y `BETTER_AUTH_URL=http://localhost:5174`. La prueba del backend arranca instancias locales con ambas configuraciones.

### Fallos corregidos y prevención

- **PostgreSQL local.** El primer puerto estaba ocupado y una migración histórica requería el rol `orangefamily_app_user`. Se usó un puerto libre y se creó el rol sin inicio de sesión en el clúster desechable. Para repetir la prueba, comprobar el puerto y preparar los roles esperados antes de aplicar la historia SQL.
- **Esquema de Better Auth.** La comprobación inicial de la biblioteca devolvió HTTP 500 al exigir las tablas de cuentas y verificación, aunque la aplicación conserva sus credenciales en el módulo existente. El adaptador pasó a comprobar sus objetos reales al arrancar. La prueba dirigida arranca contra PostgreSQL con el esquema efectivo.
- **Estado HTTP en la API programática.** Incluir el estado solo en la llamada a `ctx.json` hizo que la contraseña incorrecta devolviera HTTP 200. Se fijó con `ctx.setStatus` y se dejó la aserción explícita de 401 y ausencia de cookie.
- **Dos cookies en el mismo navegador.** La revisión detectó que un fallo de la sesión web podía recuperar una identidad anterior por la cookie heredada. Se limpia la cookie antigua al entrar con Better Auth y se rechaza una cookie web inválida sin recurrir a la heredada. La prueba cubre ambas cookies con usuarios diferentes, y conserva la aceptación de la cookie heredada cuando llega sola.

La suite completa del backend presentó los mismos 11 fallos de Orange Photos en el SHA base y con el cambio. Registros en `.agent-runtime/pc244-better-auth/backend-baseline.log` y `backend-current.log`. La prueba nueva de PC244 pasó. El build de Vite, ESLint del cliente afectado, el control de alcance y `git diff --check` pasaron.

## 2026-12-14 · Pixel conectado, APK vinculada a producción

| Comprobación | Resultado |
| --- | --- |
| Dispositivo | `adb devices -l` confirmó el Pixel 10 Pro XL en `192.168.0.15:34537`, estado `device`. |
| APK instalada | `com.orangefamily.photossync`, versión `1.8.3` (`versionCode 15`). SHA-256 de la APK base: `14986dee197c7661a7543be10ab1ab483f9e77a4da12a73553d6e34f864d3ee5`. |
| Datos de la instalación | Android informó el directorio privado de la app y los mismos identificadores CE `226295` y DE `226179` antes y después de la inspección. La comprobación se limitó a metadatos de Android. No se leyó el contenido privado, la sesión ni las credenciales. |
| Destino de la APK | El binario instalado contiene `https://family.orangedesk.net/`. El código construye el cliente con `BuildConfig.API_BASE_URL` y `SecureSessionStore` solo carga una sesión asociada a esa URL. |
| Backend del walking skeleton | El Node local en `http://localhost:3001/api/health` devolvió PostgreSQL conectado. La APK instalada apunta al dominio de producción y no consume esta instancia local con su configuración y sesión actuales. |
| Restauración y recurso protegido en el Pixel | **PENDIENTE — la APK 1.8.3 apunta a `https://family.orangedesk.net/`.** La validación se detuvo antes de abrir la aplicación o generar tráfico de producción. Quedaron sin comprobar la restauración, el acceso a un recurso en el backend del paso 01 y la ausencia de una solicitud de login. |

### Cierre técnico del paso 01

**Implementado y validado técnicamente, con evidencia física pendiente.** El walking skeleton web real y la compatibilidad HTTP de `of_session` tienen resultado **PASS**. La validación física de la APK 1.8.3 sigue **PENDIENTE**. La inspección fue de solo lectura y mantuvo intactas la instalación, los datos y la sesión del Pixel 10 Pro XL, así como la configuración de producción.

La prueba física queda como criterio de la validación Android prevista en el plan. Usar una instalación de la APK anterior vinculada al backend de pruebas, con credenciales de ese entorno y una sesión heredada válida ya establecida. En el dispositivo, comprobar que la sesión se restaura y abre un recurso autorizado de la API Node sin pedir de nuevo el inicio de sesión.

## Paso 02 · Identidades existentes sin backfill

**PASS en PostgreSQL desechable.** `better_auth_users` es una vista sobre `auth_users` y `persons`. El adaptador enlaza las sesiones nuevas con el UUID que ya existe. Las relaciones, roles y permisos siguen en las tablas de negocio. La migración aditiva del paso 01 ya aporta el esquema necesario. El paso 02 no requiere copiar identidades ni ejecutar otro SQL. La redacción del plan sobre repetir el backfill se verifica aquí con dos lecturas completas de la proyección y dos recorridos de autenticación sobre los mismos datos, sin generar duplicados ni reescribir identidades.

- Se preparó `pc244_step02` en el clúster local desechable y se aplicó la cadena de migraciones existente.
- Las pruebas crean cuentas de prueba antes de arrancar la API con Better Auth. En dos pasadas verifican el UUID y la persona, los permisos de propietario, familiar e invitado, el aislamiento de Wiki y álbumes entre familias, y la conservación de grants.
- Se comparan las filas de identidad, persona, membresía, ACL de álbum y grants externos antes y después, incluidos los hashes y permisos almacenados. Las cuentas pendientes, deshabilitadas o bloqueadas con plazo vigente reciben 401 sin sesión. Un bloqueo vencido sigue permitiendo entrar con la contraseña válida y retorna al estado activo.
- El endpoint de invitado al álbum aplica el ACL de tipo familiar. Un grant externo se conserva y se proyecta en `/api/auth/me`, y por sí solo recibe 404 en ese endpoint familiar. La primera ejecución detectó la diferencia al probar un grant externo contra esa ruta. Las pruebas definitivas distinguen ambos tipos de autorización sin cambiar sus reglas.
- La prueba de integración del walking skeleton del paso 01 se ejecutó otra vez en la misma base y pasó, incluida la sesión heredada `of_session`. La prueba física Android del paso 01 sigue pendiente y se mantiene como criterio de la validación Android prevista.

Reproducción desde la raíz con `PC244_TEST_DATABASE_URL` apuntando a la base local desechable ya migrada y `node --test backend/test/betterAuthStep01.test.js`. Cambiaron únicamente las pruebas de integración y este registro en el paso 02.

## Paso 03 · Cierre individual de sesión

Se reutilizó `POST /api/auth/logout`. La prueba con dos cookies en la misma petición mostró que el cierre web también marcaba `revoked_at` en la sesión heredada. La ruta ahora selecciona la sesión con la misma precedencia que el middleware de autenticación. Con una cookie web presente, Better Auth elimina solo su sesión y se limpian las cookies de ese navegador. La limpieza de `of_session` en ese navegador no revoca la sesión heredada en PostgreSQL. Cuando solo llega `of_session`, se conserva el cierre heredado. Se mantiene la comprobación de origen del flujo web.

En PostgreSQL desechable (`pc244_step02`), la prueba del paso 03 abrió dos sesiones web y una heredada del mismo usuario. Un origen ajeno recibió 403 sin cambiar las sesiones. El cierre web eliminó únicamente la primera fila, su cookie obtuvo 401 al reutilizarla y las otras dos siguieron en 200. Cerrar la heredada marcó su `revoked_at`, su cookie obtuvo 401 y la segunda sesión web conservó la misma fila y acceso. Se repitieron las pruebas de los pasos 01 y 02. La prueba física Android del paso 01 sigue pendiente.

Cambios del paso: `backend/app.js`, `backend/src/auth.js`, `backend/test/betterAuthStep01.test.js` y este registro. Reproducción: configurar `PC244_TEST_DATABASE_URL` con una base local desechable ya migrada y ejecutar `node --test backend/test/betterAuthStep01.test.js`.

## Pasos 04–08 · Sesiones, correo y credenciales

- **04 · PASS funcional.** `backend/src/betterAuth/sessionDevices.cjs` lista y revoca sesiones propias con identificadores de fila, sin entregar tokens. Node valida identidad y origen y rechaza el acceso cruzado. `SessionsPage.jsx` quedó integrada en Ajustes. En el navegador real cancelé y confirmé el cierre de otro dispositivo con una cuenta de prueba; solo esa fila mostró «Sin sesión». La API acreditó 401/403/404 según el caso y la revocación persistida. La comparación visual consolidada queda en el paso 22.
- **05 · BLOQUEADO por decisión funcional.** D07 y AC03 dejan abiertos la duración de inactividad web, la ventana y las condiciones de renovación. Se mantiene la vigencia actual hasta que se apruebe esa política. Los pasos de invitación, reset y cambio de contraseña no consumen esa política y se verificaron por separado.
- **06 · PASS funcional.** La invitación salió de la API real de Familiares y llegó a un capturador SMTP que solo escucha en loopback. Se rechazó el enlace caducado, se habilitó el del reenvío, se rechazó su reutilización y el destinatario conservó familia y módulos en Better Auth. Se verificó que el router no ofrece autorregistro de Better Auth. El formulario público se revisó en navegador.
- **07 · PASS para web y legado.** El capturador recibió el enlace real de reset sin enumeración de cuentas. Se verificaron caducidad y uso único, la contraseña nueva y la revocación de las sesiones web y heredadas. El formulario público informa del cierre global. La comprobación de renovaciones Android queda abierta hasta que exista el cliente compatible.
- **08 · PASS para web y legado.** El formulario de Ajustes usa el endpoint autenticado. La prueba conservó solo la sesión web que realizó el cambio y confirmó que una contraseña actual incorrecta y un fallo de persistencia inducido preservaron las demás sesiones y la contraseña. La migración se aplicó únicamente a PostgreSQL local desechable. El ADR documenta la excepción transaccional de D08 al trigger global. La verificación con credenciales Android renovables queda abierta.

Validación acumulada: `node --test backend/test/betterAuthStep01.test.js` contra `pc244_step02`: 8 comprobaciones, 8 PASS, incluidas las regresiones de 01–03. ESLint de los archivos React cambiados, build de Vite y `git diff --check` superados. El build mantuvo el aviso de tamaño de bundle. Los cambios están en los módulos Node de autenticación y sesiones, el cliente de API y las páginas de Ajustes y acceso, la prueba de integración, la nueva migración y el ADR.

## Dependencias para continuar del 09 al 24

| Paso | Estado y requisito para continuar |
| --- | --- |
| 09 | Pendiente de umbrales, ventanas y dimensiones autorizadas para acceso, recuperación y TOTP. La spec no fija esos valores. |
| 10 | Pendiente de definir el contrato de la APK compatible. El cliente actual guarda una sola `of_session` vinculada al backend y la sesión web tiene una política distinta. La decisión debe precisar emisión, almacenamiento y revocación por dispositivo antes de adoptar un nuevo protocolo. |
| 11–14 | Pendientes de la sesión compatible del paso 10 para comprobar intercambio, renovación, recuperación tras interrupciones y expiración definitiva. |
| 15–18 | Pendientes de integrar TOTP sin excluir a la APK antigua ni permitir que el login heredado omita el segundo factor. La recuperación de D05 y D09 necesita ese flujo real. La interfaz de los estados nuevos de D09 requiere revisión. |
| 19 | Pendiente de aprobación del procedimiento operativo de asistencia técnica del propietario, con responsables y verificación independiente. |
| 20 | Pendiente de disponer de ambas generaciones de cliente para diferenciar el tráfico real. Se mantiene el contrato heredado. |
| 21–22 | Pendientes del sistema integrado para verificar rollback completo y comparar todos los estados visuales reales. |
| 23 | Pendiente de autorización física y de un dispositivo con instalación y sesión previa vinculadas al entorno de pruebas. El Pixel con APK 1.8.3 sigue intacto. |
| 24 | Pendiente de las evidencias anteriores y de la revisión integral. |

El paso 25 queda fuera del alcance autorizado.

## Loop PC244 · D07 y sesiones renovables

| Paso | Estado y evidencia |
| --- | --- |
| 05 | PASS. Better Auth aplica 30 días de inactividad web. La actividad autenticada del mismo origen renueva con una cadencia de cinco minutos. PostgreSQL confirmó ausencia de escritura en la ventana corta, renovación justo antes del límite y 401 al alcanzar el plazo. La vigencia heredada no cambió. |
| 09 | PASS para los endpoints implementados. Se conservó el bloqueo por cuenta de 8 intentos durante 15 minutos. El contador PostgreSQL adicional admite 60 solicitudes de login y 30 por ruta de activación, reset y cambio durante 15 minutos por origen; las rutas Android tienen límites 60/120/60 para intercambio/renovación/cierre. Un test concurrente verificó la frontera y 429. Queda extender la prueba al reto TOTP. El proxy local es una opción explícita y solo usa el último salto para conexiones loopback. |
| 10 | HTTP y compilación Android acreditados. La APK compatible solicita una clave renovable y la guarda cifrada; la APK anterior no la recibe. |
| 11 | PASS HTTP: intercambio exclusivo de sesión heredada vigente, reintento idempotente y rechazo de cookie caducada. Prueba de actualización real pendiente. |
| 12 | PASS HTTP: renovación tras 100 días sin uso, concurrencia con la misma sucesora, rechazo del reuso con otra, y revocación global e individual. |
| 13 | La APK guarda la sucesora antes de pedir la renovación y el worker reintenta trabajo existente sin tocar Room. Se verificó por HTTP la pérdida de respuesta mediante reintento de la misma transición, incluido un reintento tardío. Falta prueba en el dispositivo de fallos de red y reanudación efectiva de la cola. |
| 14 | PASS HTTP para 401 tras revocación. Kotlin distingue un fallo recuperable de un 401 definitivo de la renovación y mantiene un estado de reintento sin pedir contraseña durante el fallo transitorio. Falta evidencia del dispositivo y de la cola. |
| 15 | Bloqueo de integración pendiente: Better Auth aplica el hook TOTP únicamente a sus rutas de acceso soportadas. El acceso actual usa un endpoint programático de PC244 y la APK anterior llega por el login heredado. Antes de habilitar TOTP se requiere acordar la integración que aplique un único factor a ambos motores, con reto compatible y sin duplicar la fuente de credenciales. Montar solamente el plugin dejaría el recorrido real fuera de su control. |
| 16–18 | Pendientes del desafío seguro del paso 15 para códigos de respaldo, recuperación familiar y llave de emergencia. |
| 19 | Pendiente de aprobación del procedimiento asistido. |
| 20 | PASS local. Se observó una solicitud válida de cada contrato, y la consulta agregada recuperó ambos grupos sin devolver tokens, hashes ni identificadores. |
| 21 | Evidencia parcial de rollback. El test ejecutó el backend del SHA base con el esquema migrado. Un reset en ese backend no restauró sesiones revocadas, mantuvo un control heredado legítimo y, al volver a habilitar el backend nuevo, la renovación revocada siguió en 401. Falta repetir con TOTP, recuperación y D09 cuando estén integrados. |
| 22–24 | Pendientes de consolidación visual, prueba física autorizada en un entorno de pruebas e integración final de las evidencias. |

La prueba del paso 21 usa `PC244_ROLLBACK_BACKEND` para indicar una copia local del backend del SHA base. El primer build Kotlin detectó un callback fuera de alcance en la vista de reintento. Se pasó el callback desde la actividad antes de repetir los checks de Gradle. Se conservan el paso 25 excluido y la prueba física del paso 01 pendiente.

La primera ejecución acumulada con el rollback superó el cupo de login al compartir el mismo origen de loopback entre pruebas independientes, y una cuenta bloqueada recibió 429 antes del control de cuenta. Se aislaron los contadores de la base desechable por prueba, conservando el caso específico de concurrencia y frontera. Resultado final: 12 de 12 comprobaciones de integración, incluido el backend del SHA base. Gradle pasó `:app:testDebugUnitTest` y `:app:assembleDebug` en modo offline. No se instaló ningún artefacto.

## Loop PC244 · TOTP, recuperación y cierre técnico

| Paso | Estado y evidencia |
| --- | --- |
| 15 | PASS de integración. React y la APK compatible utilizan el mismo control de Node. La APK anterior recibe `APP_UPDATE_REQUIRED` si intenta abrir una nueva sesión con TOTP activo. La regresión verifica ausencia de cookies y de filas nuevas al rechazar el acceso, y continuidad de una sesión anterior válida. |
| 16 | PASS. Ocho códigos de respaldo se muestran una vez al enrolar. El mismo código concurrente en web y Android solo concede un acceso. No se guarda el código en claro. |
| 17 | PASS técnico. La acción de Familiares exige confirmación, rol de propietario y pertenencia activa. Invalida el factor y códigos, revoca sesiones web/legado/renovables y conserva la contraseña. La auditoría identifica actor y destinatario. En navegador se verificó la confirmación y su estado deshabilitado inicial. |
| 18 | PASS técnico. Clave de emergencia de 256 bits, hash persistido, uso único concurrente, reintento de la misma continuación, rechazo de clave errónea y nueva configuración antes de poder iniciar sesión. No entrega sesión y rota los códigos y la clave. Los eventos se registran sin secretos. Falta revisión visual de los estados específicos del propietario. |
| 19 | BLOQUEADO. La asistencia técnica sigue sin ruta pública ni acceso operativo hasta aprobar el procedimiento. Su ausencia deja sin recuperación asistida los casos que también pierden la continuación temporal de D09. |
| 20 | PASS local. Se conserva el recuento agregado verificado de contratos heredados y renovables, sin retirar `of_session`. |
| 21 | PASS de la regresión de Node contra el SHA base y el esquema migrado. El backend anterior sigue aceptando sesiones heredadas válidas y el trigger impide crear una sesión nueva sin TOTP. No resucitan sesiones o renovaciones revocadas. |
| 22 | PARCIAL. Navegador local comprobado a 1280 y 390 px para las columnas de Seguridad y el acceso al formulario TOTP. Se verificó la confirmación familiar. Falta consolidar todas las comparaciones de estados y validar las nuevas pantallas D09 con el usuario. |
| 23 | PENDIENTE. Falta dispositivo autorizado que ejecute una instalación válida contra el backend de pruebas. No se instaló un binario en el Pixel. |
| 24 | PARCIAL. Las comprobaciones acumuladas web, Node, PostgreSQL y el build y tests JVM de Android pasaron. El cierre integral requiere resolver 19, 22 y 23. |

Los cambios están en el login común de Node, los módulos de TOTP y recuperación, las páginas web de acceso y Ajustes, el desafío Kotlin, tres migraciones aditivas, las pruebas de integración y el ADR. Las migraciones se aplicaron solo a PostgreSQL local. No se ejecutó el paso 25.

## Validación de cierre PC244 · Pasos 22–24

### Paso 22 · Comparación visual parcial

Se verificaron los nueve archivos de referencia y el lockfile por SHA-256 contra la especificación. Se corrigieron los campos y las acciones del acceso y la solicitud de restablecimiento, la visibilidad de la contraseña nueva en activación y reset, la marca del reto TOTP y el espaciado de los formularios de Seguridad. Se reutilizaron los estilos existentes; la referencia quedó intacta.

| Recorrido | Evidencia y trabajo restante |
| --- | --- |
| V01 | Se abrieron las seis vistas con datos locales. Login y solicitud mostraron campos de 32 px y radio de 8 px en ambas versiones. Tab alcanzó la contraseña con indicador visible en la implementación. Se revisaron las vistas de activación y reset a 1280 y 390 px en la implementación. Falta repetir el foco completo por teclado y capturar ambos lados para cada estado y ancho. |
| V02 | 1280 px: dos columnas idénticas de 462 px. En la aplicación, 881 px mantuvo dos columnas y 880 y 390 px mostraron una, sin desbordamiento. La pestaña de referencia permaneció a 1280 px durante esa serie. Su CSS fija el mismo corte de 880 px; falta capturar el resultado renderizado en ambos lados del corte. |
| V03 | Se abrieron y capturaron en el chat ambos formularios con los tres campos y las acciones en el mismo orden. La comparación detectó el espaciado de 18 px frente a 9 px, corregido con CSS acotado. PostgreSQL acreditó error, éxito y revocación D08. Falta repetir visualmente error y confirmación de éxito. |
| V04 | Se canceló y confirmó en la demo. Solo «Otro dispositivo» cambió a «Sin sesión». Se abrió la lista real con una sesión de prueba y pasó la revocación individual HTTP. Falta repetir cancelación y confirmación en navegador con una segunda sesión real. |
| V05 | El aviso de revocación global se vio en ambas versiones. La integración consumió el enlace capturado localmente y verificó el reset. Falta completar el recorrido visual con enlace válido, confirmación y lista tras el cierre global. |
| V06 | En la demo se recorrieron actualización, red temporal, reconexión y 401 definitivo. Se verificó el aviso del caso propietario, sin autodeclaración del rol. La prueba física corresponde al paso 23. |
| V07 | En Familiares se abrió la confirmación sobre la fila de prueba, se comprobó la acción deshabilitada antes de verificar identidad y se canceló. La integración cubrió autorización, alcance, revocación y auditoría. Falta capturar la confirmación de éxito en navegador. |

**Referencia visual D09 para aprobación.** La tarjeta de acceso existente contiene la vía de emergencia. La vista de entrada se capturó a 390 px en el chat. La referencia de los estados que siguen se describe abajo para reproducirla con una cuenta propietaria sintética y ocultar los valores sensibles de cualquier captura. Falta capturar la continuación y el éxito, y obtener la aprobación visual.

| Estado | Elementos que se deben ver |
| --- | --- |
| Entrada y error | «Recuperación de emergencia», campo protegido «Clave de emergencia del propietario», acción principal «Verificar clave» y secundaria «Volver al inicio de sesión». Una clave rechazada muestra el error en la tarjeta de acceso. |
| Nuevo TOTP | Misma tarjeta y formulario. Instrucción para el autenticador, semilla de prueba, campo numérico «Código de verificación» y acción «Confirmar nuevo TOTP». |
| Éxito | «Recuperación completada», aviso para guardar las nuevas credenciales fuera de OrangeFamily, clave y lista de códigos mostrados una vez, y regreso al inicio de sesión. |

### Paso 23 · Preparación técnica Android superada, prueba física pendiente

`./gradlew :app:testDebugUnitTest :app:assembleDebug --offline --no-configuration-cache` terminó con éxito. Artefacto local `mobile/orange-photos-sync-agent/app/build/outputs/apk/debug/app-debug.apk`, SHA-256 `571bf298eb36a70069dd6f2decb6453e6d2da4eea2ed900ec72ebe79e020737c`. Su firma de depuración no acredita una actualización de la instalación 1.8.3 de producción.

Para ejecutar la validación hace falta un dispositivo aislado autorizado, un backend de pruebas alcanzable con HTTPS confiable y cuentas y fotos sintéticas, una APK anterior configurable para ese backend y una APK candidata de prueba con el mismo identificador y firma que la instalación de prueba, con código de versión compatible. La entrega de un APK firmado conforme al procedimiento oficial requiere la revisión y autorización de la revisión candidata. El Pixel de producción queda fuera del procedimiento de prueba.

1. En el dispositivo de pruebas, dejar una sesión heredada válida, inventariar datos Room y registrar una cola con una subida interrumpida. Registrar versión, firma, URL de pruebas y estado inicial.
2. Actualizar sobre esa instalación, conservar datos y proceso de sincronización, y verificar el intercambio y la renovación de sesión sin intervención, incluso tras el intervalo prolongado definido por el plan. Comprobar persistencia tras reinicio y almacenamiento protegido sin extraer secretos.
3. Interrumpir la red durante una renovación y durante la sincronización. Reconectar y verificar reanudación, continuidad de Room y WorkManager y ausencia de duplicados. Revocar la sesión, comprobar que el 401 definitivo requiere acceso nuevo y que se mantiene la cola. Verificar TOTP con la APK compatible y el mensaje de actualización con la APK anterior.
4. Registrar evidencia con las versiones y huellas ensayadas. Los tests HTTP y JVM complementan esta evidencia. El estado físico del paso 01 y del 23 sigue pendiente.

### Paso 24 · Verificación integral parcial

- PostgreSQL local desechable y Node: 15/15 pruebas, cero omitidas. Incluye contratos web y heredado, identidades y permisos, aislamiento familiar, revocación, TOTP, recuperación, concurrencia y ejecución del backend base para rollback.
- React: recorridos de navegador de la tabla, ESLint dirigido y build Vite superados. Vite señaló el tamaño de un chunk. Gradle offline superado. El control de alcance y `git diff --check` pasaron con avisos de conversión de EOL.
- Revisión defensiva independiente: confirmó estáticamente el control previo a emitir sesión, el alcance familiar, el consumo atómico y el control legado en rollback. La rotación de `BETTER_AUTH_SECRET` puede inutilizar semillas TOTP y también la vía de respaldo, porque el login descifra primero. Antes de publicar, definir la política de rotación y comprobar continuidad de semilla y códigos anteriores. Una continuación D09 caducada o invalidada tras consumir la clave deja al propietario dependiendo de la asistencia del paso 19, que requiere aprobación operativa.
- Cierre pendiente del paso 19, de las comparaciones visuales y aprobación D09 del 22 y de la ejecución física autorizada del 23. Sin cambios en producción ni en la instalación del Pixel. Se conservaron `of_session` y el prototipo aprobado. Sin commit, push, merge, despliegue ni paso 25.

El ESLint global terminó con código 1 (560 errores y 8 avisos). Incluye hallazgos en archivos ajenos al diff, como `useModalStackLayer.js` y `youtubeEmbedUrl.js`. La ejecución dirigida a los componentes de PC244 pasó. Sin una comparación del informe global con el SHA base, queda pendiente determinar qué parte del total es preexistente.

## PC244 · Refuerzo de cifrado TOTP y continuidad D09

- El secreto de sesión y la clave AES-256-GCM se separaron. PostgreSQL acreditó acceso web y consumo de códigos tras rotar `BETTER_AUTH_SECRET`, rechazo de reutilización y fallo de arranque con Better Auth configurado y sin clave TOTP. Las pruebas criptográficas acreditaron rechazo de la clave equivocada y rotación v2. El script recifró las columnas activa y pendiente desde v1 en una segunda base desechable, no modificó nada al repetirlo y revirtió todo ante una fila corrupta.
- D09 conserva el mismo enrolamiento al repetir la continuación con la contraseña, inclusive tras un cambio de contraseña. El servidor rechaza la clave consumida, una continuación caducada y la confirmación sin contraseña vigente. En navegador de pruebas se cerró la pestaña en la configuración del TOTP, se abrió otra en el mismo perfil y se recuperó la misma semilla pendiente sin mostrar el Dashboard. El campo midió 32 px de alto y radio de 8 px a 1280 y 390 px, sin desbordamiento. No se capturaron semillas, códigos ni claves.
- Revisión independiente: los borrados de continuación por el trigger de contraseña y la sobrescritura de tickets entre pestañas motivaron la migración aditiva y el uso de Web Locks. El cliente deja al servidor decidir la caducidad. La migración `20261214160000_preserve_owner_totp_continuation.sql` se aplicó únicamente a PostgreSQL local desechable. La ventana de 24 horas y la conservación del mismo perfil de navegador son límites del mecanismo; vencido el plazo o perdido el almacenamiento, falta el procedimiento asistido aprobado.
- Comparación de ESLint global con el SHA `beb0271`. Se usaron la misma instalación y configuración y se excluyó `.agent-runtime` en ambos árboles para evitar contar copias del mismo código. Base: 266 errores y 4 avisos. Worktree: 302 errores y 4 avisos, con 37 diagnósticos añadidos y uno retirado. Es un delta acumulado de PC244 frente a la base, concentrado en CommonJS analizado con globals de navegador y un binding no usado, no en la interfaz nueva. ESLint dirigido a React y la API compartida pasó. Build Vite y `:app:testDebugUnitTest :app:assembleDebug` pasaron.
- Paso 22 parcial: se amplió la evidencia D09, falta validar su confirmación visual y cerrar las comparaciones de la matriz. Paso 23 físico pendiente. Paso 24 parcial mientras falten esas pruebas, el procedimiento 19 y el cierre del ESLint global. Sin producción, Pixel ni operaciones Git de entrega.
- Comparación V01 adicional en una sola pestaña por ancho. Activación y reset coincidieron con el prototipo en título, campos de 32 px y radio de 8 px y control de visibilidad a 1280 y 390 px. En el reset real se observó foco visible al llegar al control con Tab. Mostrar la clave solo cambió el primer campo a texto; la confirmación siguió protegida.
- La suite acumulada terminó con 17/17 pruebas. Se reforzó después la regresión D09 y se repitió de forma dirigida: el SHA base rechazó iniciar sesión y usar la sesión heredada revocada, procesó el restablecimiento público de contraseña y la revisión nueva retomó la misma configuración pendiente con la contraseña nueva.

## PC244 · Comparación final de ESLint y validaciones independientes

| Paso | Estado y evidencia actual |
| --- | --- |
| 19 | **BLOQUEADO por aprobación operativa.** Falta aprobar quién autoriza y ejecuta la intervención, cómo se acredita la identidad por un medio independiente, qué se registra en la auditoría y cómo se cierra el acceso excepcional. Tras aprobarlo, AC12i debe demostrar en pruebas el caso autorizado, el rechazo sin autorización y el cierre sin vía pública permanente. No se habilitó el procedimiento. |
| 22 | **PARCIAL.** V02 comparó aplicación y prototipo en la misma pestaña a 1280, 881, 880 y 390 px. Ambos mostraron dos columnas a 1280/881 y una a 880/390, con el mismo orden y sin desbordamiento. V03 comprobó a 1280/390 los tres campos de 32 px, separación de 9 px y mismas alturas y orden de botones. En la aplicación se comprobó foco visible al pasar a Nueva contraseña y cancelación. V04 confirmó en navegador con dos sesiones locales el destinatario, la cancelación, el paso de «Otro dispositivo» a «Sin sesión» y la continuidad de «Este navegador». V07 volvió a mostrar el familiar concreto, la confirmación deshabilitada antes de verificar identidad y la cancelación. Queda la acreditación visual de los estados que cambian credenciales (V03, V05, V07 y la finalización D09), las comparaciones de todos los estados pendientes y la aprobación visual de D09. |
| 23 | **PENDIENTE de dispositivo de pruebas autorizado.** Pasaron otra vez las pruebas JVM y `assembleDebug` en modo offline. Hace falta la instalación anterior de pruebas con datos y sesión, una candidata de firma coincidente y el backend de pruebas alcanzable. La APK de producción del Pixel no participa. |
| 24 | **PARCIAL.** PASS para 17/17 pruebas Node/PostgreSQL sin omisiones, ESLint dirigido a CommonJS y React, Vite, Gradle, alcance y `git diff --check`. La regresión adicional confirma que `/api/auth/me` conserva el UUID y omite ambos campos internos de sesión en web y legado. Siguen abiertos los criterios dependientes de 19, 22 y 23. |

Se eliminaron los diagnósticos nuevos de ESLint con declaraciones de globals Node limitadas a los tres archivos afectados, según la convención del repositorio. La proyección de `/api/auth/me` sigue filtrando `_sessionId` y `_sessionKind` sin un binding sin usar. Comparación normalizada contra `beb0271`, con el mismo ESLint y `.agent-runtime` excluido en ambos casos: la base tiene 266 errores y 4 avisos; el worktree tiene 239 errores y 4 avisos, cero diagnósticos nuevos y 27 diagnósticos de base retirados. La ejecución global continúa con código 1 por deuda preexistente. Se conservan el reporte base y el del worktree en `.agent-runtime/pc244-better-auth/`.

La comparación inicial de ESLint incluyó artefactos generados de `.agent-runtime` y duplicó parte del ruido. Para repetir el control, comparar por ruta relativa, regla, severidad y mensaje, con las mismas exclusiones en ambos árboles. La diferencia por conteo total, sin esta normalización, no acredita ausencia de regresiones. El chequeo dirigido de `.cjs` también debe incluir los globals de Node 22 que la API usa, como `Headers`, `Response` y `URLSearchParams`.

## PC244 · D10 y nueva comprobación de cierre

| Paso | Estado y evidencia |
| --- | --- |
| 19 | **Implementado y validado localmente.** CLI con firma Ed25519 verificada, propietario y entorno fijados, actor y revisión vinculados, vencimiento de 15 minutos y consumo atómico auditado. La prueba desechable rechazó firma, cuenta, actor, entorno, plazo y revisión incorrectos, y la repetición concurrente. Se comprobó la revocación web, `of_session` y renovaciones Android, la recuperación del mismo enrolamiento al repetir tras una interrupción, la configuración obligatoria del nuevo TOTP, la ausencia de cookies en la recuperación y el borrado de la continuación con auditoría correlacionada. El comando forzado, su configuración externa y la clave pública preinscrita aún requieren aprovisionamiento y comprobación operativa autorizada. Véase [ADR D10](../decisions/PC244-d10-assisted-owner-recovery.md). |
| 22 | **PARCIAL.** El campo compartido D09/D10 se comprobó a 1280 y 390 px con tipo contraseña, altura 32 px, radio 8 px, foco visible y sin desbordamiento. Se vio el rechazo accesible de un código incorrecto sin abrir una sesión. El éxito se verificó por integración. La confirmación visual real, los estados que requieren el cambio de credenciales en navegador y la aprobación visual siguen pendientes. |
| 23 | **PREPARACIÓN PASS, físico PENDIENTE.** Gradle JVM y `assembleDebug` en modo offline pasaron. SHA-256 del APK debug `571bf298eb36a70069dd6f2decb6453e6d2da4eea2ed900ec72ebe79e020737c`. Mantener el procedimiento de instalación aislada con dos APK firmadas de prueba, entorno HTTPS y dispositivo autorizado. El artefacto debug no se instaló y no acredita una actualización firmada. |
| 24 | **PARCIAL.** 18/18 pruebas Node/PostgreSQL sin omisiones, incluidos los 17 casos acumulados. ESLint dirigido, Vite, Gradle, alcance y `git diff --check` pasaron. ESLint global comparado con `beb0271`: 239 errores y 4 avisos, cero nuevos. Persiste la deuda de lint de base y falta cerrar 22–23 y comprobar el acceso operativo D10. |

La revisión independiente identificó un posible uso de una firma en otro entorno y la sustitución involuntaria de una continuación por dos autorizaciones distintas. La regresión fija el propietario y el entorno de despliegue y exige la misma revisión observada bajo bloqueo. También se ensayó la pertenencia mixta: D05 rechaza restablecer el factor global de una persona que sea propietaria activa en otra familia. Para repetir estas comprobaciones antes de publicar, usar entornos con identificadores y claves distintos y probar dos autorizaciones para una revisión, además de repetir la misma firma.

La migración `20261214170000_owner_assisted_recovery_authorization.sql` se aplicó únicamente en PostgreSQL desechable. Se incorporó al worktree de implementación la spec canónica procedente del worktree documental, con D10 y AC12i/AC12j. El prototipo se conservó como referencia. Sin VPS, producción, recuperación real, APK física, entrega Git ni paso 25.

## PC244 · Galería del paso 22 para revisión del propietario

Se generó `PC244-revision-visual.html` con 96 capturas vinculadas en el directorio de visualizaciones del chat. Se comprobaron las nueve huellas y el lockfile SHA-256 de la referencia. Las capturas son de navegador con el prototipo fijado y ejecución local de la aplicación contra PostgreSQL desechable. Se ocultaron inputs, semillas, claves y códigos en las imágenes. Los artefactos quedan fuera del repositorio.

| Recorrido | Evidencia y diferencia |
| --- | --- |
| V01 | Inicio, solicitud, activación, reset, desafío TOTP y código de respaldo a 1280 y 390 px con foco por teclado. La referencia incluye indicaciones de demo en los desafíos. La aplicación permite volver al autenticador desde la recuperación. |
| V02 | 1280, 881, 880 y 390 px en ambos lados. Coinciden el orden y el corte entre dos y una columna. Se mantienen los menús reales existentes. |
| V03 | Error y éxito reales en ambos anchos. La referencia presenta el error antes de las acciones y la aplicación usa un aviso debajo. El éxito real indica la revocación de las demás sesiones. |
| V04 | Confirmación y cierre selectivo a ambos anchos, con cancelación previa. El orden de acciones difiere y la aplicación enfoca Cancelar al abrir la confirmación. |
| V05 | Solicitud, enlace válido, confirmación y lista tras el reset a ambos anchos. La interfaz real mostró el acuse genérico. El enlace se obtuvo de un token válido sembrado en la base desechable, sin depender de un correo externo. Las cookies anteriores web y heredada devolvieron 401. Tras entrar de nuevo para ver Ajustes solo quedó activa la sesión nueva. La demo conserva tres filas sin sesión. |
| V06 | Actualización, pérdida de red, reconexión y 401 definitivo capturados en el prototipo a ambos anchos. La prueba física Android sigue pendiente y la galería deja vacío el lado de implementación. |
| V07 | Confirmación y éxito reales de recuperación de un familiar sintético a ambos anchos. El caso simulado muestra revisión administrativa pendiente, que se presenta como referencia funcional diferente. |
| D09/D10 | Entrada, rechazo, continuación y éxito a 1280 y 390 px con secretos cubiertos. D10 se inició con una autorización Ed25519 de una identidad ficticia y se completó en el formulario real. La referencia del propietario solo muestra un aviso. Los estados nuevos quedan pendientes de aprobación. |

Se recuperó la captura afectada por HTTP 429 separando las tandas y reiniciando los contadores TOTP de loopback en la base desechable. Se mantuvo intacta la política de límites del producto. No se modificaron el prototipo ni los componentes de la aplicación. La galería acredita la revisión web y deja explícitamente pendientes las decisiones visuales y la validación física. Sin producción, Pixel, paso 25 ni entrega Git.

## PC244 · Aprobación del propietario y verificación final del loop

### Paso 22 · Cerrado

El 14 de diciembre de 2026 el propietario aprobó íntegramente `PC244-revision-visual.html`. La decisión cubre V01–V07, D09/D10, las divergencias documentadas y el comportamiento a 1280, 881, 880 y 390 px. Se cierra la revisión visual sin cambios de interfaz. La aprobación del escenario V06 no sustituye el ensayo físico Android del paso 23.

### Paso 23 · Preparación superada, físico bloqueado

`adb devices -l` no enumeró dispositivos. El Pixel queda expresamente excluido. En el repositorio solo se encontraron los siguientes APK y una copia de la APK histórica con los mismos bytes en la referencia local. `aapt` y `apksigner` confirmaron que los dos binarios distintos comparten identificador, pero sus certificados SHA-256 difieren.

| Archivo | Identificador y versión | SHA-256 del certificado | SHA-256 del APK |
| --- | --- | --- | --- |
| `orangefamily-installed.apk` | `com.orangefamily.photossync`, `1.1.0` (`3`) | `48f47186522f07540ce1bfc03b4a389877ceed66038cf710bf23e1bfa87c8d63` | `4236945e5502c2731f55286c35eec041017263f7226912d7bf943e5cda77e52e` |
| `app-debug.apk` | `com.orangefamily.photossync`, `1.8.3` (`15`) | `7c09b2f8b5a94f68056d1a6707bf604c2b3835cde32e82879c409426603404b0` | `571bf298eb36a70069dd6f2decb6453e6d2da4eea2ed900ec72ebe79e020737c` |

Se levantó un backend Node contra PostgreSQL desechable y un proxy HTTPS efímero solo en loopback. La verificación TLS con el certificado acotado al proceso obtuvo 200 en salud y 401 sin credenciales en `/api/auth/me`. Se retiró el proxy y no se instaló ningún certificado. El resultado acredita HTTPS local. Falta el endpoint aislado, accesible y con cadena TLS confiable desde el dispositivo autorizado.

**Procedimiento del ensayo físico**

1. Identificar con `adb devices -l` el dispositivo aislado autorizado por el propietario y fijar su serial. Verificarlo antes de cada comando con `adb -s <serial>`. Confirmar acceso a la URL HTTPS del backend de pruebas y que su base, almacenamiento, correo y credenciales sean exclusivamente de pruebas. Usar cuentas y fotografías sintéticas, incluidos un álbum autorizado y otro denegado.
2. Obtener una versión anterior para ese entorno y una candidata producida desde el SHA funcional aprobado, con el mismo identificador y certificado. Contrastar ambos con `aapt dump badging`, `apksigner verify --print-certs` y `Get-FileHash -Algorithm SHA256`. Confirmar que el `versionCode` de la candidata no es inferior al de la instalación y que su URL apunta al entorno de pruebas. El workflow oficial exige revisión remota y aprobación del SHA antes del build firmado. Para mantener la prueba aislada, acordar expresamente una variante de Fase A conectada a HTTPS de pruebas, ya que el flujo oficial usa la API de producción.
3. En el dispositivo autorizado, establecer la sesión heredada sobre el backend de pruebas y preparar datos Room, preferencias, cola WorkManager y una subida multipart pendiente. Registrar versiones, huellas, cuentas sintéticas, recuentos y estado inicial sin tokens ni credenciales.
4. Solo sobre ese dispositivo, ejecutar `adb -s <serial> install -r <candidata-firmada.apk>`. Confirmar restauración de la sesión sin login, permiso del álbum autorizado, acceso denegado al otro, continuidad de datos y cola y ausencia de duplicados. Reiniciar, volver a abrir y repetir con la sesión próxima a expirar o caducada y la renovación de pruebas aún válida. Verificar almacenamiento protegido sin extraer secretos.
5. Interrumpir red durante la renovación y una subida, reanudarla y comprobar recuperación y sincronización sin duplicados. Revocar la sesión o renovación desde el backend de pruebas. Verificar el 401 definitivo, la pantalla de login y la conservación de la cola. Probar inicio nuevo con TOTP en la candidata y respuesta compatible de actualización en la APK anterior. Registrar cada resultado con las huellas ensayadas y obtener el OK humano exigido por el workflow antes de cualquier cambio de versión.

### Paso 19 · Preparación operativa revisada

Se revisó el ADR D10 y el comando `--describe` se probó con un propietario ficticio. Solo devuelve metadata de preflight. Una identidad no configurada y un argumento adicional obtuvieron rechazo. La suite confirmó 404 para el intento HTTP de iniciar D10, revocación y ausencia de continuación excepcional tras completar el nuevo TOTP. Quedan la preinscripción independiente de la clave pública y el ensayo de la ejecución temporal con configuración protegida, sin shell y sin SQL directo. No se generaron credenciales reales, no se aprovisionó el VPS y cada intervención operativa mantiene su propia autorización.

### Paso 24 · Comprobaciones independientes superadas

- 18/18 pruebas Node/PostgreSQL, sin omisiones, contra la base local desechable. Incluyen regresiones web y Android HTTP, permisos, aislamiento familiar, revocación, `of_session`, D09/D10 y rollback al backend base.
- ESLint dirigido superado. El lint global conserva 239 errores y 4 avisos preexistentes con cero diagnósticos nuevos frente a `beb0271` bajo las mismas exclusiones. Build Vite superado con aviso de tamaño de chunk.
- Se volvió a ejecutar el task JVM. Los informes contienen 29 pruebas, cero fallos, errores u omisiones. `assembleDebug` superado. Control de alcance y `git diff --check` superados.

El cierre integral requiere la evidencia Android física y la verificación operativa de D10. No hubo acceso a producción, cambios en el Pixel, cambios visuales, operaciones Git de entrega ni ejecución del paso 25.

## PC244 · Ensayo Android aislado en Pixel · 15 de diciembre de 2026

Se usaron copias locales temporales de Android en `.agent-runtime/pc244-better-auth/android-physical/`. La 101 se construyó desde `beb0271` y la 102 desde el código vigente del worktree. Las copias solo incorporaron identificador y nombre de pruebas, numeración consecutiva, URL HTTPS de loopback y confianza en el certificado del laboratorio. El flujo oficial de APK de producción conserva sus condiciones de revisión, firma, versión y publicación. Este ensayo autorizado corresponde a una variante independiente.

| APK | Package y versión | SHA-256 |
| --- | --- | --- |
| `previous.apk` | `com.orangefamily.photossync.pc244test` · 101 | `4adc9227886cd54953c7f9c51cc2b5c7d124e0c21257f7eca0e677e5d5053679` |
| `candidate.apk` | `com.orangefamily.photossync.pc244test` · 102 | `f419dc798b112575c0a25608188ecb88877553b5051ab50fa3b0a8a04c99f915` |

`apksigner` verificó el mismo certificado SHA-256 en las dos APK `7c09b2f8b5a94f68056d1a6707bf604c2b3835cde32e82879c409426603404b0`. ADB instaló la 101 y se confirmó su versión y su sandbox separado. Se comprobó la presencia de la APK de producción antes y después mediante consulta de solo lectura. La 102 queda disponible para `adb install -r` una vez establecida la sesión heredada y preparados los datos sintéticos en la 101.

El backend Node se inició con entorno explícito y PostgreSQL desechable `pc244_step02`, sin configuración de producción, correo ni almacenamiento remoto. El proxy TLS se vinculó exclusivamente a loopback y devolvió salud 200 con validación explícita de certificado. ADB configuró la redirección de pruebas para TCP 58443 y se verificó la conexión desde el dispositivo. La confianza TLS de la APK se limita al certificado incluido en el overlay debug. Aún falta la primera petición TLS autenticada desde la aplicación Android.

**Bloqueo físico confirmado.** El Pixel tiene `deviceLocked=1`. La app de pruebas está instalada, pero no se completó el inicio de sesión sintético. Se conserva la 101 instalada para continuar en orden. No se concedió acceso a medios personales. La cola, la sincronización y la subida real de fotografías requieren medios sintéticos aislados y un almacenamiento de objetos de pruebas. No se configuró un almacén de producción ni se localizaron emuladores S3 instalados.

Pendiente de ejecución física: inicio de sesión y datos en 101, actualización a 102, conservación de Room, WorkManager y cola, renovación y reinicio, pérdida y recuperación de red, ausencia de duplicados, revocaciones individual y global y desafío TOTP. La actualización real de la APK de producción 1.8.3 sigue fuera de autorización y no se probó. Sin cambios de código o configuración de producción, Git de entrega ni paso 25.
La candidata ejecutó 29 pruebas JVM sin fallos. La primera pasada Node/PostgreSQL coincidió con la compilación y una prueba agotó el arranque de su proceso Node con `ECONNREFUSED`. Pasaron las dos regresiones dirigidas al repetirlas y después pasó la suite completa, 18/18 sin omisiones, guardada en `android-physical/regressions-final.log`. El paso 23 conserva el bloqueo de acceso interactivo pese a la compatibilidad HTTP verificada.

### Reanudación del ensayo en la APK 101

ADB inalámbrico se reconectó al puerto anunciado por el Pixel. Antes de actualizar, la cuenta sintética conservaba una sesión Dalvik válida en PostgreSQL. Se guardó un PNG sintético en el directorio privado de la variante, sin incorporarlo a MediaStore compartido. SHA-256 del PNG `12c593c5bd2f0972188eb30e32bee7ad4060be582c2c6826caff89372ca84707`.

La copia de solo lectura de Room confirmó el esquema operativo y cero filas en `local_media_items`, `agent_configs`, `media_baselines`, `multipart_upload_sessions` y `multipart_upload_parts`. WorkManager tenía su base creada y cero filas en `workspec`. No había una subida pendiente que pudiera acreditarse. Una evidencia completa de subida requiere importar medios sintéticos en un espacio multimedia aislado del perfil personal y disponer de almacenamiento de objetos de pruebas. El archivo privado sirve como control de conservación del sandbox.

La actualización autenticada de la variante se intentó con `adb install -r` y luego con `--no-streaming`. El transporte inalámbrico falló durante la primera instalación y la segunda quedó sin progreso durante más de 90 segundos. Se detuvo solamente el cliente de esa transferencia. Tras reconectar, el gestor de paquetes confirmó que sigue instalada la 101. No se pudo acreditar conservación tras la actualización, renovación, reconexión de la aplicación, revocación ni TOTP en 102. Para continuar la instalación hace falta un enlace ADB estable, preferiblemente USB. No se modificó la instalación de producción.

### Reanudación por USB · 17 de diciembre de 2026

Windows solo enumeró el Pixel por Bluetooth y ADB no mostró dispositivos durante un minuto de sondeo. Se recuperó el PostgreSQL desechable y el backend HTTPS de loopback respondió con validación de certificado. La base confirmó una sesión Android sintética vigente. La huella de la candidata 102 coincide con el inventario anterior. La comprobación de la 101 y su sandbox desde el dispositivo, la instalación y las pruebas físicas quedan pendientes de que ADB detecte el Pixel por USB.

La revisión local no encontró un emulador S3 instalado ni un almacén de pruebas ya configurado para este laboratorio. Para la prueba de subidas hace falta un almacén S3 aislado y medios sintéticos en un espacio multimedia separado del perfil familiar. Las demás pruebas físicas pueden seguir cuando llegue la conexión USB.

### Diagnóstico de ADB inalámbrico · 17 de diciembre de 2026

El ordenador y el Pixel estaban en la misma red Wi-Fi 192.168.0.0/24. mDNS anunció la depuración inalámbrica y el puerto TCP respondió. ADB 37.0.0 siguió rechazando el transporte después de reiniciar el servicio. La traza TLS informó que la huella solicitada por el Pixel no coincidía con la clave disponible en el host y terminó en `SSLV3_ALERT_CERTIFICATE_UNKNOWN`. Se requiere volver a emparejar el ordenador con el Pixel mediante el código de depuración inalámbrica. La candidata 102 pesa 13 296 987 bytes y su SHA-256 coincide con el inventario. En esta sesión no se inició otra instalación y el gestor de paquetes y el espacio disponible quedan pendientes de consulta tras recuperar ADB.

### Actualización inalámbrica aislada 101 → 102

El nuevo emparejamiento inalámbrico restableció ADB. El gestor de paquetes confirmó la 101 antes de instalar. La candidata medía 13 296 987 bytes, coincidía con el SHA-256 inventariado y quedaban 85 693 468 KiB libres en /data. La instalación con `adb install -r --no-streaming` terminó con Success y el gestor de paquetes confirmó la 102 de `com.orangefamily.photossync.pc244test`. El PNG privado conservó su SHA-256 y siguen presentes las bases de Room y WorkManager.

La aplicación convirtió la sesión sintética existente en renovable. Se adelantó su vencimiento en PostgreSQL desechable y se retiró la redirección ADB del backend aislado para inducir una conexión rechazada. Tras restablecer la redirección y relanzar la aplicación, la misma fila de sesión recuperó vigencia y seguía sin revocar. La evidencia procede de PostgreSQL, sin capturar credenciales.

El Pixel volvió a quedar bloqueado. Quedan pendientes las comprobaciones interactivas de revocación individual y global y TOTP. No había una cola poblada antes de actualizar y todavía falta almacenamiento multimedia aislado para acreditar reanudación de sincronización y ausencia de duplicados. La actualización de la APK de producción 1.8.3 sigue fuera de alcance.

### Paso 23 · Revocación, TOTP y preparación de subida

ADB inalámbrico confirmó la variante de pruebas 102 y la redirección HTTPS del laboratorio. El Pixel seguía con `deviceLocked=1` al iniciar y al terminar las comprobaciones. Se ejecutaron tres regresiones dirigidas contra PostgreSQL local: revocación del dispositivo seleccionado (paso 04), revocación global por restablecimiento público (pasos 06–07) y desafío TOTP común con Android compatible y heredado (pasos 15–16). Resultado: 3/3. Queda por observar cada resultado en la interfaz física con la cuenta sintética.

Para la subida, la variante solicita permisos de medios de Android y recorre MediaStore. El PNG privado existente no entra en ese escaneo. El Pixel solo tiene el usuario personal y no se concedió acceso a su biblioteca. El adaptador de almacenamiento existente admite un endpoint S3 configurable con direccionamiento por ruta y URLs firmadas para multipart. No se encontró un servicio S3 de laboratorio activo ni MinIO, Docker, Podman o LocalStack disponibles en el host.

Procedimiento de prueba preparado: usar un perfil Android aislado que contenga solo medios sintéticos. Conectar exclusivamente el backend de laboratorio a un bucket de pruebas con credenciales propias y comprobar que el Pixel alcanza tanto la API como el destino de las URLs multipart firmadas. Registrar el identificador de una subida pendiente y las partes aceptadas antes de cortar el acceso de la variante a ese destino. Restaurar el acceso, verificar la reanudación de la misma subida y comprobar que, tras repetir la sincronización, existe un solo registro remoto para el hash sintético. Hasta disponer del perfil y del almacén, la cola real y la deduplicación siguen pendientes.

### Paso 23 · Revocaciones y desafío TOTP en pantalla

Se reconectó ADB inalámbrico al puerto previamente emparejado, se restauró la redirección al HTTPS de laboratorio y se observó la vista Nube/Móvil en la APK 102. La revocación individual se ejecutó por la API de sesiones de la cuenta sintética, identificando únicamente Orange Photos · Android. Tras relanzar la variante, volvió el formulario con Email, Contraseña e Iniciar sesión. Se inició sesión de nuevo en el móvil para la siguiente prueba.

Se preparó un token sintético directamente en PostgreSQL desechable y se completó el restablecimiento público por su endpoint normal. La sesión web anterior devolvió 401 y, tras relanzar la variante, reapareció el formulario de acceso. El correo de restablecimiento queda fuera de esta prueba física.

Se activó TOTP para la cuenta sintética desde la API web. Con las credenciales correctas, la APK mostró Código de verificación e Introduce el código de verificación. Ante un valor inválido mostró El código no es válido o ya se ha utilizado. PostgreSQL confirmó cero sesiones Android activas para esa cuenta. Queda por observar el acceso con un código válido. No se guardaron secretos ni se aceptó la sugerencia de guardar las credenciales del gestor de contraseñas.

La cola real sigue pendiente de un espacio Android para medios sintéticos y de un destino S3 de laboratorio. No se repitieron regresiones ni se modificaron la instalación de producción, su biblioteca ni sus servicios.

### Paso 23 · TOTP válido y enlace Android de recuperación

En el laboratorio se preparó un enrolamiento TOTP nuevo para la cuenta sintética. Se relanzó la APK aislada 102, se confirmó un formulario inicial sin segundo factor y, tras enviar usuario y contraseña, apareció un desafío nuevo. Al introducir un código válido, se observaron las pestañas Nube y Móvil. PostgreSQL confirmó una sesión Android vigente y renovable. El reintento HTTP del mismo código con el contrato Android devolvió 401. Se eliminó el volcado temporal de la jerarquía de pantalla, sin guardar secretos en las evidencias.

El formulario Android ofrece una acción secundaria para abrir el acceso web existente, desde donde se solicita el enlace de recuperación. La URL es independiente de la API. Debug lee `orangeFamily.webRecoveryUrl` en `local.properties`, con valor vacío por defecto. Release admite `orangeFamily.releaseWebRecoveryUrl` y usa el acceso web de OrangeFamily por defecto. El enlace solo acepta destinos HTTPS sin usuario, parámetros ni fragmento. Si falta un destino válido, la aplicación explica que la recuperación no está configurada en ese entorno.

El backend aislado usa un certificado autofirmado de loopback incorporado a la variante Android de pruebas. Para validar el enlace y el regreso al móvil hace falta servir el acceso web de laboratorio por HTTPS con confianza del navegador del Pixel, enrutar /api al mismo laboratorio y habilitar un buzón sintético. Sigue pendiente configurar un destino S3 dedicado que el Pixel pueda alcanzar por las URLs de subida firmadas y un perfil o dispositivo de prueba con biblioteca sintética separada. No se concedió acceso a medios del perfil personal. El paso 24 incorpora la evidencia física TOTP y mantiene pendientes esas verificaciones y la preparación operativa D10.

La compilación `:app:assembleDebug` y las 29 pruebas de `:app:testDebugUnitTest` pasaron con Java JBR y Android SDK local. El artefacto debug del proyecto contiene el identificador base de la aplicación y se conservó como resultado de compilación. No se instaló en el Pixel. La prueba física del enlace requiere construir el overlay con el identificador PC244 de pruebas y configurar primero un destino web de laboratorio válido.

### Paso 23 · Candidata de recuperación y preparación del laboratorio

Se compiló e instaló por ADB inalámbrico la candidata de `com.orangefamily.photossync.pc244test`, versión `0.0.102-pc244` (102), SHA-256 `5da9d2292c1ec766597836468d8ba49d0f3229dde13e6eab6f711fe4a914da91`. Se verificó la misma firma que la candidata anterior y se confirmó la actualización mediante el gestor de paquetes. El PNG privado conservó su hash, las bases de Room y WorkManager seguían presentes y la pantalla de Ajustes mostró la sesión sintética activa tras actualizar.

Se sirvió React por HTTPS en loopback con /api apuntando al backend aislado. Desde el host, la portada y /api/health devolvieron 200 verificando el certificado explícitamente. ADB expuso la web al Pixel en `https://127.0.0.1:58444/`. Tras cerrar solo la sesión sintética, se pulsó He olvidado mi contraseña y Chrome abrió la URL correcta. Chrome mostró «La conexión no es privada». El certificado autofirmado del laboratorio sirve para el cliente de pruebas Android, pero Chrome no confía en él. No se pasó por alto el aviso. La captura SMTP reutilizó el arnés existente y verificó en memoria un enlace sintético para ese origen. Esa comprobación se hizo directamente con el servicio de correo y no acredita que el formulario haya enviado una solicitud ni que se haya restablecido una contraseña.

Para completar la recuperación hace falta proporcionar un origen HTTPS de laboratorio con certificado aceptado por Chrome o aprobar la instalación de una CA de laboratorio en un perfil Android aislado. La prueba multimedia requiere autorizar el aprovisionamiento de un bucket S3 dedicado, con credenciales limitadas y URL de subida accesible desde el Pixel, o proporcionar un servicio S3 de pruebas existente. El Pixel solo enumeró el perfil personal y la variante seguía sin permiso multimedia. No se creó una biblioteca en ese perfil. Pendientes la subida real, los cortes, la reanudación, la persistencia de una cola poblada y la comprobación de duplicados.

### Inventario de infraestructura de laboratorio

La web HTTPS, la API y PostgreSQL de pruebas siguen escuchando en loopback. La guía de staging indica que OrangeFamily carece de un entorno de staging configurado. No se encontró un túnel reutilizable en los procesos, ejecutables, configuración local revisada ni documentación del proyecto. No se habilitó un túnel público. Para continuar se necesita un origen HTTPS exclusivo de laboratorio con certificado público válido y una ruta autorizada a la web y API locales. Si se usa infraestructura compartida, la operación concreta es asignar un hostname de laboratorio, configurar su enrutamiento y restringir el acceso al ensayo.

No se encontró un destino S3 de laboratorio ni un emulador instalado. Se prepararon dos PNG sintéticos fuera de Git en el directorio de runtime `android-physical/synthetic-media`. Sus SHA-256 son `f2b1faa105508c5042a26b4a917f9e221b7f30ee008ab298b5b01a28ed0796b0` y `240511eb7aaf22b7350c71e5bf17d53cb3d29d979aec4fad38acaaa0cc081f14`. El Pixel sigue mostrando un único usuario personal. Para el ensayo de sincronización hacen falta un perfil o dispositivo de pruebas con MediaStore separado y un bucket S3 dedicado, con credenciales limitadas y destinos firmados accesibles desde ese entorno. Las imágenes permanecen en el ordenador. Los pasos 23 y 24 conservan su estado parcial y no se repitieron pruebas superadas.

## Cierre de desarrollo con reservas

Pasaron 17 casos de Node/PostgreSQL en la ejecución acumulada. El caso omitido de rollback pasó por separado usando la copia de `beb0271` mediante `PC244_ROLLBACK_BACKEND`. JVM 29/29, compilación debug, build React, ESLint dirigido y control de alcance superados. La comparación global contra `beb0271` conserva 239 errores y 4 avisos de base, con cero diagnósticos nuevos. Vite mantiene el aviso de tamaño de chunk. Verificadas las nueve huellas del prototipo y la del lockfile de referencia.

La aprobación del propietario cierra el desarrollo y deja pendientes los ensayos físicos de recuperación de contraseña y sincronización multimedia, y la validación operativa D10. La [preparación de integración](PC244-INTEGRATION-READINESS.md) recoge los archivos exactos y los requisitos de Git, backend, PostgreSQL y futura APK. No se realizó ninguna operación de entrega ni se ejecutó el paso 25.
