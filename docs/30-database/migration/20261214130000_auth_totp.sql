BEGIN;

ALTER TABLE public.auth_users
    ADD COLUMN totp_secret text,
    ADD COLUMN totp_pending_secret text,
    ADD COLUMN totp_pending_until timestamptz,
    ADD COLUMN totp_last_step bigint,
    ADD COLUMN totp_revision integer NOT NULL DEFAULT 0;

CREATE FUNCTION public.require_legacy_session_totp()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF EXISTS (SELECT 1 FROM public.auth_users WHERE id = NEW.user_id AND totp_secret IS NOT NULL)
       AND current_setting('orangefamily.verified_totp_user', true) IS DISTINCT FROM NEW.user_id::text THEN
        RAISE EXCEPTION 'A second factor is required for this session';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER require_legacy_session_totp
BEFORE INSERT ON public.auth_sessions
FOR EACH ROW EXECUTE FUNCTION public.require_legacy_session_totp();

COMMIT;
