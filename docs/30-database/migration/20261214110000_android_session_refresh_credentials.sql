ALTER TABLE public.auth_sessions ADD COLUMN android_refresh_hash text;

CREATE UNIQUE INDEX auth_sessions_android_refresh_hash
ON public.auth_sessions (android_refresh_hash)
WHERE android_refresh_hash IS NOT NULL;
