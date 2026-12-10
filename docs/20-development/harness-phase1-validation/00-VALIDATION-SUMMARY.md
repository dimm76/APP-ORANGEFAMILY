# 00. Resumen de validación · Harness Fase 1

**Dictamen: requiere correcciones antes de la entrega.** Dos pruebas demostraron falso verde y una tercera mostró un bloqueo incorrecto de baseline. También queda pendiente AC6, la confirmación del workflow real en GitHub Actions.

## Contenido evaluado

10 de diciembre de 2026 · `APP-ORANGEFAMILY` · `agent/harness-phase1` · HEAD/base `92e15db93f7142a9cf3e06839bed7a564bd7f0cb`. El estado inicial tenía siete rutas tracked modificadas y un documento de lecciones sin seguimiento. Se verificaron esos ocho archivos por SHA-256, incluyendo `verify.yml`, `package.json`, los cuatro módulos/tests del Harness afectados y dos documentos de desarrollo. Staging vacío. No hay un commit candidato que identifique el diff. [Manifiesto de contenido](../../../.agent-runtime/harness-phase1/validation-inputs.sha256)

## Cobertura

| Estado | Total | Criterios |
| --- | ---: | --- |
| PASS | 1 | AC1, definición única y ejecución única en fixtures |
| FAIL | 2 | AC2, reporter/baseline. AC5, check omitido y aceptación |
| PARTIAL | 2 | AC3, estado/evidencia visual. AC4, rangos, scope e integridad |
| BLOCKED | 1 | AC6, workflow real sin autorización ni candidato |
| NOT_RUN | 0 | Los casos individuales pendientes están en la matriz |

## Hallazgos y pruebas

- 🔴 **3**. El reporter da PASS con cero hojas ejecutadas y bloquea un fallo anidado ordinario. Verify devuelve ACCEPTED con un check desconocido. La captura del índice posterior a la selección deja una ventana estática de integridad.
- 🟠 **4**. Contención de logs, colisión de reportes entre runs, identidad de tests sin jerarquía y permisos/credenciales de Actions por defecto.
- 🟡 **1**. Los tests del resolvedor legado pueden confundirse con cobertura del rango nuevo.

**Ejecución actual:** dos integraciones Windows Node 22 aprobadas, más los probes de suite única, contrato con check desconocido, reporter anidado, hoja omitida, JSX y acreditación sobre árbol sucio. Se reutilizaron el gate local histórico (70 pruebas, build y lint) y la ejecución dirigida de Linux (2/2). El navegador integrado abrió el build local y mostró la pantalla pública. El servidor estático no conectó la API y se detuvo al terminar.

**Pendiente:** regresiones inyectadas de concurrencia, interrupción, reportes parciales, limpieza fallida, algunos límites de scope/whitespace y permisos reales del proveedor. No se usaron datos, credenciales, API, BD ni despliegue. AC6 requiere un PR autorizado sobre el SHA exacto tras corregir los bloqueantes. Un fixture no da evidencia de Actions real.

## Informes

- [01. Trazabilidad frente a la spec](01-SPEC-VERIFICATION.md)
- [02. Red Team](02-RED-TEAM.md)
- [03. Aceptación real](03-REAL-ACCEPTANCE.md)
- [04. Matriz de fallos](04-FAILURE-TEST-MATRIX.md)

El estado final conserva la implementación inicial sin cambios y añade solo estos cinco informes. Los logs se conservan en el runtime ignorado. No hubo staging, commit, push ni PR del proyecto.
