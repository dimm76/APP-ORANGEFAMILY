BEGIN;

CREATE OR REPLACE FUNCTION public.revoke_better_auth_sessions_on_password_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    DELETE FROM public.better_auth_sessions
    WHERE "userId" = NEW.id
      AND id IS DISTINCT FROM NULLIF(current_setting('orangefamily.keep_web_session', true), '');
    RETURN NEW;
END;
$$;

COMMIT;
