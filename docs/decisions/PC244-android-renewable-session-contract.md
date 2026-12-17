# PC244 · Credenciales renovables Android en la API Node

## Decisión

La APK compatible conserva el formato de la cookie de acceso que usan los consumidores existentes. La opción Android del acceso emite además una clave de renovación. La APK ya instalada conserva su contrato de acceso y su caducidad. La clave de renovación se guarda cifrada con Android Keystore y el backend guarda solo su hash en la fila de dispositivo existente. El intercambio exige una sesión heredada vigente y no cambia su identidad.

La renovación sustituye la clave y la cookie de acceso por un único cambio condicional en PostgreSQL. Antes de enviar la petición, Android guarda la clave sucesora junto con la anterior. Puede repetir esa misma transición al perder la respuesta. Un reintento con otra sucesora no puede volver a gastar una clave ya sustituida. El uso del hash en la misma fila de sesión une la revocación por dispositivo, D03, D05 cuando se implemente y D08. La expiración de la cookie corta el acceso, y una clave de renovación legítima puede restaurarlo después de meses. Los errores transitorios conservan la credencial cifrada de sesión y el trabajo local; el 401 definitivo de la renovación obliga a volver al inicio de sesión.

## Reversibilidad

Es aditivo para el backend y conserva la lectura del almacenamiento cifrado anterior. Revertir el backend preservando el esquema mantiene las revocaciones y las cookies heredadas legítimas. La APK compatible pierde la capacidad de intercambiar o renovar mientras esté activo el backend anterior. Las transiciones de clave ya confirmadas no se deshacen. Esta limitación impide presentar el rollback del backend como continuidad ilimitada de la APK compatible.
