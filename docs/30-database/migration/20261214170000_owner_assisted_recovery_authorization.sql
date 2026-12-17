BEGIN;

ALTER TABLE public.auth_users ADD COLUMN totp_assisted_authorization_id uuid;

CREATE UNIQUE INDEX audit_owner_assisted_recovery_authorization
ON public.audit_logs ((after_data ->> 'authorization_id'))
WHERE action = 'owner_assisted_recovery_authorized';

COMMIT;
