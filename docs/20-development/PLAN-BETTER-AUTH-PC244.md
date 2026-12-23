# PC244 · Plan incremental de Better Auth

## 1. Walking skeleton · Acceso real con una cuenta existente

**Resultado del primer paso.** Una cuenta de prueba ya existente entra desde la pantalla web actual, obtiene una sesión real de Better Auth a través de Node y abre un recurso autorizado con su identidad habitual. La APK anterior, con una sesión heredada válida de esa misma cuenta ya establecida, sigue leyendo un recurso permitido por la misma API. PostgreSQL conserva la identidad y las relaciones de la cuenta.

| Capa | Mínimo que queda como base |
| --- | --- |
| PostgreSQL | Cuenta existente y fixture con familia, permiso y recurso. Usar persistencia real de sesiones en una base desechable y el mínimo vínculo necesario con el UUID existente. |
| Node | Montar Better Auth en el arranque real, validar una credencial existente y resolver la sesión al UUID y a la autorización de negocio vigentes. Conservar el acceso con `of_session` por el contrato que ya consume la APK antigua. |
| React | Reutilizar la pantalla de acceso y su cliente de API. Obtener la sesión real y abrir una vista protegida que ya exista. |
| Android | Usar la APK anterior y su API actual para confirmar continuidad de una sesión válida. El cliente nuevo y su renovación transparente se incorporan después. |

Antes de elegir el mínimo montaje, comprobar en este mismo paso la integración con Express, PostgreSQL, CommonJS/ESM y el orden del middleware, el enlace al UUID y el tratamiento del hash existente. Fijar la versión a partir de ese resultado. Si no puede validarse la cuenta real de prueba o mantener el consumidor heredado, detener ese recorrido y resolver el obstáculo dentro del paso. El resultado del spike que funciona se integra en el recorrido definitivo.

**Qué se puede probar al terminar.** En un entorno local con PostgreSQL, abrir la pantalla real, entrar con la cuenta de prueba, recargar y verificar que la vista protegida conserva identidad y permisos. Repetir con contraseña incorrecta y con un recurso de otra familia: sin sesión la API devuelve 401 y, con una sesión válida sin permiso, 403 conforme al contrato. Después de habilitar el nuevo recorrido web, abrir la APK anterior con la sesión heredada preexistente y comprobar que el recurso sigue disponible sin nuevo login. La evidencia distingue qué motor emite la sesión web y cuál valida la heredada. Se cubre una parte de AC02, AC03, AC06 y AC10.

