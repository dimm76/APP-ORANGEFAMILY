# 04. Matriz de pruebas negativas y regresiones

Los ID RA remiten a [aceptación real](03-REAL-ACCEPTANCE.md) y los RT al [Red Team](02-RED-TEAM.md). En las filas propuestas, intervenir únicamente en fixtures locales propios. A significa automatizada y M manual. P0 bloquea aceptación, P1 cubre riesgo importante y P2 aporta defensa o diagnóstico adicional.

| ID | Escenario y riesgo | Resultado esperado | Procedimiento reproducible | Tipo | Evidencia actual | Estado | Prioridad |
| --- | --- | --- | --- | --- | --- | --- | --- |
| F01 | Alias directo omite una suite | Tres suites canónicas | Ejecutar `npm run agent:test` y contrastar el comando y los resultados de las tres suites. | A | RA2 | PASS | P0 |
| F02 | CI documental omite Harness | Una corrida | Simular push con dos commits documentales y comando del workflow. | A | RA1 | PASS | P0 |
| F03 | Flag y selección llaman dos veces | Una marca de ejecución | Activar Harness por ruta y forzar flag en el mismo fixture. | A | RA3 | PASS | P0 |
| F04 | Suite roja se pierde en el resumen | Exit no cero y FAIL | Cambiar el stub Harness del fixture a fallo. | A | RA1 | PASS | P0 |
| F05 | CI PR usa padres distintos | Bloqueo | Crear merge sintético detached y comparar ambos padres contra payload correcto y segundo padre incorrecto. | A | RA1 | PASS | P0 |
| F06 | Push de varios commits o extremos inválidos | Rango completo o bloqueo | Ejecutar contexto sintético con varios commits, `after` incorrecto y `before` ausente. | A | RA1 | PASS | P0 |
| F07 | Evento real, runner o permisos incompatibles | Verify acreditado para SHA PR | Abrir solo PR autorizado y contrastar evento, Node, SHA, logs y check único. | M | RA10 | BLOCKED | P0 |
| F08 | npm/Node 22 divergen por SO, ruta o argv | Mismo resultado para casos verdes/rojos simples | Ejecutar reporter npm en ruta con espacios en PowerShell y Bash. | A | RA1–RA2 | PASS | P0 |
| F09 | Reporter ausente o todas las pruebas simples omitidas | Bloqueo | Ejecutar comando que termina cero sin informe y caso único skip. | A | RA1 | PASS | P0 |
| F10 | Padre verde con cero hojas ejecutadas | Bloqueo | Registrar grupo con única hoja omitida y ejecutar npm/Node 22. | A | RA12/RT1 | FAIL | P0 |
| F11 | Fallo anidado cuenta dos veces | Una hoja comparable | Registrar padre con una hoja roja, validar respuesta y firma del reporter. | A | RA4/RT1 | FAIL | P0 |
| F12 | Informe truncado, contadores contradictorios o JSON extra | FAIL/BLOCKED | Sustituir solo el destino del fixture por informes parciales con exit cero o entregar dos resúmenes. | A propuesta | Lectura, sin ejecución | NOT_RUN | P0 |
| F13 | Cancelación, señal o cuelgue | Falla y no acepta datos parciales | Interrumpir un proceso hijo del fixture y probar cancelación de Node con timeout de la prueba. | A propuesta | Sin inyección de señal | NOT_RUN | P1 |
| F14 | Backend verde prepara baseline | Cero comandos auxiliares | Ejecutar backend verde en el fixture y buscar ausencia de `baseline-worktree-add`. | A | RA1 | PASS | P1 |
| F15 | Deuda de base correcta vs SHA de diagnóstico | Crédito solo en base efectiva | Comparar el mismo fallo simple contra ambos extremos. | A | RA1 | PASS | P0 |
| F16 | Fallo nuevo, base verde o firma distinta | FAIL_NEW | Cambiar el error controlado y ejecutar el comparador; ampliar con base verde por CLI completo. | A | Comparador previo pasó; CLI completo no ejecutado | PARTIAL | P0 |
| F17 | Casos repetidos o jerarquías indistinguibles | Sin crédito ambiguo | Usar mismo helper y título en grupos distintos y comparar sus firmas. | A propuesta | RT6 estático | NOT_RUN | P0 |
| F18 | Limpieza normal de baseline propio | Un solo worktree del fixture tras terminar | Contar entradas Git tras comparar deuda y override. | A | RA1 | PASS | P1 |
| F19 | Objeto base, npm ci o limpieza fallan | Sin PASS, conserva fallo original y ruta retenida | Inyectar error de objeto, paquete faltante o retirada fallida exclusivamente en fixture. | A propuesta | Base de evento ausente probada en F06; estos errores de baseline no ejecutados | NOT_RUN | P1 |
| F20 | Staged inválido u oculto por edición unstaged | FAIL de whitespace o BLOCKED de integridad | Preparar whitespace incorrecto, después cambiar el disco y reintentar `--final`. | A | RA1 y RA5 | PASS | P0 |
| F21 | Untracked, rutas Unicode/espacios e ignorados | Check correcto y bloqueo de fuera de alcance | Añadir Markdown normal y con whitespace bajo ruta especial; usar directorio de runtime ignorado. | A | RA1/RA8 | PASS | P1 |
| F22 | Rename cruza scope, prefijo hermano e índice unmerged | Bloqueo | Renombrar dentro/fuera del permiso y crear entradas unmerged en índice sintético. | A | RA1 | PASS | P0 |
| F23 | Borrado puro y whitespace committed/unstaged | Selección correcta y errores por capa | Crear commits con whitespace y borrado, luego editar una fuente unstaged. Contrastar líneas de las tres capas y archivo ausente en ESLint. | A propuesta | Staged/untracked ejecutados en F20–F21 | NOT_RUN | P1 |
| F24 | Ventana de concurrencia de índice | La revisión no se acredita | Fixture determinista que cambia índice entre inicialización de rango, recopilación e identificación. | A propuesta | RT3 estático | NOT_RUN | P0 |
| F25 | Dos rutas de reporte compartidas | Cada run consume su resumen | Ejecutar dos procesos benignos de igual task sobre mismos directorios con resultados distinguibles. | A propuesta | RT5 estático | NOT_RUN | P1 |
| F26 | Contrato con check desconocido y lista vacía | No acreditar | Probar typo en `required_checks` en fixture limpio. | A | RA6/RT2 | FAIL | P0 |
| F27 | JSX con contrato omiso, Verify vs Completion | Ambos bloquean | Añadir JSX al índice y ejecutar Verify y ambos lectores del gate. | A | RA7 | PASS | P0 |
| F28 | Evidencia obsoleta, declarada o alineada | Solo la vigente habilita aceptación | Cambiar el objetivo de la captura en el contrato de prueba. | A | RA1 | PASS | P0 |
| F29 | UI obligatoria sin cambio visual y PASS genérico | No completa sin evidencia visual válida | Forzar cada indicador del contrato, variar evidencia vacía y check_results. | A propuesta | Caso legado y estado pendiente cubiertos en RA1; matriz completa pendiente | PARTIAL | P1 |
| F30 | task_id o ruta de runtime fuera del área prevista | Rechazo antes de escribir | Ensayo de contención con dobles de E/S y directorios desechables, sin archivos externos reales. | A propuesta | RT4 estático | NOT_RUN | P1 |
| F31 | Token más amplio o persistido frente a código de PR | Menor permiso y sin credenciales persistidas | Revisar YAML y comprobar únicamente metadatos de un run autorizado. | M propuesta | RT7, revisión estática | NOT_RUN | P1 |
| F32 | Gradle, npm, API, almacenamiento o BD ausentes | Error explícito sin aceptación indebida | Usar dobles de dependencias aislados. No arrancar servicios reales para este escenario. | A propuesta | Fallo de suite sí probado; ramas específicas de servicios no ejecutadas | NOT_RUN | P2 |
| F33 | Consumidor confunde exit cero y aceptación | PENDING_VISUAL sigue pendiente | Ejecutar Verify y ambos consumidores con UI pendiente; contrastar logs y JSON. | A | RA1/RA7 | PASS | P0 |
| F34 | App pública no carga con build existente | Carga shell de login, sin autenticación | Abrir build estático en navegador integrado. | M | RA9 | PASS | P2 |

Los escenarios propuestos no se acreditan por existencia del código. [Resumen](00-VALIDATION-SUMMARY.md).
