BEGIN;

CREATE VIEW public.better_auth_users AS
SELECT u.id,
       COALESCE(p.preferred_name, NULLIF(concat_ws(' ', p.first_name, p.last_name), ''), u.email) AS name,
       u.email,
       u.email_verified AS "emailVerified",
       NULL::text AS image,
       u.created_at AS "createdAt",
       u.updated_at AS "updatedAt"
FROM public.auth_users u
LEFT JOIN public.persons p ON p.id = u.person_id;

CREATE TABLE public.better_auth_sessions (
    id text PRIMARY KEY,
    token text NOT NULL UNIQUE,
    "userId" uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
    "expiresAt" timestamptz NOT NULL,
    "createdAt" timestamptz NOT NULL,
    "updatedAt" timestamptz NOT NULL,
    "ipAddress" text,
    "userAgent" text
);

CREATE INDEX better_auth_sessions_user_idx ON public.better_auth_sessions ("userId");

CREATE FUNCTION public.revoke_better_auth_sessions_on_password_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM public.better_auth_sessions WHERE "userId" = NEW.id;
    RETURN NEW;
END;
$$;

CREATE TRIGGER revoke_better_auth_sessions_on_password_change
AFTER UPDATE OF password_hash ON public.auth_users
FOR EACH ROW WHEN (OLD.password_hash IS DISTINCT FROM NEW.password_hash)
EXECUTE FUNCTION public.revoke_better_auth_sessions_on_password_change();

COMMIT;
