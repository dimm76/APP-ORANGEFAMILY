# Lecciones de la sesión · Harness Fase 1

10 de diciembre de 2026 · Rama `agent/harness-phase1` · Base `92e15db93f7142a9cf3e06839bed7a564bd7f0cb`.

## Fallo reproducible

El bootstrap preparó y aisló el worktree. El proceso supervisor arrancó Codex, pero el Codex hijo no pudo ejecutar ni una consulta local de solo lectura. En el primer intento, `codex` en PATH resolvía a la CLI independiente 0.160.0. El arranque del proceso de shell registró `registered Core launch requires an installed app`. El supervisor hizo cinco turnos, no recibió `completion-report.json` y terminó con exit 5, `supervisor_no_progress`.

Se reintentó con la CLI de la aplicación instalada, 0.174.0-alpha.17, seleccionada solo en el PATH del proceso. Se mantuvieron el mismo contrato, checkout y parámetros de sandbox. El error pasó a `app runtime provisioning service is unavailable; refusing helper fallback`. Se repitió la salida por estancamiento tras cinco turnos. Cambiar la procedencia de la CLI permitió identificar el segundo bloqueo. El servicio de aprovisionamiento sigue sin verificarse operativo para un proceso hijo.

La evidencia local está en `.agent-runtime/harness-phase1/supervisor-first-launch/` y `.agent-runtime/harness-phase1/supervisor/`. Buscar `iteration-01.stderr.log` para los errores de lanzamiento y `latest-state.json` para el estado y la ausencia del informe.

## Prevención propuesta

Antes del loop, añadir en una tarea separada un smoke que arranque la misma CLI y perfil que el supervisor en el worktree preparado. Debe resolver el ejecutable esperado y verificar una operación real del proceso hijo, como `git rev-parse --show-toplevel`, con timeout breve. `codex --version` por sí solo pasó en ambos casos. Si el primer comando falla por aprovisionamiento, registrar el error de creación de proceso como causa de salida y conservar los logs. Así se evita iniciar varios turnos que no pueden acceder al workspace. No modificar el runtime ni los permisos como parte de ese diagnóstico.

El walking skeleton y AC1–AC5 siguen pendientes. AC6 requiere además autorización para publicar y abrir PR. Esta sesión no introdujo una decisión de arquitectura o una dependencia que requiera un ADR.

## Recuperación en sesión directa

La sesión directa confirmó el mismo Git root, la rama aislada y la base de la tarea. Los intentos supervisados siguen documentados arriba como estado histórico de aquella sesión.

- **npm desde una prueba Node.** El fixture del walking skeleton heredó `NODE_TEST_CONTEXT`. La primera ejecución reportó éxito sin escribir la marca de la suite. El fixture ahora elimina esa variable solo de sus procesos hijos y comprueba la marca y la ejecución única. Conservar esta regresión en las pruebas que arrancan un runner Node real desde otro runner.
- **Whitespace en Windows.** Con conversión LF/CRLF activa, Git devolvió un aviso durante `diff --no-index --check` sobre este documento. El verificador lo clasificó inicialmente como fallo. Se desactiva `core.safecrlf` solo para esa invocación de comparación, sin cambiar la configuración del repositorio. La regresión cubre un archivo nuevo limpio y otro con whitespace real bajo `core.autocrlf=true`.
- **Reporter de backend.** Un código cero no prueba que una suite haya ejecutado casos. Los smoke tests invocan el comando npm real en un directorio con espacios y prueban un caso verde, uno rojo, un caso omitido y un comando sin informe. La comparación integrada demuestra el crédito contra la base efectiva y rechaza el mismo fallo contra un SHA de diagnóstico ajeno al rango.

AC6 seguirá pendiente hasta un run de Verify sobre el candidato exacto en un PR autorizado. La comprobación de fixtures no sustituye esa evidencia.
