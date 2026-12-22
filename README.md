# Sentrix · UPI Guard

## Run the published UPI Guard platform

The [published platform source](published-platform/) contains the complete version 3 simulation, including its original sign-in page, server-side role checks, room service, migrations, replay engine and lab download. Only the site-specific hosting ID is omitted. The hosted deployment supplies ChatGPT sign-in. Local development uses the platform's simulated identity and a separate local database.

Install Node.js 24 with npm. From the repository root run

```sh
node original.mjs
```

The first launch installs the locked dependencies, builds the worker and initializes the local database. Open the loopback URL printed by the terminal, normally [127.0.0.1:5173](http://127.0.0.1:5173). Choose **Open local preview** if prompted. All local sign-in options use test identities. Keep this development server on your computer. Stop it with Ctrl+C. Run the same command to return to the simulation.

Select **Live simulation → Set up screens → Create three links** to open User UPI, Bank A and CFIS in separate tabs. Bank B and Bank C are available in the bank selector and as separate invitations. Try **On-time warning → Replay hidden fraud**, then use the customer tab to choose **Pay ₹5,000 → Receive a refund**. Follow the [two-minute walkthrough](published-platform/README.md) for the case queue, referrals, payment replay, scorecard and scale lab.

This version uses scripted scores, just like the published simulation. For real model training and inference, launch the Sentrix application below. The two applications have separate sessions, access controls and databases.

## Run Sentrix with trained scoring

A synthetic three-bank fraud investigation lab. The Express application owns payments, authentication, case review, CFIS evidence, the decision policy and model releases. The private Python service supplies trained risk scores and explanations. All participants use the original UPI Guard dashboards. The presenter can switch the whole session between the reference replay and trained scoring.

### Start the Docker services

Install Node.js 24 and start Docker Desktop with Linux containers, or use Docker Engine with Compose v2. Extract the project, open a terminal in the folder containing `start.mjs` and run

```sh
node start.mjs
```

1. The launcher creates `.env.sentrix` locally. Docker builds the app, starts PostgreSQL and Redis, then trains the first model bundles. The first launch needs internet access for packages and container images. Wait for the ready message.
2. Open [Sentrix on this computer](http://127.0.0.1:8000). Choose **Continue with presenter key**. In the generated `.env.sentrix` file, copy the value after `PRESENTER_KEY=` into the sign-in form. Keep the entire file private.
3. Choose **Set up screens → Create three links**. If someone has already joined, use **Create missing links**. Open each link in its own tab. The links give separate views for User UPI, Bank A and CFIS. Create Bank B or C invitations when needed. Unused links expire after ten minutes. Claimed sessions last up to two hours. The presenter session lasts 24 hours.
4. Run `node start.mjs --stop` to stop the application. The same startup command restarts it. PostgreSQL, Redis and the model directory have separate persistent volumes. Keep the volumes and their original credentials together.

This edition uses a new Compose project called `sentrix-planned`. It does not migrate data from earlier installations. Stop any other application on port 8000 first. The default port is accessible only on the same computer. The invitation links will work in separate tabs or browser profiles on that computer.

```sh
docker compose --env-file .env.sentrix ps
docker compose --env-file .env.sentrix logs -f app ml
```

## Original UPI Guard walkthrough

[Live simulation](http://127.0.0.1:8000/#present) opens the three linked screens and uses the original scenario scores. Use this mode to explain a specific decision to judges. Existing local installations can run `node start.mjs` again. Startup adds the guided table to the existing database without deleting the ledger or retraining the active release.

1. Choose **On-time warning → Replay hidden fraud**. Seven senders pay two collectors. X forwards ₹19,600 and Z forwards ₹11,400 to Y. CFIS identifies G-42. Pause, advance one event at a time or skip to the customer request.
2. From **User UPI**, choose **Pay ₹5,000 → Receive a refund**. Transaction X-Ray shows the local score of 32, the shared warning and the mismatch between the refund answer and outgoing payment. Inspect the zero debit, zero credit and nine posted transfers. Report the suspected scam.
3. In **Bank dashboard**, open A-017 from **Case queue** and read the **Decision trail**. Save a finding with fictional evidence. Ask Bank B for a review, switch banks and accept the request. Check which fields appear in the CFIS registry. Withdraw G-42 and verify that the earlier bank decision stays intact. Export the JSON trace before resetting.
4. Repeat with **Delayed warning**. Compare the posted P-204 with the proposed P-205 debit from X. **Account review** explains the distinction between an account concern and a payment decision. Try **Busy canteen** and **CFIS off** as controls.
5. Use **Payment replay** to compare V0–V3, timing and examples without changing the shared case. In **Scale lab**, configure the network, inject any of the seven scenarios, inspect a transaction, compare policies or export CSV and JSON. Its browser-generated traffic stays separate. The lab ZIP contains the original standalone simulator.
6. Open **Controls & access → Access log** to inspect actions and reads. The original scorecard shows the study plan. Rehearsals and sample cases stay outside the training pipeline.

## Use trained scoring on the same dashboards

Open **Presenter → Use trained scores**. The header changes to **Trained scores** on the connected screens. Your role, invitations, current page and navigation stay in place. The server keeps the reference replay and the trained payment history separate. Select **Presenter → Use original replay** to return. The scoring choice is shared across this installation and returns to the original replay when the 24-hour demonstration room renews.

All entry points, including `/live`, `/upi`, `/bank/B`, `/cfis`, `/scorecard`, `/models`, `/scale` and `/access`, open the same interface. Old invitations work until claimed, revoked or expired. The server checks each role before returning bank, customer or CFIS data.

1. **Busy canteen** — pay a familiar supplier. Inspect the regular merchant profile in Bank B.
2. **On-time warning** — choose **Replay hidden fraud**. Watch X and Z forward funds from seven payers to Y. Inspect the nine posted transfers in the CFIS dashboard. The clock pauses for the customer.
3. **User UPI** — select **Pay ₹5,000 → Receive a refund**. The local payment score starts Low on the initial v2 release. The graph match raises it to Medium. The refund answer contradicts the outgoing direction and stops the debit. Check the bank’s two decision revisions and the unchanged CFIS graph. Select **Interactive transfer graph** on CFIS to inspect individual transfers.
4. **Bank dashboard** — open **Model explanations** for the score breakdown or **Explore payments** for held-out transactions. Open the payment review and confirm a simulated scam. Enter fictional evidence. The reviewed indicator is available for 60 seconds. Select **Test reviewed payee** on the presenter screen and pay again to test the registry separately from the graph.
5. **Delayed warning** — pay again. The initial payment posts before the signal arrives. At 10:01:00 the indicator has expired. Inspect Bank B’s local account concern and separate verification decision on the proposed ₹4,900 onward debit. A payment label and a mule-account label are separate findings.
6. **CFIS off** — repeat using local checks. Use **Inputs** to change amount, device, location, pending attempts and V0–V3 policy. Use **Export trace** to preserve the synthetic record.
7. **Model releases → Trained releases** — close an eligible review, train a candidate and inspect sample counts and mean validation average precision. A candidate must pass the validation gate. Switching a release requires a reason. Start a new run to use it. Rollback switches the following run back to the previous release.
8. **Presenter → Trained model playback** — play or inspect 16,667 held-out requests scored by the model pinned to the run. The slider controls playback speed. The lab compares pre-response actions using matched histories. No intent response is inferred and no money is posted. **Scorecard → Measured results** reports the frozen v1 and v2 evaluation including simulated responses and lower prevalence.

## Architecture and source

| Layer | Implementation | Responsibility |
| --- | --- | --- |
| Application | Node.js, Express.js and TypeScript | [REST routes](api/index.ts), [policy and feature extraction](api/risk.ts), [payment and review workflow](api/workspace.ts) |
| Authentication and validation | JWT, Zod and Express rate limiting | Signed expiring sessions, server-side revocation, one-use invitations and validated action payloads |
| Persistence | Prisma ORM, PostgreSQL 16 | [Schema](prisma/schema.prisma), [bootstrap roles](prisma/init.sql), [transactions](api/db.ts), balances in paise, bank and CFIS snapshots |
| Events | BullMQ, Redis and Socket.IO | [Durable outbox and training worker](api/jobs.ts), scoped REST refreshes after socket notifications |
| Training and inference | Axios to a private FastAPI service | [Numeric scoring, training and batch inference](ml/service.py), [model pipeline](ml/learning.py) and [seeded generator](ml/data.py) |
| Logs | Pino | Structured HTTP and worker events. A separate database audit log captures sign-ins, reviews and model changes |
| Guided walkthrough | React entry, original browser modules, Express and PostgreSQL | [Entry](web/entry.tsx), [views and controls](web/guided/boot.js), [shared simulation engine](shared/simulation.js), [role projections](api/guided/room.mjs) and [persistence](api/guided.ts) |
| Web | React, TypeScript, Vite, Tailwind CSS, local shadcn/ui components and Radix primitives | [Shared dashboard shell](web/guided/boot.js), [model tools](web/main.tsx), [details](web/screens.tsx), [UI components](web/components/ui/index.tsx) |
| Browser data | React Router, TanStack Query, Axios and Socket.IO Client | Navigation, role-projected state, mutations and live cache invalidation |
| Analytics | Recharts and Cytoscape.js | [Benchmark charts](web/analysis.tsx), [interactive transfer graph](web/network.tsx) and [model playback](web/scale.tsx) |

Express serves the production SPA. A browser sends its JWT to Express, which checks the corresponding session and role in PostgreSQL. The socket sends refresh notifications. Express supplies only the allowed state when that browser refetches. With trained scoring, bank data, account labels and CFIS projections use separate PostgreSQL roles and schemas. In the walkthrough, Express reconstructs the original scenario from guided events and returns a role-specific view. One trusted application login can switch between these roles. The presenter can see all demonstration views.

A bank builds numeric features from its own simulated history. Axios sends those feature vectors to FastAPI. Each bank has an XGBoost payment model T and an account model M, an Isolation Forest feature, probability calibration and a logistic regression baseline. Tree SHAP explains the raw margin. The 0–100 indices map calibrated probabilities to policy bands. Express applies the bank decision, records revisions and posts balances and the event in the same database transaction. BullMQ delivers new posted transfers and runs retraining jobs. The preloaded history is inserted synchronously to make the replay reproducible.

The Python evaluation code runs the policy on frozen simulated histories. The live policy runs in TypeScript. The integration test compares the batch flag totals to the benchmark. The reference data contains 100,000 attempts across 5,000 accounts over 90 days per seed. v1 and v2 use labels available by days 40 and 50. Days 51–60 calibrate scores, 61–75 select models and thresholds, and 76–90 form the holdout. See [benchmark.json](docs/benchmark.json) for the saved run. First startup creates new trusted local model artifacts. No model binaries, private keys, database contents or dependency directories are distributed.

## Development

Run the stack once before using the Vite development server. From the project root, use Node.js 24.

```sh
npm ci --ignore-scripts
npm run build
npm test
npm run dev:web
```

Vite proxies `/api` and `/socket.io` to the Express process at port 8000. The production build includes Prisma client generation and a strict TypeScript check. The [dashboard test](tests/dashboard.mjs) checks the rendered HTML for 558 reference states, including all replay combinations and the network simulator, against the original version 3 output.

### Native services without Docker

Use a fresh dedicated PostgreSQL 16 cluster with an empty `sentrix` database, a local Redis instance and Python 3.12 in a virtual environment. These commands assume a POSIX shell and an administrator connection for the one-time bootstrap. Run `node start.mjs --prepare-only` first. Load only your own locally generated environment file.

```sh
set -a
. ./.env.sentrix
set +a
export DATABASE_URL="postgresql://sx_api:${SENTRIX_DB_PASSWORD}@127.0.0.1:5432/sentrix"
psql -v ON_ERROR_STOP=1 -d sentrix -f prisma/init.sql
python -m pip install -r requirements.txt
python -m uvicorn ml.service:app --host 127.0.0.1 --port 8010
```

In a second shell, load the same local environment and export `DATABASE_URL` again. Run `npm ci --ignore-scripts`, `npm run build` and `npm start`. Use `npm run dev:api` for watch mode. Redis defaults to `127.0.0.1:6379`. Optional overrides include `REDIS_HOST`, `REDIS_PORT`, `ML_URL` and `SENTRIX_HOME`. Never point this bootstrap at an existing bank database.

### Integration checks

Use a disposable test installation with its own database, Redis and model directory. The tests exercise both modes, modify the shared simulation, replace invitations and write labels. Start the API and ML service first. The integration process needs the same environment variables as the API. On the container deployment, use a separate test installation and run

```sh
docker compose --env-file .env.sentrix exec -e TEST_TRAIN=1 app npm run test:integration
```

For a native test installation run `TEST_TRAIN=1 npm run test:integration`. For the optional browser workflow, install Python Playwright and its Chromium browser, set `PRESENTER_KEY` from the test installation and run `python tests/browser.py`. Set `CHROMIUM_BIN` only when using an existing executable.

## Limits

This is a local, single-workspace simulation. It uses fictional accounts, simplified graph thresholds, simulated timing and synthetic outcomes. It has no live UPI connection, production identity federation or bank signing infrastructure. Use fictional evidence only and never enter real credentials, a PIN or an OTP. The benchmark does not measure losses prevented. The scale playback and local model timings do not establish production throughput or an end-to-end latency guarantee.
