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

SET ROLE sx_control;
CREATE TABLE sx_control."Room" (
  "id" INTEGER NOT NULL PRIMARY KEY,
  "version" INTEGER NOT NULL,
  "run" INTEGER NOT NULL,
  "active" TEXT NOT NULL,
  "previous" TEXT NOT NULL,
  "state" JSONB NOT NULL
);
RESET ROLE;

SET ROLE sx_control;
CREATE TABLE sx_control."Session" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "role" TEXT NOT NULL,
  "expires" TIMESTAMP(3) NOT NULL,
  "claimed" BOOLEAN NOT NULL
);
RESET ROLE;

SET ROLE sx_control;
CREATE TABLE sx_control."Release" (
  "name" TEXT NOT NULL PRIMARY KEY,
  "fit" JSONB NOT NULL,
  "score" DOUBLE PRECISION NOT NULL,
  "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
RESET ROLE;

SET ROLE sx_control;
CREATE TABLE sx_control."Audit" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "actor" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "verb" TEXT NOT NULL,
  "run" INTEGER NOT NULL,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
RESET ROLE;

SET ROLE sx_control;
CREATE TABLE sx_control."Transfer" (
  "run" INTEGER NOT NULL,
  "ref" TEXT NOT NULL,
  "sender" TEXT NOT NULL,
  "recipient" TEXT NOT NULL,
  "paise" INTEGER NOT NULL,
  "status" TEXT NOT NULL,
  PRIMARY KEY ("run","ref")
);
RESET ROLE;

SET ROLE sx_control;
CREATE TABLE sx_control."Balance" (
  "run" INTEGER NOT NULL,
  "token" TEXT NOT NULL,
  "paise" INTEGER NOT NULL CHECK ("paise" >= 0),
  PRIMARY KEY ("run","token")
);
RESET ROLE;

SET ROLE sx_control;
CREATE TABLE sx_control."Outbox" (
  "id" SERIAL NOT NULL PRIMARY KEY,
  "kind" TEXT NOT NULL,
  "run" INTEGER NOT NULL,
  "status" TEXT NOT NULL,
  "message" TEXT NOT NULL,
  "created" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
RESET ROLE;

SET ROLE sx_bank_a;
CREATE TABLE sx_bank_a."BankA" (
  "run" INTEGER NOT NULL PRIMARY KEY,
  "data" JSONB NOT NULL
);
RESET ROLE;

SET ROLE sx_bank_b;
CREATE TABLE sx_bank_b."BankB" (
  "run" INTEGER NOT NULL PRIMARY KEY,
  "data" JSONB NOT NULL
);
RESET ROLE;

SET ROLE sx_bank_c;
CREATE TABLE sx_bank_c."BankC" (
  "run" INTEGER NOT NULL PRIMARY KEY,
  "data" JSONB NOT NULL
);
RESET ROLE;

SET ROLE sx_cfis;
CREATE TABLE sx_cfis."Network" (
  "run" INTEGER NOT NULL PRIMARY KEY,
  "data" JSONB NOT NULL
);
RESET ROLE;

