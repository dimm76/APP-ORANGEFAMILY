# AI Agent Workflow

## Objetivo

Definir cómo deben trabajar ChatGPT, Cursor, Codex y otros agentes de IA en OrangeFamily.

El objetivo es evitar cambios improvisados, reducir ruido, ahorrar tokens y mantener una ejecución técnica controlada.

---

## Roles

### ChatGPT

Actúa como:

- analista funcional y técnico;
- revisor de documentación;
- revisor del código real;
- diseñador de la solución concreta;
- delimitador del alcance;
- redactor de instrucciones para Cursor o Codex;
- revisor de commits GitHub;
- revisor de despliegues;
- coordinador del proceso.

ChatGPT debe realizar por sí mismo la investigación disponible mediante el
repositorio y la documentación antes de pedir ejecución a Codex.

### Cursor y Codex

Actúan como:

- ejecutores;
- operadores del repositorio local;
- ejecutores de checks;
- ejecutores de Git cuando esté autorizado;
- ejecutores de operaciones locales autorizadas.

No son responsables de volver a planificar una tarea que ya ha sido analizada.

### Usuario

El usuario:

- define objetivos;
- resuelve decisiones funcionales cuando son necesarias;
- autoriza acciones sensibles;
- autoriza producción o destrucción de datos cuando corresponda;
- valida funcionalmente cuando sea necesario.

El usuario no debe actuar por defecto como puente manual para comandos Git o
PowerShell que Codex o Cursor puedan ejecutar.

---

## Orden obligatorio de análisis

Antes de preparar cambios de implementación:

1. Revisar la documentación relevante de `docs/`.
2. Revisar el código real actualizado.
3. Identificar las decisiones ya tomadas.
4. Identificar los archivos afectados.
5. Definir el alcance exacto.
6. Preparar instrucciones aplicando CAMBIO MÍNIMO.

No deben generarse instrucciones amplias basadas únicamente en memoria cuando la documentación o el código puedan revisarse.

---

## Fuentes de verdad

El orden de prioridad es:

1. Documentación oficial de OrangeFamily dentro de `docs/`.
2. Código más reciente commiteado y pusheado en GitHub.
3. Estado local proporcionado por el usuario:
   - `git status`;
   - `git diff`;
   - archivos concretos;
   - resultados comunicados por Cursor o Codex.
4. Contexto provisional del hilo actual.

Cuando exista discrepancia entre documentación y código, debe señalarse antes de proponer cambios.

---

## Revisión obligatoria de código

Debe revisarse el código real antes de preparar instrucciones que afecten a:

- backend;
- API;
- base de datos;
- SQL;
- autenticación;
- autorización;
- permisos;
- seguridad;
- protección de datos;
- servicios frontend;
- estado React;
- operaciones de creación, actualización o eliminación;
- migraciones;
- arquitectura;
- flujos funcionales completos.

Puede omitirse para:

- documentación pura;
- correcciones de texto;
- mensajes de commit;
- explicaciones conceptuales sin cambios de código.

---

## Libertad controlada

Cursor y Codex pueden:

- resolver detalles menores de implementación;
- reutilizar patrones existentes;
- adaptar una solución cuando el código real lo exija;
- detectar incompatibilidades;
- proponer alternativas técnicas acotadas.

Cursor y Codex no deben:

- inventar funcionalidades;
- ampliar el alcance;
- modificar arquitectura sin autorización;
- añadir dependencias sin aprobación;
- refactorizar fuera del scope;
- reorganizar archivos sin necesidad;
- duplicar lógica;
- modificar módulos no relacionados;
- cambiar versiones o `CHANGELOG.md` salvo release explícita.

---

## Regla de alcance

Implementar únicamente lo solicitado en la tarea actual.

Si para completar la tarea parece necesario modificar algo fuera del alcance, el agente debe detenerse y explicarlo antes de hacerlo.

---

## Contenido mínimo de una instrucción

Las instrucciones para Cursor o Codex deben indicar:

- objetivo;
- alcance;
- archivos afectados;
- comportamiento esperado;
- restricciones;
- elementos que no deben modificarse;
- validaciones necesarias.

Las instrucciones deben ser breves, pero suficientemente precisas.

Las reglas estables deben referenciar esta documentación en lugar de repetirse íntegramente en cada tarea.

## Economía de tokens y contexto

Codex es principalmente un agente de ejecución. Debe evitar auditorías abiertas, redescubrimiento del proyecto, alternativas no solicitadas y volcados extensos de terminal, código o documentación.

Reglas operativas:

