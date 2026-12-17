CREATE TABLE public.auth_totp_recovery_codes (
    user_id uuid NOT NULL REFERENCES public.auth_users(id) ON DELETE CASCADE,
    revision integer NOT NULL,
    code_hash text NOT NULL,
    PRIMARY KEY (user_id, code_hash)
);
