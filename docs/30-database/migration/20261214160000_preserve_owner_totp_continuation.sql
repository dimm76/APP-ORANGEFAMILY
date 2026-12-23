BEGIN;

CREATE OR REPLACE FUNCTION public.clear_totp_configuration_on_password_change()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF OLD.totp_recovery_required AND OLD.totp_owner_recovery_hash IS NOT NULL THEN
        RETURN NEW;
    END IF;
    NEW.totp_pending_secret := NULL;
    NEW.totp_pending_until := NULL;
    NEW.totp_owner_recovery_hash := NULL;
    RETURN NEW;
END;
$$;

COMMIT;