- usar búsqueda/índices/headings antes de abrir archivos largos;
- leer rangos concretos y no releer fuentes completas ya inspeccionadas;
- para specs extensas, crear en preflight un brief compacto con objetivo, invariantes, alcance, criterios y mapa de secciones; la spec original sigue siendo canónica y se consulta solo por secciones necesarias;
- priorizar gates deterministas, análisis estático y tests dirigidos antes de subagentes o razonamiento abierto;
- mantener un único executor y evitar fan-out exploratorio; el límite de concurrencia permite como máximo un subagente especializado adicional, usado de forma serial únicamente para reviewer/verifier/security cuando el gate aporte evidencia nueva sobre un diff estable;
- persistir stdout/stderr completos bajo .agent-runtime/ y devolver al modelo resúmenes compactos con los fallos relevantes;
- agrupar findings por causa raíz y evitar ciclos reviewer/verifier tras microcambios;
- ejecutar una suite global cuando sea gate final o cuando un check dirigido no baste, no como mecanismo repetitivo de diagnóstico.

El objetivo no es reducir garantías: scope, autorización, ownership, seguridad y evidencia de completion se mantienen. Se elimina contexto redundante, no controles.

Para cualquier tarea de reutilización desde APP-ORANGEDESK, revisar previamente:

- `docs/20-development/ORANGEDESK_TO_ORANGEFAMILY_REUSE.md`

---

## Flujo estándar de desarrollo

## Harness agéntico

Las tareas autónomas o sujetas a gates del harness se ejecutan mediante un
Task Contract con `allowed_paths`, criterios de aceptación, fronteras
semánticas, operaciones autorizadas y gates. Las microtareas compatibles con
las reglas del proyecto usan un preflight y checks proporcionales sin imponer
el supervisor. El flujo del harness es:

La skill global `git-lifecycle` cubre el procedimiento Git transversal: preflight, aislamiento, identidad/firma, entrega, continuidad, integración y cierre. El Task Contract y las políticas OrangeFamily siguen delimitando cada operación; la autoridad efectiva es la intersección entre scope, perfil lifecycle, `authorized_operations` y gates. El perfil global no amplía permisos ni convierte `main` en una base ordinaria de trabajo.

### Incompatibilidad efectiva del guard de push a main

`.codex/hooks.json` aplica `scripts/ai/guard-dangerous-git.mjs` a comandos
Git. El guard rechaza `git push ... main` sin consultar el Task Contract; la
prueba directa devuelve exit code 2 para `git push origin main` y 0 para un
push de feature. Por tanto, la ruta `git.push_main` documentada no puede
completarse mientras este guard siga activo. Esta fase no modifica el hook ni
autoriza eludirlo; cualquier cambio de su política requiere revisión separada.

```text
Task Contract -> Preflight -> Executor -> Reviewer + Verifier
-> Security Reviewer condicional -> corrección agrupada
-> checks afectados -> Final Verification Gate
-> Git delivery autorizado -> CI -> informe final
```

El harness cubre React/Ionic, la API Node, PostgreSQL, almacenamiento Wasabi y
Android. Android consume la misma API Node; Room y WorkManager son estado y
trabajo local del agente, no fuentes de verdad remotas. Los contratos que
afecten a Android deben revisar ambos consumidores.

Para tareas largas puede utilizarse el supervisor externo documentado en
`docs/50-operations/AI_AUTONOMOUS_SUPERVISOR.md`. Este proceso conserva el
thread de Codex, reevalúa el completion report después de cada turno, reanuda
trabajo pendiente y aplica recovery ante blockers recuperables. `CONTINUE` no
es un handoff. `main` es la rama productiva de OrangeFamily y queda fuera del
modo unattended junto con deploy, release/tag, operaciones destructivas y
escrituras o migraciones de producción.

### Verificación local y CI

`npm run agent:test` ejecuta las tres suites del Harness. `npm run agent:verify` selecciona los checks afectados. Verify en GitHub Actions utiliza ese mismo comando con `--final --always-harness`, por lo que incluye las suites del Harness una sola vez. Las entradas comparten la composición de las suites. La selección por dominio depende del cambio y del contexto.

En local, el modo diagnóstico combina el diff acumulado, el índice, el disco y los archivos nuevos sin ignorar. Para acreditar una entrega, ejecutar `npm run agent:verify -- --final` desde la raíz con disco e índice alineados y sin archivos nuevos pendientes de staging. El resultado identifica la base y el commit o índice comprobado. Mantener el worktree sin ediciones concurrentes hasta que termine. Actions comprueba el merge efectivo del PR o el rango del push con los SHA del evento.

Un código cero indica que pasaron los checks automatizados y, con `--final`, el control técnico de integridad. Leer `automated_verification`, `visual_validation` y `final_verification` por separado. `PENDING_VISUAL` requiere revisión antes de aceptar la entrega. Cuando hay Task Contract, incluir `ui` en los checks requeridos o establecer `visual_validation.required: true` si la selección detecta UI. Adjuntar en `visual_validation.evidence` las cinco líneas `artifact:`, `base:`, `target:`, `scope:` y `confirmed_by:`, más `performed: true` en el objeto visual. Contrastarlos con la revisión acreditada. Completion valida sus propios criterios y la vigencia de la evidencia.

