# PC244 · El adaptador Better Auth para sesiones web

**Estado.** Adoptado para el walking skeleton local.

## Contexto

El plan ya elige Better Auth y exige conservar el UUID, los permisos y el contrato Android. El backend existente usa CommonJS, valida el hash vigente y es la fuente de autorización. Better Auth 1.7.30 ofrece APIs ESM, cookies firmadas y un adaptador PostgreSQL.

## Decisión

Integrar la versión exacta 1.7.30 mediante importación dinámica, detrás de las rutas Express de acceso y cierre actuales. La cabecera explícita de React y el origen configurado seleccionan el flujo web. Las solicitudes Android conservan su flujo existente. Express no monta el router público de Better Auth. Solo utiliza el inicio y cierre de sesión internos del adaptador, y la lectura de sesiones.

Al entrar por la vía web se limpia la cookie heredada en ese navegador. Si una petición presenta una cookie web inválida, queda sin autenticar aunque también presente una cookie heredada. Una petición que solo presenta `of_session` conserva el recorrido de la APK.

La vista PostgreSQL proyecta `auth_users` con los mismos UUID. El hash, los permisos, el bloqueo y las relaciones conservan una sola fuente. Better Auth gestiona las sesiones web y sus cookies. El PostgreSQL desechable del spike demostró que la comprobación de esquema de la biblioteca exige también tablas para cuentas y verificaciones. El adaptador comprueba al arrancar sus dos objetos de almacenamiento y la prueba de integración verifica el recorrido real. Estas rutas no necesitan tablas nuevas para credenciales de cuenta o tokens de verificación.

La modificación de contraseña del flujo existente invalida las sesiones web en la misma transacción de base de datos. El cambio autenticado posterior de D08 deberá distinguir de forma explícita la sesión que conserva. El intervalo de la sesión web en esta etapa copia la vigencia actual; la política de renovación D07 queda fuera de este paso.

## Reversibilidad

El adaptador es reversible en código y configuración. Al desactivar su configuración, las rutas vuelven al flujo heredado, y las sesiones exclusivamente web requieren iniciar sesión de nuevo. La migración es aditiva y se puede dejar instalada durante una reversión del backend; conservarla mantiene la invalidación de sesiones web por cambios de contraseña ejecutados desde el backend anterior. Retirar los objetos de sesión descartaría las sesiones web que aún existan y exige decisión separada. Volver a habilitar el adaptador requiere verificar la vigencia de las sesiones existentes.
