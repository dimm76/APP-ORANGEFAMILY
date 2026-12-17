BEGIN;

ALTER TABLE public.auth_users
    ADD COLUMN totp_emergency_hash text,
    ADD COLUMN totp_owner_recovery_hash text,
    ADD COLUMN totp_recovery_required boolean NOT NULL DEFAULT false;

CREATE FUNCTION public.clear_totp_configuration_on_password_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    NEW.totp_pending_secret := NULL;
    NEW.totp_pending_until := NULL;
    NEW.totp_owner_recovery_hash := NULL;
    RETURN NEW;
END;
$$;

CREATE TRIGGER clear_totp_configuration_on_password_change
BEFORE UPDATE OF password_hash ON public.auth_users
FOR EACH ROW WHEN (OLD.password_hash IS DISTINCT FROM NEW.password_hash)
EXECUTE FUNCTION public.clear_totp_configuration_on_password_change();

COMMIT;
