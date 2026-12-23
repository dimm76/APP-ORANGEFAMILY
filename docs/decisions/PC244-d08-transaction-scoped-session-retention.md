# PC244 · Conservar la sesión actual dentro de D08

## Decisión

El cambio autenticado adquiere el bloqueo de la identidad y comprueba, dentro de la misma transacción, que la sesión presentada sigue vigente y que la contraseña actual es correcta. El trigger de cambio de contraseña conserva por defecto su revocación global. Para D08, Node indica únicamente el identificador de la sesión web validada mediante un ajuste local de PostgreSQL que caduca al terminar la transacción. Si el cambio parte de una sesión heredada, se conserva esa fila al actualizar las sesiones heredadas y el trigger revoca todas las web. Contraseña, revocaciones y auditoría se confirman juntas.

La excepción pertenece a la transacción del cambio autenticado y no se toma del cuerpo de la petición. El reset público y el backend anterior pueden seguir usando el trigger sin activar la excepción.

## Reversibilidad

La decisión es reversible mediante una migración compensatoria que restablezca el trigger de revocación global, después de retirar el endpoint que aplica D08. Las revocaciones ya realizadas son irreversibles. La migración no cambia las identidades ni obliga a restaurar credenciales históricas.