Backend prepara la base solo tras un fallo de tests con informe comparable. Solo una comparación contra la base efectiva del rango puede dar crédito por fallos preexistentes. Un override local `HARNESS_BASE_SHA` diferente aporta diagnóstico y mantiene el resultado fallido.

### Entrada automática para tareas complejas

La activación del workflow autónomo es semántica. Cuando una petición de
implementación define un objetivo terminal y requiere trabajo sustancial,
varias fases dependientes, verificación/recovery o continuidad hasta completar
el resultado, Codex aplica `.agents/skills/autonomous-task/SKILL.md`. No se
exigen palabras mágicas ni un envelope literal `START`/`END`.

Codex actúa primero como entrypoint: revisa documentación y código, completa el
preflight, deriva un Task Contract validable y escribe los inputs bajo
`.agent-runtime/<task-id>/`. A continuación ejecuta el bootstrap protegido
`.codex/autonomous-bootstrap.mjs`, que valida SHA/rama/estado Git y
`ORANGE_WORKTREES_ROOT`, crea el worktree futuro en
`<ORANGE_WORKTREES_ROOT>/APP-ORANGEFAMILY/<task-id>` con la rama
`agent/<task-id>`, y lanza el supervisor externo. La raíz debe ser existente,
absoluta, aprobada y estar fuera del repositorio; el bootstrap comprueba la
ruta efectiva y no traslada worktrees existentes.
Desde ese momento `autonomous-run.mjs` controla la continuidad del mismo thread
hasta `COMPLETE` o un `HARD_STOP` real.

El routing automático autoriza únicamente la preparación y ejecución local
reversible necesaria para la implementación ya solicitada. No concede por sí
mismo commit/push, integración en `main`, deploy, release/tag, operaciones de
producción/VPS, migraciones productivas, Git destructivo, nuevas dependencias,
cambios de arquitectura o ampliación de scope. Si el preflight demuestra que
alguna de esas decisiones es imprescindible y no estaba ya autorizada por la
petición, se devuelve un `HARD_STOP` concreto.

1. **Solicitud**: el usuario define el objetivo funcional, bug o cambio.
2. **Análisis por ChatGPT**: revisa documentación, código real y decisiones
   existentes; localiza archivos, relaciones, permisos, ownership, seguridad y
   datos; investiga lo comprobable en el repositorio y delimita el cambio
   mínimo. ChatGPT planifica y delimita; Codex o Cursor ejecutan.
3. **Preparación de la rama**: cuando sea necesaria, parte de un `main`
   actualizado y limpio. Codex o Cursor pueden crear o cambiar de rama cuando
   la instrucción lo autorice, sin requerir que el usuario copie comandos.
4. **Implementación**: ChatGPT entrega objetivo, archivos autorizados, cambio,
   comportamiento, restricciones, checks y autorizaciones. Codex o Cursor
   ejecutan sin replantear, ampliar scope ni refactorizar fuera del encargo.
5. **Validación local**: ejecutan syntax, ESLint, build, tests, `git diff
   --check` y verificaciones específicas, comunicando resultados, baseline,
   archivos, migraciones y limitaciones.
6. **Git de la rama**: aplican la skill global `git-lifecycle` y
   `git-delivery` para preflight, identidad/firma, staging selectivo, commit y
   push de feature autorizado. El Task Contract y los gates delimitan esas
   operaciones. No usan `git add .`, `reset --hard`, `rebase`, `push --force`
   ni `commit --amend` como procedimiento ordinario.
7. **Revisión remota**: tras el push, ChatGPT revisa en GitHub el SHA, commits,
   base, ahead/behind, archivos, diff acumulado y compatibilidad del scope.
8. **Correcciones**: ChatGPT prepara instrucciones exactas; Codex o Cursor
   corrigen en la misma rama, validan y crean nuevos commits cuando se autorice.
9. **Integración en main**: solo tras aprobación remota; se prefieren
   `pull --ff-only`, `merge --ff-only` y push explícitamente autorizados.
10. **Despliegue**: tras el push a main, ChatGPT revisa workflow, SHA,
    conclusión, pasos relevantes y healthcheck cuando estén disponibles.
11. **Migraciones locales**: solo con autorización explícita, entorno conocido,
    configuración segura y protección contra producción.
12. **Migraciones de producción**: requieren autorización explícita, revisión
    SQL, evaluación de backup y validaciones antes y después.
13. **VPS/SSH**: solo con acceso confirmado, acción explícita y alcance
    definido; si no hay acceso, el usuario actúa como operador de esa acción.
14. **Cierre**: `COMPLETE` solo acredita los criterios y gates del Task
    Contract. Integración en `main`, despliegue, migraciones, producción y
    cierre completo son estados separados que requieren su autorización y
    evidencia correspondientes.

El usuario no es el operador de terminal por defecto. Codex o Cursor ejecutan
PowerShell, shell y Git autorizado cuando disponen de acceso.
