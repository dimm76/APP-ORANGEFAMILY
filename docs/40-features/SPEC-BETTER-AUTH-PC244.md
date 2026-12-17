# PC244 · Migración a Better Auth y continuidad de sesión Android

## TL;DR

Las familias seguirán entrando en OrangeFamily con sus cuentas y permisos actuales. Orange Photos conservará el acceso y los datos del móvil cuando se actualice, se reinicie o pase meses sin abrirse, siempre que el acceso siga siendo válido. En la web, la sesión podrá caducar después de un tiempo sin usarla.

Al cambiar la contraseña desde Ajustes, solo seguirá abierta la sesión que se está usando. Si se restablece una contraseña olvidada, se cerrarán todas las sesiones. El segundo paso de seguridad seguirá siendo opcional y también se podrá cerrar una sesión concreta desde la lista de dispositivos. Si un familiar pierde el acceso a su segundo paso, el propietario podrá restablecerlo desde Ajustes → Familiares después de comprobar personalmente su identidad. El familiar volverá a iniciar sesión con su propia contraseña y deberá configurar de nuevo el segundo paso para volver a usarlo. Las pantallas reales deberán verse y funcionar como las aprobadas, tanto en ordenador como en móvil.

Si la única persona propietaria pierde el acceso a su segundo paso, podrá usar un código de respaldo o una clave de emergencia guardada fuera de OrangeFamily. Si tampoco dispone de ellos, podrá autorizar una intervención puntual de Codex con otra credencial guardada fuera de OrangeFamily y del servidor. Después tendrá que configurar un segundo paso nuevo. Tener acceso al correo por sí solo no permite quitar el segundo paso.

## 1. Objetivo y fuentes

