CREATE TABLE public.auth_request_limits (
    scope text NOT NULL,
    origin_hash text NOT NULL,
    window_start timestamptz NOT NULL,
    attempts integer NOT NULL CHECK (attempts > 0),
    PRIMARY KEY (scope, origin_hash)
);
