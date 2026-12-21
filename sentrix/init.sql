-- Bootstrap once on a fresh PostgreSQL 16 cluster.
\getenv sentrix_db_password SENTRIX_DB_PASSWORD
CREATE ROLE sx_api LOGIN NOINHERIT PASSWORD :'sentrix_db_password';
CREATE ROLE sx_control NOLOGIN NOINHERIT;
CREATE ROLE sx_bank_a NOLOGIN NOINHERIT;
CREATE ROLE sx_bank_b NOLOGIN NOINHERIT;
CREATE ROLE sx_bank_c NOLOGIN NOINHERIT;
CREATE ROLE sx_cfis NOLOGIN NOINHERIT;
GRANT sx_control,sx_bank_a,sx_bank_b,sx_bank_c,sx_cfis TO sx_api;
CREATE SCHEMA sx_control AUTHORIZATION sx_control;
CREATE SCHEMA sx_bank_a AUTHORIZATION sx_bank_a;
CREATE SCHEMA sx_bank_b AUTHORIZATION sx_bank_b;
CREATE SCHEMA sx_bank_c AUTHORIZATION sx_bank_c;
CREATE SCHEMA sx_cfis AUTHORIZATION sx_cfis;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
