# Hoja de ruta de OrangeFamily

**Auditoría del 8 de diciembre de 2026.** Repositorio `dimm76/APP-ORANGEFAMILY`, `main`, commit `f10d4494e6ace63eec0943feaf4a3c85563e7453`.

Objetivo doble. Simplificar el workflow técnico conservando checks y control de alcance. Decidir cómo evolucionar credenciales y sesiones preservando la identidad, los permisos familiares y el funcionamiento de Orange Photos.

## Punto de partida

- Node ya concentra identidad y autorización. Better Auth es una opción condicionada al puente ESM/Express, a la correspondencia estable de identidades y al contrato `of_session` de la APK nativa. Reforzar el motor actual es una alternativa de menor impacto. [Auditoría de autenticación](AUDIT-AUTH.md)
- El Harness combina checks útiles con continuidad externa y perfiles de agentes. CI puede duplicar suites, verify repite backend con baseline y la selección de UI no ejecuta validación visual. OrangeTraining aporta un precedente directo y OrangeWeb Core uno con supervisor opcional. [Auditoría del Harness](AUDIT-HARNESS.md)

## Decisiones para aprobar

1. Adoptar un piloto de ciclo directo y mantener el supervisor como opción durante la transición, o conservar la entrada automática actual. Aprobar por separado cambios a CI y retirada de componentes.
2. Priorizar el endurecimiento del motor actual o autorizar una prueba aislada de Better Auth. Decidir la migración solo tras probar compatibilidad de runtime, credenciales, revocación y APK.
3. Si se migra, aprobar la política de sesiones durante el corte, el tratamiento de credenciales cambiadas durante coexistencia y el plazo de soporte de la APK antigua. Separar autorización de migración, distribución, integración y despliegue.

## Riesgos prioritarios y dependencias

- **Alto.** Cambiar el UUID de negocio puede romper ownership, grants y colas de sincronización. Definir invariantes de datos antes de diseñar el backfill.
- **Alto.** Cambiar cookie, estados o revocación puede cerrar sesiones Android o dejar autorizaciones antiguas vivas. Congelar el contrato y verificar en dispositivo antes de corte y de retirada.
- **Alto.** Adelgazar checks sin comparar cobertura puede omitir regresiones, especialmente UI, API compartida y Android. Demostrar paridad antes de retirar controles. Validar por separado las protecciones de main y la activación del deploy.
- **Medio.** El puente ESM puede fallar en arranque o despliegue real. Probarlo de forma aislada y conservar el camino anterior mientras el corte sea reversible.

| Fase | Dependencia | Estado |
| --- | --- | --- |
| Auditorías y continuidad | Inspección local del commit indicado | Completada |
| Paridad de checks y piloto directo | Aprobación del alcance del Harness | Pendiente |
| Línea base de autenticación y APK | Aprobación de pruebas y acceso a dispositivo/entorno, independiente del piloto del Harness | Pendiente |
| Reforzar motor actual o probar Better Auth | Línea base común y elección explícita | Pendiente de decisión |
| Retirar orquestación redundante | Evidencia del piloto y consumidores confirmados | Pendiente |
| Piloto de migración y eventual corte | Resultado viable del spike, aprobación de diseño y rollback probado, autorizaciones de APK/SQL/producción según etapa | Condicional |

**Próxima acción propuesta.** Aprobar el alcance del piloto directo y la línea base de autenticación como tareas separadas. El piloto puede comprobar paridad de CI en paralelo con la definición del contrato de compatibilidad Android.

**Para retomar en otro chat.** Leer las dos auditorías, comprobar `git status --short --branch` y comparar el SHA actual con el auditado. Revisar cambios posteriores solo en las superficies implicadas. Indicar qué fase se autoriza y qué operaciones Git, de entorno o de entrega están incluidas. Volver a las rutas y criterios de aceptación de la auditoría correspondiente antes de realizar cambios.