Este recorrido debe seguir pasando tras cada incremento. Al cerrar un paso, su capacidad debe quedar conectada a un punto de entrada usado por la aplicación o por el procedimiento operativo correspondiente. La preparación de datos y la infraestructura mínima se entregan con la primera capacidad que las consume. El trabajo ocurre sobre la misma base dentro del workflow de [PC244](https://app.orangedesk.net/app/tareas/35524349-ba3a-4554-b6c0-316b79a19c81). La [spec reconciliada](../40-features/SPEC-BETTER-AUTH-PC244.md) define las decisiones y los criterios completos.

## 2. Incrementos integrados

Cada fila añade una capacidad concreta encima de la anterior. Al terminar, repetir el walking skeleton y la prueba dirigida indicada. Si falla el recorrido anterior, corregir el incremento antes de avanzar. Los AC se cierran cuando todas las filas que los cubren aportan evidencia.

| Paso | Capacidad que queda integrada | Qué se puede probar al terminar | Criterios |
| --- | --- | --- | --- |
| 02 | Incorporar las identidades existentes al recorrido mediante la migración incremental y el backfill. | Ejecutar dos veces sobre datos de prueba con roles, memberships y grants. Iniciar sesión con cuentas migradas y comprobar UUID, permisos, ausencia de duplicados y rechazo de cuentas no habilitadas. | AC02, AC10, AC13 |
| 03 | Cerrar una sola sesión desde el punto de entrada real de cierre de sesión. | Abrir dos sesiones web y una heredada. Cerrar una y comprobar por API que las otras dos conservan acceso y la cerrada lo pierde. | AC03, AC06 |
| 04 | Revocar un dispositivo seleccionado desde Ajustes → Sesiones y dispositivos, con la lista y la confirmación aprobadas. | Seleccionar otro dispositivo, cancelar y volver a confirmar. Comprobar el estado de cada dispositivo y el rechazo de la credencial cerrada. Comparar confirmación y foco con el prototipo. | AC03, AC17 |
| 05 | Aplicar renovación y caducidad por inactividad a la sesión web. | Con reloj controlado, probar renovación y acceso justo antes, al alcanzar y después del límite aprobado. Verificar cookies y CSRF en el recorrido. | AC03 |
| 06 | Activar a un familiar desde la invitación real del propietario. | Generar una invitación en Familiares, seguir el enlace y entrar con la cuenta activada. Probar enlace vencido, reutilización y ausencia de alta pública. Comparar formulario y errores con el prototipo. | AC01, AC17 |
| 07 | Restablecer la contraseña olvidada con revocación global. | Solicitar el correo en un entorno controlado, consumir el enlace y verificar que solo la contraseña nueva permite un nuevo acceso. Probar caducidad, uso único, respuesta que no revela cuentas y rechazo de sesiones web y heredadas en ambos motores. Repetir la prueba con las renovaciones Android cuando existan. | AC04, AC17 |
| 08 | Cambiar la contraseña desde Ajustes con la regla D08. | Confirmar la contraseña actual y comprobar que solo sobrevive la sesión que realizó el cambio. Probar contraseña actual incorrecta y fallo de persistencia sin cambios de contraseña ni sesiones. Repetir con las renovaciones Android cuando existan. | AC16, AC16n, AC17 |
| 09 | Aplicar límites de intentos en los flujos ya conectados de acceso y recuperación. | Con reloj y solicitudes controladas, probar por debajo, en y por encima del umbral, con concurrencia y tras el fin de la ventana. Revisar registros sin secretos. Extender las mismas pruebas al desafío TOTP al incorporarlo. | AC05 |
| 10 | Incorporar la primera sesión de la APK compatible a la API Node y al almacenamiento protegido del dispositivo. | Entrar desde la APK compatible, cerrar y abrir, y leer una vista autorizada. En paralelo, comprobar que la APK antigua mantiene su contrato y que Node separa 401 de 403. | AC06, AC08, AC10 |
| 11 | Transferir una sesión heredada válida al recorrido de la APK compatible. | Actualizar la instalación controlada con una sesión válida y confirmar continuidad. Repetir con una sesión heredada caducada y comprobar que se solicita un nuevo acceso. | AC06, AC07 |
| 12 | Renovar la sesión Android al volver a usar la APK, incluidos periodos largos de inactividad. | Con reloj de prueba, volver después de meses sin aperturas y reiniciar el móvil. Confirmar renovación transparente con credencial legítima. Hacer competir una renovación con otra y con un cierre individual, un reset D03 y un cambio D08. Comprobar que ninguna operación restaura una sesión revocada. | AC03, AC04, AC08, AC16 |
| 13 | Preservar sesión y cola mediante un estado recuperable ante interrupciones. | Inducir fallo de red, timeout, 5xx y respuesta incierta. Recuperar la conexión, reconciliar renovación o subida y comprobar la cola y multipart sin duplicados. | AC08, AC09, AC11 |
| 14 | Solicitar un nuevo acceso cuando la credencial Android deja de ser válida definitivamente. | Inducir revocación, pérdida del secreto protegido o 401 definitivo y comprobar que se pide acceso conservando la cola. Probar por separado un 403 de recurso y comprobar que mantiene la sesión. | AC09, AC10 |
| 15 | Habilitar el ciclo opcional de TOTP, incluida la comprobación en el siguiente acceso. | Activar con prueba válida e intentar un nuevo acceso desde web y ambas APK. Recorrer la matriz de la spec con TOTP activo e inactivo, sesiones heredadas válidas y caducadas. Verificar que la APK antigua mantiene la sesión válida preexistente y que un inicio nuevo requiere el segundo factor. Desactivar con prueba válida y comprobar el rechazo de una comprobación incorrecta. | AC05, AC06, AC12a, AC17 |
| 16 | Usar códigos de respaldo de un solo uso en el desafío real. | Generar códigos, entrar con uno y repetirlo en serie y en paralelo. Exactamente una solicitud válida consigue acceso. Probar con una cuenta familiar y con el propietario. | AC12b, AC12d, AC17 |
| 17 | Restablecer el TOTP de un familiar desde Ajustes → Familiares. | Confirmar la verificación independiente y comprobar la invalidación del factor, códigos, sesiones y renovaciones del familiar en ambos motores. Rechazar intentos sin confirmación, por otro rol, fuera de familia o sobre el propietario. Comprobar que la contraseña y otras cuentas se conservan y que la auditoría omite secretos. | AC12c, AC17 |
| 18 | Recuperar al propietario con la clave de emergencia preparada previamente. Entregar emisión, consumo y nueva configuración como un único recorrido utilizable. | Emitir la clave, verificar que se custodia fuera de OrangeFamily y que el servidor conserva solo su hash. Recuperar con la clave correcta y exigir TOTP y credenciales nuevas para completar el acceso. Probar clave errónea, correo como única prueba, reutilización, concurrencia e interrupción. Comprobar las revocaciones D03 y D08 y la ausencia de secretos en auditoría. | AC12d–h |
| 19 | Habilitar el procedimiento técnico asistido, una vez aprobado. | En un entorno controlado, simular pérdida de ambos medios. Completar solo el caso autorizado y verificado de forma independiente, rechazar los demás y comprobar la auditoría y que el acceso excepcional se cierra sin dejar una vía pública. | AC12d, AC12i |
| 20 | Obtener evidencia del uso de `of_session` con las dos generaciones de APK operativas. | Generar tráfico de prueba de ambos clientes y comprobar que la observación distingue legado y cliente compatible sin registrar credenciales ni datos sensibles. Mantener el contrato activo hasta autorización expresa. | AC06 |

## 3. Cierre del mismo workflow

| Paso | Resultado | Qué se puede probar al terminar | Criterios |
| --- | --- | --- | --- |
| 21 | Acreditar la reversión del backend sobre el sistema integrado. | Ensayar una reversión en entorno controlado con sesiones válidas y revocadas de ambos motores. Comprobar que las heredadas legítimas siguen, que ninguna revocación de D03, D05 o D08 reaparece tras la reversión y que la clave D09 consumida sigue rechazada. Registrar el resultado real para sesiones nuevas legítimas. | AC04, AC12c, AC12f, AC13, AC16 |
| 22 | Acreditar fidelidad visual y navegación de la implementación web. | Ejecutar los recorridos V01–V07 de la spec con la revisión del prototipo fijada. Capturar los mismos estados y anchos, incluidos foco, error, confirmación y cambio de columnas. Revisar diferencias, y someter a aprobación los estados nuevos de D09. | AC14, AC17 |
| 23 | Acreditar continuidad en un dispositivo real con la APK firmada de prueba. | Con la versión publicada vigente y la misma firma, instalar mediante `adb install -r` sobre una instalación autorizada con sesión y datos. Verificar almacenamiento protegido, Room, WorkManager, álbumes, cola, multipart, reinicio, renovación y estados de red. Comparar pantallas nativas y obtener el OK humano antes del bump. | AC07–AC11, AC14, AC17 |
| 24 | Cerrar la verificación integral del cambio. | Consolidar los resultados de Node, React y Android, las pruebas como usuario, la revisión adversarial y las correcciones. Volver a ejecutar las regresiones afectadas y comprobar cada AC contra la evidencia acumulada. | AC14 |
| 25 | Preparar la entrega coordinada y acreditarla si está autorizada. | Con CI y SHA aprobados, comprobar compatibilidad del backend con ambas APK antes de ofrecer la nueva, comprobaciones de salud, monitorización y plan de reversión. Tras el OK físico, seguir el orden canónico de bump, construcción, comprobación de hashes y registro de release. | AC15 |

## 4. Decisiones que condicionan los pasos

- **Paso 01.** Confirmar versión, montaje en Express, compatibilidad del hash y vínculo al UUID. Registrar las decisiones que permitan conservar el recorrido inicial.
- **Pasos 05 y 09.** Fijar los límites, ventanas y condiciones de renovación web e intentos. El entorno de prueba debe poder controlar reloj y contadores.
- **Pasos 10–15.** Validar el contrato de intercambio y renovación Android, almacenamiento, consistencia al interrumpir la renovación y respuesta del cliente antiguo cuando no puede completar TOTP.
- **Pasos 18 y 19.** Aprobar el recorrido visual de D09, el alcance sobre las sesiones legítimas durante la recuperación, y quién autoriza y ejecuta la intervención. Resolver formato, entropía, hash y consumo atómico de la clave, estado previo a completar el nuevo TOTP y custodia de la evidencia de auditoría. El procedimiento asistido queda condicionado a su aprobación y prueba.
- **Pasos 21 a 25.** La continuidad concreta de sesiones nuevas durante una reversión requiere evidencia. La prueba física y el OK humano preceden al bump. Integración, operaciones de producción, publicación y retirada del legado requieren sus autorizaciones. [Secuencia de la spec](../40-features/SPEC-BETTER-AUTH-PC244.md#52-orden-de-compatibilidad-y-publicación) · [Procedimiento Android](../40-features/orange-photos/ANDROID_RELEASE_WORKFLOW.md)

Este documento planifica las fases de PC244. El cierre sigue el [workflow del repositorio](AI_AGENT_WORKFLOW.md).

## Estado de cierre tras la revisión del propietario

| Paso | Estado | Evidencia y condición de cierre |
| --- | --- | --- |
| 19 | Implementado y validado en local. Puesta en servicio pendiente. | Preparación revisada y comprobación de solo lectura ejecutada con cuenta ficticia. Para usarlo hace falta preinscribir la clave pública por un canal independiente y verificar el acceso administrativo temporal y restringido. Cada intervención requiere autorización separada. |
| 22 | **CERRADO.** | El propietario aprobó íntegramente la galería `PC244-revision-visual.html`, incluidos V01–V07, las pantallas D09/D10, las divergencias registradas y los anchos 1280, 881, 880 y 390 px. La aprobación visual de V06 corresponde a la referencia de interfaz y no acredita la prueba física. |
| 23 | Sesión, revocaciones y TOTP validados físicamente en la variante aislada. | La APK 102 aceptó un código TOTP nuevo, abrió Nube/Móvil y creó una sesión renovable. El mismo código devolvió 401 al reutilizarlo. La candidata con recuperación conservó los datos y abrió Chrome desde el enlace. Pendientes: confianza TLS en el navegador, restablecimiento y regreso a Android, además de sincronización real, reanudación y deduplicación. |
| 24 | Comprobaciones independientes superadas. Cierre integral pendiente. | 18 pruebas Node/PostgreSQL y 29 JVM superadas. Build web, lint dirigido y alcance superados. Cero diagnósticos ESLint nuevos frente a `beb0271`. El cierre requiere sincronización física, verificación del nuevo enlace de recuperación Android y verificación operativa D10. |

La ficha del ensayo físico, el inventario de APK y la evidencia se conservan en el [registro de implementación](PC244-IMPLEMENTATION-LESSONS.md). El paso 25 permanece fuera de esta intervención.

## Cierre de desarrollo con reservas

El propietario aprobó cerrar la fase de desarrollo con las evidencias disponibles. El paso 22 conserva su aprobación. En el paso 23 queda pendiente la recuperación completa desde Chrome y el regreso al acceso Android, así como la sincronización física con corte, reanudación y deduplicación. El paso 19 conserva pendiente el aprovisionamiento y la verificación operativa de D10. El paso 24 incorpora los checks finales y sigue parcial respecto de esos criterios. El paso 25 queda pendiente de autorización independiente.

Consultar el [informe de integración](PC244-INTEGRATION-READINESS.md) para el inventario exacto, las migraciones, la reversión y el procedimiento Android.
