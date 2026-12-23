# PC244 · Contadores de peticiones de autenticación

Se conserva el bloqueo de la cuenta en `auth_users`. Como control complementario, los límites por ruta y origen comparten un contador PostgreSQL con actualización atómica. Dos instancias Node aplican la misma ventana sin depender de un mapa en memoria. El contador tiene una fila por combinación y registra un hash del origen, la ventana y el total, sin credenciales. La opción de proxy está desactivada por defecto. Habilitarla exige revisar que el proxy confiable sea el salto local que añade la dirección real al final de la cadena.

La decisión es reversible retirando el middleware antes de retirar la tabla. El bloqueo previo por cuenta sigue disponible. El contador no modifica usuarios, sesiones ni permisos. Antes de publicar queda por fijar la operación periódica de limpieza de ventanas antiguas y validar el origen efectivo en la topología de despliegue.
