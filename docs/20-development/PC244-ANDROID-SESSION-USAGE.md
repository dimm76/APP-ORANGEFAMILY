# PC244 · Observar el uso de sesiones Android

En un entorno autorizado, usar esta consulta de solo lectura para contar sesiones que hayan autenticado una petición en los últimos 30 días. La categoría se refiere al contrato de sesión. También puede incluir clientes que utilicen el contrato antiguo fuera de la APK.

```sql
SELECT CASE WHEN android_refresh_hash IS NULL THEN 'of_session heredada'
            ELSE 'Android renovable' END AS contrato,
       count(*) AS sesiones_observadas
FROM public.auth_sessions
WHERE last_seen_at >= now() - interval '30 days'
GROUP BY 1
ORDER BY 1;
```

Node actualiza la última observación como máximo una vez al día por sesión. La observación no renueva el acceso, no expone identificadores ni hashes en el resultado y no modifica las decisiones de revocación. Las sesiones aún no observadas se excluyen. La consulta no autoriza la retirada del contrato heredado.
