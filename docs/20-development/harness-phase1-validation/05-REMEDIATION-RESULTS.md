# 05. Resultados de corrección · Harness Fase 1

10 de diciembre de 2026 · `agent/harness-phase1` · base `92e15db93f7142a9cf3e06839bed7a564bd7f0cb`. Correcciones sobre los cambios sin commit examinados en los [informes históricos](00-VALIDATION-SUMMARY.md). La [revisión Red Team](02-RED-TEAM.md) conserva los resultados anteriores.

## Hallazgos

| ID | Resultado anterior | Corrección y archivos | Evidencia posterior y estado |
| --- | --- | --- | --- |
| RT1 | Un padre con hoja roja ordinaria daba BLOCKED; un padre con única hoja omitida daba PASS. | `baseline-delta.mjs` separa agregados, hojas ejecutadas y fallos hoja. Reconcilia los totales del runner con los eventos y preserva diagnóstico de fallos de proceso. Regresiones en `harness.test.mjs`. | Rojo anidado comparable con una firma y crédito de deuda solo tras comparar. Cero hojas bloqueado. Carga de módulo fallida se clasifica como infraestructura y se conserva el stderr. **Resuelto localmente.** |
| RT2 | `harnes` y lista vacía se acreditaban sin ejecutar el check. | `harness-lib.mjs` valida identificador, SHA de base, rutas permitidas y checks antes de recopilar. `verify.mjs` rechaza el contrato inválido y emite estado visual explícito. | Con cero cambios, se rechazan typo, ausencia de rutas o checks y task_id inválido. El fixture exige salida no cero y BLOCKED. **Resuelto localmente.** |
| RT3 | El índice que se acreditaba se capturaba después de seleccionar rutas. | `harness-lib.mjs` captura identidad antes de recopilar y verifica inmediatamente después. `verify.mjs` comprueba la misma identidad antes de aceptar. Diagnóstico continúa con las capas locales. Regresión en `harness.test.mjs`. | El fixture prepara un cambio después de recopilar rutas y antes de cerrar esa etapa. Se detecta el índice cambiado. También se conserva el bloqueo de contenido staged oculto por el disco. **Resuelto localmente.** |
| RT4 | El destino de logs se formaba con el task_id sin validar el límite efectivo. | `harness-lib.mjs` valida task_id y rechaza componentes redirigidos. `verify.mjs` valida contrato y scope antes de crear logs. `baseline-delta.mjs` ya no retira informes anteriores. | Fixture de ruta inválida y junction/symlink. El directorio externo conserva solo su archivo centinela. Revisión de seguridad independiente sin bloqueantes nuevos. **Resuelto para el modelo local de confianza.** |
| RT5 | Dos corridas del mismo task compartían el nombre de informe. | `harness-lib.mjs` crea carpeta exclusiva por invocación. `verify.mjs` usa destinos separados para actual y baseline. `baseline-delta.mjs` reserva cada informe con creación exclusiva. | Dos ejecuciones npm simultáneas sobre el mismo task conservan informes verde y rojo distintos. Reservar un destino existente se rechaza. **Resuelto localmente.** |
| RT6 | Fallos de grupos distintos podían tener la misma identidad si compartían título y origen. | `baseline-delta.mjs` incorpora la jerarquía del stream, incluida la ubicación de cada ancestro, y rechaza identidades hoja repetidas o eventos no atribuibles. | Mismo título y ubicación bajo `alpha` y `beta` produce FAIL_NEW al comparar hojas distintas. Identidad duplicada dentro de un mismo grupo se bloquea. **Resuelto localmente.** |
| RT7 | Verify heredaba permisos del proveedor y persistencia de credenciales de checkout. | [verify.yml](../../../.github/workflows/verify.yml) declara `contents: read` y `persist-credentials: false`. Mantiene Node 22, triggers y una invocación de las suites. | Aserciones locales de YAML y revisión independiente. El efecto en el proveedor se comprobará en AC6. **Resuelto en configuración.** |
| RT8 | Los tests del helper legado podían interpretarse como evidencia de `verificationRange`. | `harness.test.mjs` identifica esos tests como legado. Los fixtures de PR y push siguen ejecutando Verify real. | Se conserva el helper y sus consumidores. **Aclarado.** |

## Validación

- Windows Node 22, `npm run agent:verify` en modo diagnóstico con contrato local de revisión. El gate pasó con **71/71** tests de `agent:test`, build, ESLint, scope, whitespace, documentación y clasificador de seguridad. La primera iteración encontró una aserción antigua acoplada a la ubicación del código de logs. Se ajustó al helper que usa Verify y pasó el segundo gate. [Gate Windows](../../../.agent-runtime/harness-phase1/remediation/windows-diagnostic-final.log) · [71 pruebas](../../../.agent-runtime/harness-phase1-remediation/verify/run-wm0bcT/harness.log)
- WSL Ubuntu 24.04, Node 22.24.0, `node --test --test-name-pattern 'backend reporter|verification logs|walking skeleton' scripts/ai/harness.test.mjs`. **3/3**. [Log Linux](../../../.agent-runtime/harness-phase1/remediation/linux-final.log)
- Fixtures adicionales Windows. JSX omiso bloquea Verify, Completion y su validador. El whitespace committed falla en la capa branch. [JSX](../../../.agent-runtime/harness-phase1/remediation/jsx-omitted.log) · [Whitespace committed](../../../.agent-runtime/harness-phase1/remediation/committed-whitespace.log)
- No se ejecutó acreditación final en el worktree de implementación con cambios sin staging. Las comprobaciones de `--final` se ejecutaron solo en fixtures.

## Cobertura y pendientes

| Criterio | Resultado tras la corrección |
| --- | --- |
| AC1 | PASS local y CI sintético. Se conserva la definición única de tres suites y la ejecución una vez. |
| AC2 | PASS para los bloqueantes y el flujo de deuda probado en Node 22 Windows/Linux. Se interrumpió el proceso de una prueba aislada en Windows y se verificó el bloqueo sin crédito. Queda sin inyectar un error de retirada del worktree de baseline. [Proceso interrumpido](../../../.agent-runtime/harness-phase1/remediation/interrupted/observed-repeat.log) |
| AC3 | PASS en fixtures de JSX, contrato omiso, evidencia declarada/obsoleta/vigente y requisito explícito con evidencia vacía. La confirmación del alcance de una captura real sigue siendo humana. |
| AC4 | PASS en la carrera reproducida y escenarios Git ejecutados. Incluye checks por capa, selección/alcance, PR detached, push de varios commits y fallo de autenticidad de rango. |
| AC5 | PASS local. Un check desconocido ya impide acreditar. Exit cero con visual pendiente sigue separado de Completion. Se contrastaron PowerShell y Bash, y los consumidores locales incluidos en la suite. |
| AC6 | BLOCKED por autorización. No hay commit candidato ni PR. La comprobación de permisos/triggers del proveedor queda pendiente. |

La protección de integridad detecta discrepancias observables antes, después de recopilar y al finalizar. Sigue aplicando la precondición de un worktree sin ediciones concurrentes, y la contención no sustituye permisos del sistema frente a otro proceso privilegiado. Los informes anteriores conservan la evidencia histórica. No hubo staging, commit, push ni PR del proyecto.