Migrar el motor de autenticación de OrangeFamily a Better Auth preservando las cuentas, los permisos, las sesiones válidas y el funcionamiento de Orange Photos. PC244 reúne backend, web y APK en un único workflow de desarrollo y una entrega coordinada en la fase General. La publicación Android mantiene su procedimiento y aprobaciones propios. [PC244 en DESK](https://app.orangedesk.net/app/tareas/35524349-ba3a-4554-b6c0-316b79a19c81)

Esta spec consolida D01–D10 y la revisión funcional y visual del prototipo corregido. La referencia reproducible de interfaz es el [prototipo React del worktree](../../prototypes/better-auth/README.md), en particular [Acceso](../../prototypes/better-auth/Access.jsx), [Ajustes](../../prototypes/better-auth/Account.jsx), [Navegación](../../prototypes/better-auth/Demo.jsx) y [Orange Photos](../../prototypes/better-auth/Android.jsx). La sección 3 fija la revisión de referencia por contenido, incluida la base Git y las huellas SHA-256. Los enlaces al prototipo requieren el worktree que lo contiene.

Node conserva autenticación, autorización, ownership y validación. React y Android consumen la misma API Node, con PostgreSQL como fuente remota. Se preservan el UUID de usuario, las relaciones con personas y familias, los permisos por módulo, los grants de álbumes y la proyección de identidad. Las rutas y respuestas que siguen consumiendo los clientes se conservan o se cubren con compatibilidad demostrada. [Reglas de arquitectura](../10-architecture/RULES.md) · [Familiares y acceso actual](family-members-and-auth.md)

```text
OrangeFamily web ─────┐
Orange Photos Android ├──> API Node ──> PostgreSQL
                      │    |-- Identidad y sesiones
                      │    `-- Autorización, permisos y ownership
APK anterior ─────────┘    (contrato HTTP heredado durante la transición)
```

## 2. Decisiones aprobadas

| ID | Requisito |
| --- | --- |
| D01 | Mantener el contrato HTTP antiguo y `of_session` hasta que el usuario autorice expresamente su retirada tras revisar el uso real. No fijar una retirada automática. Una sesión heredada caducada requiere otro factor válido. |
| D02 | Android renueva el acceso sin intervención y restaura la sesión tras cerrar y abrir, reiniciar, actualizar o pasar semanas o meses sin uso, si la credencial protegida sigue siendo legítima, sin exigir aperturas periódicas. Revocación, baja, incidente o pérdida del secreto protegido pueden requerir nuevo acceso. |
| D03 | El cierre ordinario revoca solo la sesión elegida. El restablecimiento de contraseña revoca todas las sesiones web y Android, las heredadas y las credenciales de renovación. |
| D04 | TOTP voluntario para todas las cuentas, incluidas las propietarias. Una sesión heredada válida y no revocada puede continuar tras activar TOTP. Toda nueva autenticación con TOTP activo exige completar el segundo factor, también al usar una APK antigua. Los códigos de recuperación se usan una sola vez. |
| D05 | El propietario autenticado y autorizado puede restablecer excepcionalmente el TOTP de un familiar de su familia desde Ajustes → Familiares, previa verificación personal de su identidad por un medio independiente. Se invalidan el factor anterior, sus códigos y todas las sesiones y renovaciones del familiar. La recuperación del propio propietario se rige exclusivamente por la vía separada de D09. |
| D06 | Validar una APK de prueba firmada en un dispositivo real con la APK actual y una sesión válida. Usar la misma firma e instalar con `adb install -r`, conservando los datos. Obtener aprobación humana antes de cambiar la versión y preparar la APK definitiva. |
| D07 | La sesión web caduca al alcanzar 30 días de inactividad. La actividad autenticada válida renueva el plazo de forma transparente y su referencia se actualiza con frecuencia controlada. Las revocaciones individuales y globales siguen vigentes. Android y la vigencia heredada de `of_session` conservan sus políticas. |
| D08 | Al cambiar correctamente la contraseña desde Ajustes, conservar exclusivamente la sesión que realiza el cambio. Revocar las demás sesiones web, Android y heredadas y sus credenciales de renovación. La revocación sigue vigente durante coexistencia, renovaciones concurrentes y rollback. Si falla el cambio, se mantienen contraseña y sesiones. El reset público sigue D03 y revoca todas las sesiones. |

| D09 | OrangeFamily tiene actualmente un único propietario. Su recuperación admite códigos TOTP de un solo uso, una clave de emergencia exclusiva del propietario generada previamente y custodiada fuera de OrangeFamily, y asistencia técnica autorizada como último recurso. La clave se genera de forma criptográficamente segura y OrangeFamily guarda exclusivamente su hash seguro como verificador. El primer uso válido la consume y exige configurar un TOTP nuevo y generar nuevas credenciales de recuperación. El acceso al correo por sí solo no permite desactivar TOTP. La asistencia verifica identidad por un medio independiente, deja auditoría sin secretos y no crea una vía permanente ni un endpoint público de desbloqueo. Se preservan las reglas de revocación D03 y D08. |
| D10 | El único propietario puede autorizar expresamente a Codex para que ejecute una recuperación técnica en el VPS con acceso administrativo temporal y limitado. Una credencial independiente, custodiada fuera de OrangeFamily y del VPS, acredita la identidad y firma la autorización para la cuenta, el entorno, el ejecutor y una intervención. Se revocan las sesiones y renovaciones. El propietario configura un TOTP nuevo y recibe credenciales de recuperación nuevas. Cada caso se audita sin secretos y termina sin acceso excepcional persistente. |

### 2.1 Compatibilidad de APK y TOTP

En la matriz, «válida» significa legítima y no revocada. Una sesión preexistente válida puede continuar tras activar TOTP. Si el usuario inicia una autenticación nueva, la existencia de una sesión anterior no permite omitir el desafío. No intercambiar una sesión caducada como prueba de identidad.

| APK | Sesión heredada | TOTP | Continuar sesión existente | Nuevo inicio de sesión |
| --- | --- | --- | --- | --- |
| Antigua | Válida | Desactivado | Continúa con el contrato heredado. | Se autentica con credenciales válidas. |
| Antigua | Válida | Activado | Puede continuar aunque TOTP se haya activado después. | Requiere TOTP o un código de recuperación válido. Si la APK no admite el desafío, se deniega el nuevo acceso y se dirige al flujo compatible. |
| Antigua | Caducada | Desactivado | Requiere un nuevo acceso. | Se autentica con credenciales válidas, sin reutilizar la sesión caducada. |
| Antigua | Caducada | Activado | Requiere un nuevo acceso. | Se exigen credenciales y segundo factor. Si la APK no admite el desafío, se deniega el nuevo acceso y se dirige al flujo compatible. |
| Nueva | Válida | Desactivado | Puede continuar o pasar a una sesión renovable mediante el flujo de transición validado. | Se autentica con credenciales válidas. |
| Nueva | Válida | Activado | Puede continuar o pasar al flujo de transición validado conservando la identidad de la sesión existente. | Se autentica con credenciales y segundo factor válido antes de emitir una nueva sesión. |
| Nueva | Caducada | Desactivado | Requiere un nuevo acceso. | Se autentica con credenciales válidas, sin reutilizar la sesión caducada. |
| Nueva | Caducada | Activado | Requiere un nuevo acceso. | Se autentica con credenciales y segundo factor válido antes de emitir una nueva sesión. |

Sin sesión previa se aplica la columna de nuevo inicio. La respuesta concreta para la APK antigua y los detalles del intercambio quedan para el spike. La decisión funcional de exigir el segundo factor ya está cerrada.

## 3. Contrato visual y de navegación

Aplicar la misma fidelidad exigida en OrangeTraining al trasladar el prototipo React a interfaces reales. Por cada pantalla aprobada, conservar su composición, componentes, jerarquía, orden, campos y etiquetas, espaciado, radios, alturas, foco, iconos, botones primarios y secundarios, mensajes, estados de validación y navegación. Respetar los puntos de cambio responsive, el orden de lectura y la posición de las acciones. Cualquier divergencia requiere revisión y aprobación explícita antes de incorporarla.

| Superficie | Referencia que se debe reproducir |
| --- | --- |
| Acceso público | Composición del acceso actual, con panel de marca y formulario en el orden aprobado para escritorio y móvil. Aplicar a todos los campos el patrón de Ajustes → Familiares: etiqueta, borde completo, radio, altura, separación y foco. Conservar mostrar u ocultar contraseña y las acciones primarias y secundarias aprobadas. |
| Seguridad de la cuenta | Dentro de Ajustes, Contraseña y Verificación en dos pasos se ven en dos columnas en escritorio y una en móvil, en ese orden. «Cambiar contraseña» abre el formulario autenticado con Contraseña actual, Nueva contraseña, Repetir nueva contraseña y las acciones de guardar y cancelar. Sesiones y dispositivos tiene su propia pantalla. |
| Sesiones y dispositivos | Lista con dispositivo, estado y cierre individual con confirmación. Las simulaciones de inactividad web y reset global se ejecutan desde los controles de revisión del prototipo. |
| Pérdida del segundo factor | La persona puede ver la situación de recuperación excepcional. El caso propietario de la demo refleja el estado que existía al aprobar aquella revisión. D09 aprueba los mecanismos funcionales. Su recorrido visual se concretará reutilizando los componentes actuales y se revisará antes de incorporar pantallas o estados que la referencia fijada no representa. El formulario público no permite declararse propietario. |
| Recuperación excepcional de un familiar | Incorporar la acción y su confirmación en la gestión del familiar seleccionado dentro de Ajustes → Familiares, reutilizando el layout, los componentes y los estilos existentes. Identificar al destinatario, mostrar los efectos del restablecimiento y pedir al propietario que confirme la verificación independiente. La acción utiliza la entrada de menú existente. |
| Orange Photos | Preservar el layout y los componentes nativos de acceso, biblioteca y ajustes representados por el prototipo. Trasladar los estados aprobados de recuperación de sesión, pérdida temporal de red, vuelta al acceso y continuidad de la cola. Los controles que fuerzan esos estados pertenecen a la demo. |

Reutilizar [Ajustes](../../src/features/settings/) y los estilos existentes de [UI compacta](../../src/shared/styles/od-compact-ui.css), [layout](../../src/app/app-layout.css) y [acceso](../../src/app/app-login.css). Mantener los estilos Ionic globales y el diseño nativo vigente. Los datos precargados, credenciales de prueba, enlaces simulados, botones para forzar estados y el selector «Prototipo · Escenarios» quedan limitados al entorno de revisión. Recuperación administrativa, Android y compatibilidad/reversión se revisan desde ese selector y quedan fuera de las nuevas entradas de Ajustes. La simulación administrativa conserva la revisión fijada del prototipo. Para materializar D05 se reutiliza la gestión real de Familiares. Si hace falta una divergencia respecto a lo aprobado, se somete a aprobación antes de alterar el prototipo o trasladarla a producción.

La evidencia visual exigida para aceptar la implementación es una comparación lado a lado de prototipo y pantalla real con el mismo estado, contenido equivalente y ancho. Revisar escritorio y móvil, ambos lados del cambio de columnas, foco por teclado y estados de error, confirmación y éxito. Para Android, revisar además las pantallas en el dispositivo de prueba. Registrar revisión, ancho o dispositivo, capturas, flujo recorrido y diferencias aprobadas.

### 3.1 Revisión visual fijada

La referencia corregida es el prototipo del worktree `codex/better-auth-prototype` sobre la base `beb0271fa98922653d95d520b4c46f1d068ee174`. Como los archivos del prototipo todavía no están versionados, las huellas de esta tabla fijan sus bytes exactos. Los componentes y estilos importados de la aplicación corresponden a esa base. El SHA-256 de `package-lock.json` es `06474003c9167f685cc630e448a0fcf61266ef2a54ce461cc1ffd15aeb5bd497`. [Arranque del prototipo](../../prototypes/better-auth/README.md)

| Archivo en `prototypes/better-auth/` | SHA-256 |
| --- | --- |
| `Access.jsx` | `998e91bc7a6a5713dce77673e9b9472342ca6be2e2c69a492b15273e9bc824b6` |
| `Account.jsx` | `d5aa10eacec5305cc8bae4304e1e52475ed643ef1ac38178fcc27a5d00cb6a73` |
| `android.css` | `4d22bff3ff5b1cb94db1bd5dc208fc57a1e7b13426b6615bd496fa6bb72a5609` |
| `Android.jsx` | `c5b0b0744cf381f3811ddbb21264c39559f34cadf44ffa4655b7447d7302bfa8` |
| `Demo.jsx` | `750edeb124ded9981c265d373ea4fff59c88e232decd9e8b940e2b7293ded09e` |
| `index.html` | `a428f19081d0a8fbb3d4fa7c96447d517cdcfca1c86ee3bdc3f5e25f333cc1a0` |
| `main.jsx` | `12d0940b8ac0770c6717eabe0c8e5d0356b2154660bda007e00ffabf54249f57` |
| `prototype.css` | `a258829421310c18c6015fffaf2a9d55974ef8b02cc5095519937d2c5f5eb6bf` |
| `vite.config.mjs` | `f74b7546089120d9ef44cd4a1edb5e2d2df528d651f76e9cdf2a84b429aacdd4` |

### 3.2 Evidencia visual reproducible

Reiniciar la simulación antes de cada recorrido. Usar los mismos anchos, estado y datos equivalentes en la comparación. Adjuntar las capturas lado a lado al verificar la implementación, con ancho, revisión y resultado por fila.

| Referencia | Cómo reproducirla | Qué debe verse |
| --- | --- | --- |
| V01 · Acceso y foco | Abrir inicio, recuperación, activación, reset, TOTP y código de respaldo a 1280 y 390 px. Recorrer con Tab los campos y las acciones. | Bordes completos, altura y radio del patrón de Familiares, foco visible, etiquetas en orden y botones de la aplicación. |
| V02 · Seguridad responsive | Abrir `#account` a 1280 y 390 px y a 881 y 880 px. | Dos columnas a 1280 y 881 px, una a 880 y 390 px. Contraseña precede a Verificación en dos pasos. El menú contiene solo las dos nuevas entradas acordadas. |
| V03 · Error y éxito de cambio | En Seguridad abrir «Cambiar contraseña». Enviar una contraseña actual incorrecta con los otros campos completos. Repetir con la contraseña de demo correcta y una nueva coincidente. | Error junto al formulario, orden de campos y foco utilizables, confirmación del cambio válido. La demo fijada acredita la interfaz. La revocación aprobada en D08 se acredita contra la implementación. |
| V04 · Confirmación individual | En `#sessions`, elegir «Cerrar sesión» en Otro dispositivo, cancelar, repetir y confirmar. | Pregunta de confirmación con el dispositivo correcto, acciones de cancelar y confirmar, y estado final «Sin sesión» solo en ese dispositivo. |
| V05 · Restablecimiento público | Abrir recuperación desde el acceso, enviar la solicitud y abrir el enlace de prueba. Guardar una contraseña de prueba válida y abrir Sesiones desde el selector. | Aviso previo de cierre global, confirmación en el acceso y sesiones cerradas en todos los dispositivos. |
| V06 · Escenarios Android y excepcionales | Abrir Android desde el selector, simular actualización, pérdida de red, reconexión y 401 definitivo. Abrir la pérdida del segundo factor y el caso propietario. | Estado de red y cola conservada, solicitud de nuevo acceso cuando corresponde y aviso de vía pendiente en la revisión fijada de la demo, sin autodeclaración del rol. Ese aviso no acredita la implementación de D09. En la implementación, repetir los casos Android en dispositivo físico. |

| V07 · Recuperación familiar · D05 | En la implementación, abrir Ajustes → Familiares como propietario, seleccionar un familiar y recorrer la confirmación, cancelación, rechazo sin verificación y éxito. | Confirmación vinculada al destinatario, componentes de Familiares y ausencia de nuevas entradas de menú. La simulación de la revisión fijada sirve de referencia del caso; la evidencia visual de la acción real se compara con el patrón existente de Familiares. |

La revisión anterior comprobó Seguridad a 1280 y 390 px, cambio de contraseña, revocación individual y reset global en el navegador. Los pasos de la tabla permiten reproducir y ampliar esa evidencia. La aceptación de la implementación requiere capturas comparadas y pruebas reales.

```text
Acceso público
|-- Inicio de sesión
|   `-- Reto TOTP, cuando esté activado
|       |-- Código del autenticador
|       `-- Código de recuperación
|           `-- Pérdida del segundo factor
|-- Activación por invitación
`-- Recuperación por correo
    `-- Enlace de restablecimiento

Ajustes
|-- Familiares (entrada existente)
|   `-- Familiar seleccionado: restablecer TOTP tras verificar identidad
|-- Seguridad de la cuenta
|   |-- Cambiar contraseña
|   `-- Verificación en dos pasos
`-- Sesiones y dispositivos
    `-- Confirmar cierre individual

Prototipo · Escenarios (solo revisión)
|-- Casos de acceso y Ajustes
|-- Recuperación administrativa y referencia visual del caso propietario
|-- Orange Photos y compatibilidad/reversión
`-- Forzar inactividad web o reset global
```

```mermaid
flowchart TD
    A["Acceso con credenciales válidas"] --> B{"¿TOTP activo?"}
    B -->|No| C["Sesión iniciada"]
    B -->|Sí| D["Reto de segundo factor"]
    D -->|TOTP o código de recuperación válido| C
    D -->|Sin autenticador ni códigos| E["Recuperación excepcional"]
    E --> F{"¿Cuenta propietaria?"}
    F -->|No| G["El familiar solicita ayuda al propietario"]
    G --> Q["El propietario verifica la identidad por un medio independiente"]
    Q --> R["Confirma el restablecimiento en Ajustes → Familiares"]
    R --> S{"¿Node autoriza actor, familia y destinatario?"}
    S -->|No| T["Denegar sin cambios"]
    S -->|Sí| U["Invalidar TOTP y códigos, revocar sesiones y renovaciones, auditar"]
    U --> V["El familiar vuelve a autenticarse con su contraseña"]
    V --> W["Configura de nuevo TOTP para volver a usarlo"]
    F -->|Sí| H["Usar clave de emergencia previamente guardada"]
    H -->|Clave válida y sin usar| X["Consumir la clave y exigir TOTP y credenciales de recuperación nuevos"]
    H -->|Clave ausente o no válida| Y["Sin desbloqueo por esta vía"]
    Y -->|Sin medios de recuperación disponibles| Z["Último recurso: intervención técnica autorizada"]
    Z --> AA{"¿Identidad verificada por un medio independiente?"}
    AA -->|Sí| AB["Recuperación asistida puntual y auditada"]
    AA -->|No| AC["Denegar el desbloqueo"]
    X -->|Configuración completada| AD["Recuperación de emergencia completada"]
    C --> I["Cambiar contraseña desde Ajustes"]
    I --> N{"¿Contraseña actual válida y cambio confirmado?"}
    N -->|Sí| O["Conservar la sesión actual y revocar las demás y sus renovaciones"]
    N -->|No| P["Conservar contraseña y sesiones"]
    C --> J["Cerrar una sesión individual"]
    K["Recuperación pública por correo"] --> L["Restablecer con enlace válido"]
    L --> M["Revocar todas las sesiones y renovaciones"]
```

```mermaid
stateDiagram-v2
    [*] --> Restaurar
    Restaurar --> SesionActiva: credencial legítima y renovación válida
    Restaurar --> SinRed: red, timeout, 5xx o respuesta incierta
    SesionActiva --> SinRed: fallo transitorio
    SinRed --> Restaurar: vuelve la conexión
    Restaurar --> NuevoAcceso: credencial revocada o inválida definitivamente
    SesionActiva --> NuevoAcceso: cierre, reset global o cambio de contraseña en otro dispositivo
    state "Sesión activa" as SesionActiva
    SesionActiva --> SesionActiva: 403 del recurso, conservar sesión
    state "Interrupción temporal · conservar credencial y cola" as SinRed
    state "Solicitar nuevo acceso" as NuevoAcceso
```

## 4. Criterios de aceptación

Cada fila expresa un escenario verificable. ST01–ST09 son los hitos ya documentados en PC244.

| ID | Dado | Cuando | Entonces |
| --- | --- | --- | --- |
| AC01 · Alta | Un propietario autorizado y una cuenta aún sin activar | Invita al familiar y este abre un enlace vigente | Se activa la cuenta prevista una sola vez. Los enlaces expirados o reutilizados se rechazan. El acceso público carece de autorregistro. |
| AC02 · Identidad | Cuentas existentes con UUID, roles, estados, memberships, módulos y permisos de álbum | Se ejecuta y se vuelve a ejecutar el backfill en un entorno de prueba | Se conservan identidades y relaciones sin duplicados. Cuentas pendientes, bloqueadas o deshabilitadas mantienen sus restricciones. |
| AC03 · Web · D03/D07 | Una cuenta activa con sesiones web y Android y un reloj controlado | Se prueba inicio, restauración, cierre individual y renovación justo antes, al alcanzar y después de los límites aprobados | La proyección de identidad es compatible, la caducidad por inactividad se aplica a la web y el cierre individual conserva otras sesiones. La sesión web usa cookies seguras y protección CSRF. |
| AC04 · Reset · D03 | Una solicitud pública y sesiones activas web, Android y heredadas, con ambos motores y renovaciones en curso | Se completa un restablecimiento con enlace válido | El enlace caduca y se consume una vez. Ambos motores rechazan todas las sesiones y renovaciones revocadas, aun con renovaciones concurrentes o después de revertir el backend. La solicitud no revela si existe la cuenta y el envío real se acredita en entorno controlado. |
| AC05 · Protección | Solicitudes legítimas y excesivas con reloj y contadores controlados | Se prueban acceso, recuperación y TOTP justo por debajo, en el límite y por encima, con solicitudes concurrentes y tras agotar la ventana | Los límites aprobados por origen y ruta se aplican de forma reproducible, también bajo concurrencia. Los registros evitan secretos y datos sensibles. |
| AC06 · Legado · D01/D04 | APK antigua y nueva, sesiones válidas o caducadas y cuentas con TOTP activo o inactivo | Se ejecuta cada fila de la matriz 2.1 para continuidad y nuevo acceso | Los resultados coinciden con la matriz. Activar TOTP permite continuar una sesión heredada válida sin conceder una nueva sesión sin segundo factor. La retirada espera autorización expresa del usuario tras verificar el uso real. |
| AC07 · Actualización física · D06 | Un móvil real con la APK anterior, sesión válida y datos locales | Se instala la APK de prueba con la misma firma mediante `adb install -r` | Se preservan instalación, sesión válida, almacenamiento cifrado, Room, WorkManager y datos. La aprobación humana antecede al cambio de versión y a la publicación. |
| AC08 · Persistencia · D02/D03/D08 | Una APK compatible con credencial legítima, renovable y almacenada de forma protegida | Se reabre o se actualiza tras semanas o meses sin abrir la APK, reinicios o interrupciones de la renovación | Restaura la sesión sin login por mera inactividad ni aperturas periódicas. Se acredita la renovación segura, la protección frente a reutilización indebida, la consistencia con renovaciones concurrentes e interrumpidas y la revocación efectiva por dispositivo o cuenta cuando corresponda. |
| AC09 · Red y revocación · D02/D03/D08 | Un móvil con trabajo pendiente | Se induce cada respuesta de la tabla 4.2 y después se recupera el servicio | Se conserva o se descarta la credencial según el resultado acreditado y se preserva el trabajo pendiente. La reanudación evita duplicaciones. |
| AC10 · Autorización | Usuarios de familias distintas, invitados y cuentas con permisos diferentes | Consultan o modifican recursos desde web y Android | Node aplica identidad, membership, permisos, grants y ownership en cada operación. Responde con 401 ante ausencia de sesión válida y con 403 cuando la sesión carece de autorización, según el contrato vigente. |
| AC11 · Fotos | Álbumes, fotos y sincronizaciones previas, incluidas subidas multipart pendientes | Se actualiza la APK y se reanuda el trabajo | Se conservan álbumes, permisos, fotos, deduplicación, reanudación, multipart y acceso con enlaces firmados. |
| AC12a · Activación y desactivación TOTP · D04 | Una cuenta familiar o propietaria | Solicita activar o desactivar voluntariamente TOTP y completa o falla la comprobación correspondiente | Solo una comprobación válida permite modificar el factor. Tras activarlo, las nuevas autenticaciones aplican la matriz 2.1. |
| AC12b · Códigos de recuperación · D04 | Una cuenta con TOTP y un código de recuperación sin usar | Presenta el código correctamente y vuelve a presentarlo, incluso de forma concurrente | Solo un uso autoriza acceso. Las demás solicitudes se rechazan. |
| AC12c · Recuperación familiar · D05 | Un propietario autenticado y autorizado y un familiar de su familia que ha perdido el acceso a su segundo factor | En Ajustes → Familiares selecciona al destinatario, confirma que ha verificado personalmente su identidad por un medio independiente y solicita el restablecimiento | Node comprueba rol, pertenencia familiar, identidad del destinatario y autorización. Si las comprobaciones son válidas, invalida el TOTP anterior y todos sus códigos de recuperación, y revoca todas las sesiones web, Android y heredadas del familiar junto con sus credenciales renovables. El familiar debe volver a autenticarse con su propia contraseña y configurar TOTP antes de volver a usarlo. La auditoría registra actor, destinatario, fecha, alcance y constancia de verificación, sin almacenar secretos ni documentación sensible innecesaria. La contraseña se conserva y el propietario no obtiene acceso a la cuenta. Si falta autorización o confirmación de identidad, o el destinatario es ajeno a la familia o es la propia cuenta propietaria, se deniega sin modificar factor ni sesiones. |
| AC12d · Vías separadas del propietario · D09 | El único propietario tiene TOTP activo y pierde su autenticador | Intenta recuperar el acceso | Puede usar un código TOTP de respaldo de un solo uso conforme a AC12b, una clave de emergencia previamente emitida o, si carece de ambos medios, la vía técnica asistida. Ajustes → Familiares no puede restablecer su cuenta. |
| AC12e · Clave de emergencia válida · D09 | El propietario tiene una clave previamente generada con un generador criptográficamente seguro y custodiada fuera de OrangeFamily | La presenta en un intento legítimo de recuperación | OrangeFamily verifica el hash seguro y consume la clave. Para completar la recuperación se exige configurar un TOTP nuevo y generar nuevas credenciales de recuperación. El TOTP y los códigos anteriores se invalidan al sustituirlos. La clave original no se almacena ni se registra. Se audita el resultado sin secretos. |
| AC12f · Reutilización de clave · D09 | Una clave de emergencia ya consumida | Se presenta de nuevo, también después de revertir el backend | Se rechaza sin modificar el factor, las credenciales ni las sesiones. El resultado queda auditado sin registrar la clave. |
| AC12g · Clave incorrecta o acceso solo al correo · D09 | Un intento aporta una clave incorrecta o solo demuestra acceso al correo, aunque se haya completado un reset público de contraseña | Se solicita quitar o sustituir TOTP | Se deniega la recuperación del factor. Una clave incorrecta no consume la válida. El reset público mantiene TOTP y aplica la revocación global de D03. Los eventos relevantes quedan auditados sin secretos. |
| AC12h · Concurrencia · D09 | Una clave válida se presenta en varios intentos simultáneos | Los intentos compiten por verificarla y consumirla, o se interrumpe la operación | Como máximo uno obtiene el derecho a completar la recuperación. Los demás intentos no desactivan TOTP ni habilitan acceso. Una interrupción no devuelve la clave consumida a un estado reutilizable. Se preservan las revocaciones de D03 y D08 durante la coexistencia y el rollback. |
| AC12i · Recuperación técnica asistida · D09/D10 | El propietario solicita y autoriza recuperación tras perder sus medios y aporta una autorización firmada con la credencial independiente previamente registrada | Codex presenta la autorización mediante acceso administrativo temporal | Se consume una única autorización vigente para el entorno, el propietario, el ejecutor y la revisión observada. Se revocan las sesiones web, heredadas y renovables, y se exige nuevo TOTP y credenciales nuevas. Inicio y cierre quedan auditados sin secretos. No se emite sesión ni queda acceso excepcional persistente. |
| AC12j · Denegación, repetición e interrupción · D10 | La firma, entorno, cuenta, actor, revisión o vigencia no corresponden, o se presenta una autorización consumida | El ejecutor intenta iniciar o repetir la operación | No cambian factor, sesiones ni continuación. Dos autorizaciones para una misma revisión no pueden reemplazarse entre sí. Si se desconoce el resultado tras la escritura, se consulta auditoría y el propietario retoma el mismo enrolamiento con su código y contraseña vigente. |
| AC13 · Migración y reversión · D01/D03/D08 | Datos, sesiones válidas y revocadas emitidas por ambos motores y renovaciones en curso | Se aplica la migración incremental y se ensaya revertir el backend | Se conservan datos y sesiones heredadas legítimas sin revocación masiva. Las revocaciones siguen vigentes para ambos motores después de revertir. Queda demostrado y registrado el comportamiento de las nuevas sesiones legítimas que sigan activas. |
| AC14 · Evidencias | El cambio integrado en un único workflow | Se verifica contra la spec | Quedan resultados reproducibles de Node, React y Android, recorrido de usuario, revisión de seguridad y adversarial y evidencia visual, sin bloqueantes abiertos. |
| AC15 · Entrega · D01/D06 | Una entrega coordinada con CI, matriz de compatibilidad y APK de prueba firmada | Se recorre la secuencia de la sección 5 | Hay evidencia de compatibilidad, validación física humana antes del bump, publicación compatible con el backend activo, comprobaciones de salud y plan de reversión. Integración, producción y APK definitiva requieren sus autorizaciones. |
| AC16 · Cambio autenticado · D08 | Un usuario autenticado con una sesión actual y otras sesiones activas en distintos dispositivos, incluidas sesiones heredadas y credenciales de renovación | Cambia correctamente su contraseña desde Ajustes proporcionando la contraseña actual | Conserva únicamente la sesión desde la que realizó el cambio. Todas las demás sesiones y sus credenciales de renovación quedan revocadas en ambos motores y no recuperan acceso, tampoco durante una renovación concurrente o después de revertir el backend. |
| AC16n · Cambio fallido · D08 | Un usuario autenticado con contraseña y sesiones activas | Introduce una contraseña actual incorrecta o el cambio falla | La contraseña y todas las sesiones y credenciales de renovación mantienen su estado previo. Se informa del error dentro de Ajustes. |
| AC17 · Fidelidad y navegación | La revisión del prototipo fijada en 3.1 y los recorridos de 3.2 | Se comparan prototipo e implementación a los mismos anchos y estados, incluidos error, foco y confirmación | La evidencia visual y funcional demuestra que se conservan layout, campos, botones, estilos, respuesta al ancho y navegación. Las únicas nuevas opciones de Ajustes son Seguridad de la cuenta y Sesiones y dispositivos. Los controles de simulación quedan fuera del producto. |

### 4.1 Escenarios de revocación y rollback

| Escenario | Dado | Cuando | Entonces |
| --- | --- | --- | --- |
| Reset global · AC04 | Sesiones web y Android emitidas por ambos motores y credenciales de renovación activas | Se completa el reset público | Ambos motores rechazan todas las sesiones y renovaciones de la cuenta, incluida la sesión del dispositivo usado para restablecer. Otras cuentas conservan sus sesiones legítimas. |
| Renovación concurrente · AC04/AC08/AC16 | Una renovación está en curso antes de confirmar un reset público o un cambio autenticado en otro dispositivo | Se confirma la operación y la renovación termina antes o después de esa confirmación | Tras la confirmación, ningún resultado de la renovación conserva u otorga acceso a una sesión revocada. El reset conserva cero sesiones. El cambio autenticado conserva solo la sesión que lo realizó. |
| Rollback · AC13/AC16 | Se han completado reset y cambio autenticado en cuentas de prueba distintas, con sesiones y renovaciones revocadas en ambos motores | Se revierte el backend y se vuelven a presentar las credenciales anteriores | Todas las revocaciones siguen vigentes. Una sesión heredada válida de control permanece operativa. Se registra por separado la continuidad de las sesiones nuevas legítimas, incluida la sesión conservada por D08. |
| Fallo del cambio · AC16n | Otras sesiones y renovaciones siguen activas y se conoce la contraseña anterior | Se simula error de validación o de persistencia durante el cambio autenticado | Se acredita que no se guardó una contraseña nueva ni se revocaron sesiones. |

### 4.2 Resultados de Android ante interrupciones

| Dado | Cuando | Entonces |
| --- | --- | --- |
| Una credencial legítima y trabajo pendiente | Hay fallo de red, timeout o respuesta 5xx | Se conserva la credencial protegida y la cola. Se muestra un estado temporal y se permite reanudar al recuperar servicio. |
| Una solicitud de renovación o subida en curso | La respuesta se pierde o queda incierta después de enviar la solicitud | Se conserva la cola y se reconcilia el estado con el servidor antes de confirmar el resultado. La recuperación mantiene una credencial legítima utilizable y evita duplicar subidas. |
| Una sesión sin validez, revocada o irrecuperable | Node devuelve un 401 definitivo confirmado por el contrato de autenticación | Se abandona la credencial inválida y se solicita nuevo acceso. La cola se conserva para reanudar con la identidad autorizada. |
| Una sesión válida sin permiso sobre un recurso | Node devuelve 403 | Se muestra el problema de acceso al recurso y se conserva la sesión. La tarea afectada queda detenida hasta recuperar permiso, sin borrar datos locales. |

### 4.3 Recuperación familiar desde Ajustes → Familiares

1. El familiar solicita ayuda al propietario de OrangeFamily. El propietario comprueba personalmente que se trata del familiar correcto por un medio independiente. Una sesión abierta, el acceso al correo o la declaración del solicitante por sí solos son insuficientes.
2. El propietario autenticado abre Ajustes → Familiares, selecciona al familiar y confirma que ha verificado su identidad y que desea restablecer el segundo factor. La confirmación identifica al destinatario y explica que se invalidarán sus códigos y se cerrarán sus sesiones.
3. Node obtiene al actor de la sesión, identifica al destinatario a partir del familiar seleccionado y vuelve a comprobar rol de propietario, pertenencia a la familia y autorización sobre esa cuenta. Si falta la confirmación o alguna comprobación falla, se deniega sin cambios. No se permite aplicar el flujo a la cuenta del propio propietario.
4. Si se autoriza, se invalidan el TOTP y todos los códigos de recuperación del familiar. Se revocan sus sesiones web, Android y heredadas y las credenciales de renovación en ambos motores. Los dispositivos anteriores no mantienen acceso ni lo recuperan con una renovación concurrente o tras revertir el backend. La contraseña se conserva y el propietario no recibe acceso a la cuenta.
5. Node registra actor, destinatario, fecha, alcance y constancia de verificación con los datos imprescindibles. El familiar vuelve a autenticarse con su contraseña y configura un nuevo TOTP antes de volver a usar ese factor.

La recuperación de la cuenta propietaria sigue la vía independiente de D09.

### 4.4 Recuperación de emergencia del propietario

1. **Código de recuperación TOTP.** Completa el segundo factor con un código de respaldo todavía válido. El código se consume al usarlo, también si se presentan varios intentos concurrentes.
2. **Clave de emergencia.** Se prepara antes de necesitarla, es exclusiva del propietario y se guarda fuera de OrangeFamily. El sistema genera la clave con seguridad criptográfica y conserva exclusivamente su hash como verificador. El primer uso válido la consume. El flujo exige configurar un TOTP nuevo y generar nuevas credenciales de recuperación antes de completarse.
3. **Asistencia técnica.** Se reserva para cuando no quedan códigos ni clave de emergencia. Exige una intervención autorizada, acotada al caso y con verificación independiente de identidad. Debe quedar auditada y no puede dejar un acceso reutilizable ni un endpoint público de desbloqueo.

Un reset por correo cambia la contraseña y revoca todas las sesiones según D03. TOTP permanece activo. Un cambio autenticado de contraseña mantiene exclusivamente la sesión que realizó la operación según D08. Ningún mecanismo de D09 puede devolver acceso mediante una sesión o credencial de renovación revocada por esas operaciones. Registrar emisión, consumo, rechazo e intervención cuando corresponda, con actor o cuenta, fecha, alcance y resultado disponibles, sin incluir claves, códigos, semillas TOTP ni otros secretos.

### 4.5 Recuperación asistida D10

El propietario firma el caso en su equipo con una credencial distinta de la clave D09. Codex presenta la autorización a un comando administrativo limitado. Node verifica y aplica la transición en PostgreSQL. El propietario retoma la continuación D09 en el formulario existente con un código privado diferente de la credencial de firma y con su contraseña. El procedimiento completo de preparación, revocación y cierre consta en el [ADR D10](../decisions/PC244-d10-assisted-owner-recovery.md).

```mermaid
sequenceDiagram
    participant P as Propietario
    participant C as Codex autorizado
    participant N as Node administrativo
    participant D as PostgreSQL
    P->>C: Solicitud expresa y autorización firmada
    C->>N: Comando temporal del caso
    N->>D: Consumir autorización, revocar y auditar
    P->>N: Continuar por el flujo existente con contraseña y código
    N->>D: Confirmar TOTP nuevo y registrar el cierre
```

## 5. Hitos en el workflow de PC244

```text
PC244
|-- ST01 Inventario y contrato de compatibilidad
|-- ST02 Spike de Better Auth e integración técnica
|-- ST03 Persistencia y migración de identidad y credenciales
|-- ST04 Sesiones coexistentes y renovación transparente
|-- ST05 React: autenticación y recuperación
|-- ST06 APK Orange Photos: persistencia y renovación
|-- ST07 Seguridad avanzada y MFA TOTP
|-- ST08 Pruebas integrales y revisión adversarial
`-- ST09 Publicación coordinada y cierre
```

Los hitos se ejecutan dentro de los 15 pasos oficiales de PC244. El paso actual es la spec con TL;DR. Los siguientes pasos de revisión, plan, implementación y entrega mantienen la trazabilidad a los criterios anteriores. [PC244 en DESK](https://app.orangedesk.net/app/tareas/35524349-ba3a-4554-b6c0-316b79a19c81) · [Workflow del repositorio](../20-development/AI_AGENT_WORKFLOW.md)

### 5.1 Matriz de trazabilidad

| Hito | Decisiones | Criterios |
| --- | --- | --- |
| ST01 · Inventario y compatibilidad | D01–D10 | AC01–AC04, AC06, AC08–AC10, AC12a–j, AC13, AC16/AC16n |
| ST02 · Spike de integración | D01, D02, D04, D07–D09 | AC03, AC05, AC06, AC08, AC12a, AC12e–i, AC13, AC16/AC16n |
| ST03 · Migración de identidad y credenciales | D01, D03, D05, D08, D09 | AC02, AC04, AC10, AC12c, AC12e–h, AC13, AC16/AC16n |
| ST04 · Sesiones coexistentes | D01–D05, D07, D08 | AC03, AC04, AC06, AC08, AC09, AC12c, AC13, AC16/AC16n |
| ST05 · React y acción en Familiares | D03–D05, D07–D10 | AC01, AC03, AC04, AC12a–j, AC16/AC16n, AC17 (V07) |
| ST06 · APK Orange Photos | D01–D04, D06, D08 | AC06–AC11, AC13, AC16, AC17 |
| ST07 · TOTP y seguridad | D03–D05, D07–D10 | AC04, AC05, AC06, AC10, AC12a–j, AC16/AC16n |
| ST08 · Verificación integral y adversarial | D01–D10 | AC01–AC14, incluidos AC12a–j, AC16/AC16n y AC17 |
| ST09 · Publicación coordinada y cierre | D01, D03, D06, D08 | AC06, AC07, AC13–AC15, AC16 |

### 5.2 Orden de compatibilidad y publicación

1. Acreditar en un entorno autorizado el backend compatible con ambas generaciones de APK y el contrato heredado. Ensayar migración y rollback, preservando sesiones legítimas y revocaciones.
2. Sobre un backend compatible, probar una APK release firmada con la versión publicada vigente. Instalarla con la misma firma mediante `adb install -r` sobre la instalación real, sin borrar datos. Obtener el OK físico explícito antes del bump.
3. Tras las autorizaciones de integración y producción, habilitar y comprobar el backend compatible en el entorno de publicación antes de ofrecer la nueva APK. Verificar acceso y sesiones desde ambas versiones y health checks. Si el backend falla, detener la publicación de la APK y aplicar el rollback ensayado.
4. Tras el OK físico y con backend compatible verificado, seguir el bump e integración del procedimiento Android, construir la APK definitiva desde el SHA aprobado de `main`, validar la vía de instalación o actualización aplicable y acreditar los cuatro hashes antes del registro de release.
5. Supervisar continuidad, sincronización y uso heredado. Mantener `of_session` hasta que el usuario autorice expresamente retirarlo tras revisar el uso real. Los pasos forman una única entrega coordinada de PC244. [Procedimiento Android](orange-photos/ANDROID_RELEASE_WORKFLOW.md)

## 6. Decisiones técnicas pendientes

- Fijar versión y comprobar capacidades reales de Better Auth con Express, Node y PostgreSQL. Resolver ESM/CommonJS, orden del middleware, preservación del UUID e integración con los hashes `scrypt$v1` existentes.
- Definir el protocolo Android de intercambio, protección local, rotación, concurrencia, revocación y recuperación tras interrupciones. Precisar la respuesta compatible cuando una APK anterior no soporte el reto TOTP.
- Documentar la cadencia técnica de renovación web y probar las fronteras de D07 con fixtures temporales reproducibles. Fijar y probar los umbrales, ventanas, dimensiones de conteo y recuperación tras bloqueo de acceso, recuperación y TOTP antes de cerrar AC05.
- Diseñar y demostrar en ambos motores la consistencia del cambio de credenciales y de las revocaciones bajo concurrencia, errores de persistencia y rollback para D03, D05 y D08. Para D05, concretar el contrato de la acción en Familiares, la invalidación coordinada del factor y sus códigos y la constancia mínima de verificación, acceso y retención del registro de auditoría.
- Definir medición de uso del contrato antiguo sin guardar credenciales ni datos sensibles. Ensayar rollback y determinar el comportamiento de las sesiones nuevas y sus renovaciones.

- Para D09, validar en el spike el formato y la entropía de la clave, el hash y sus parámetros, la emisión y sustitución, y el consumo atómico frente a concurrencia, interrupción y rollback. Definir cómo se limita la recuperación hasta completar el nuevo TOTP y las nuevas credenciales, qué sesiones preexistentes revoca la recuperación en sí y cómo se preservan D03 y D08 en ambos motores.
- Aprovisionar y comprobar fuera de producción el comando de acceso temporal restringido, el enrolamiento independiente de la clave pública y la retención de auditoría de D10 conforme a su [procedimiento](../decisions/PC244-d10-assisted-owner-recovery.md).

### 6.1 Decisiones funcionales abiertas

- Aprobar visualmente los nuevos estados de D09/D10. Cada operación real de D10 mantiene su autorización expresa y requiere completar la preparación operativa antes de ejecutarla.
- Decidir si se retira el respaldo heredado únicamente cuando haya evidencia del uso real. La retirada requiere autorización expresa del usuario.
- La continuidad específica de sesiones nuevas legítimas durante un rollback requiere evidencia. Cualquier límite visible para el usuario se somete a aprobación antes de prometer esa continuidad. D03 y D08 ya fijan el alcance de las revocaciones.

## 7. Fuera de alcance

- Autorregistro público, cambios en el modelo familiar o de permisos, API paralela para Android y reutilización de lógica de negocio de OrangeDesk.
- Rediseño de Acceso, Ajustes u Orange Photos, cambios globales de Ionic y traslado a producción de controles simulados, datos ficticios o navegación del selector.
- TOTP obligatorio, caducidad Android por mera inactividad, retirada automática del legado y activación de la asistencia técnica del propietario antes de aprobar y probar su procedimiento operativo.
- Refactorizaciones ajenas a PC244 y nuevos workflows de desarrollo para la APK.
- Esta entrega documental no inicia implementación, migraciones, integración, publicación de APK ni despliegue. Cualquier operación de entrega posterior requiere su autorización.
