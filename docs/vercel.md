# Deploy Sentrix on Vercel

Import [Mscient/Sentrix](https://github.com/Mscient/Sentrix) once. The [service definitions](../vercel.json) belong at the repository root.

| Import field | Value |
| --- | --- |
| Team | Nemesis (Hobby) |
| Project name | `sentrix` |
| Production branch | `main` |
| Root directory | `./` |
| Application preset | Services |
| Automatic code and security reviews | Leave off on Hobby |
| Build, install and output overrides | Leave unset. Each service has a Dockerfile. |
| Prisma Postgres integration | Skip. Sentrix requires custom PostgreSQL roles. |
| Redis integration | Connect a dedicated, persistent Redis instance with a TCP URL, Pub/Sub and `noeviction`. |

Use the grouped **Services** import for the repository root. Skip the **Import single project** buttons beside individual apps. Both services use `Dockerfile.vercel` so Vercel's framework detector gives the container priority. The archived npm and framework files end in `.reference` to keep them out of discovery.

If a deployment reports `NEXT_NO_VERSION` or the import lists `published-platform`, check that the selected branch contains [the current configuration](../vercel.json) and that the root is the repository root. In **Settings → Build and Deployment**, clear any `next build` override and check the framework preset. Start a fresh import of `main` under a new name if the existing project is locked to Next.js. Copy the five environment variables to that project and connect its storage before deploying. Keep only one active deployment consuming a given production queue. Verify both services below before switching domains.

| Service | Root | Access | Responsibility |
| --- | --- | --- | --- |
| `app` | `.` | Public on `/(.*)` | Express serves the built Vite dashboards, REST endpoints at `/api` and Socket.IO at `/socket.io`. Access to simulation data requires a session. BullMQ runs in this process. |
| `ml` | `ml` | Internal only | FastAPI serves the benchmark, scores, explorer, batch inference and training. Only `app` has a binding to it. |

The [version 3 reference](../published-platform/README.md) stays in the repository. The active app includes the original replay and all dashboards. Select **Presenter → Use original replay** to rehearse the scripted scenario.

## 1. Prepare storage

Use a fresh, dedicated PostgreSQL 16 database. The setup login must be able to create roles, grant membership, take the new roles with `SET ROLE` and create schemas owned by them. [Prisma Postgres does not support these custom roles](https://www.prisma.io/docs/postgres/faq). Prisma ORM in the app works with a compatible PostgreSQL server.

In PowerShell with Node.js and `psql` installed, run the following from the repository root. Supply the provider's direct setup connection in `$env:SETUP_DATABASE_URL` for this shell only. Store the generated password in a password manager before closing this shell. Run the bootstrap only once per fresh database.

```powershell
$env:SENTRIX_DB_PASSWORD = node -p "require('node:crypto').randomBytes(32).toString('hex')"
psql "$env:SETUP_DATABASE_URL" -X -v ON_ERROR_STOP=1 --single-transaction -f prisma/init.sql
```

If the command fails, resolve the database permissions before deployment. Use the new `sx_api` login for the app. Keep the setup credentials out of Vercel. Use a Redis instance supporting BullMQ, standard TCP connections and Pub/Sub. A REST endpoint alone is insufficient. Keep separate databases, Redis instances and secrets for preview and production. A preview using production storage could consume production jobs and change presenter sessions.

## 2. Enter project environment variables

Set the five values below for the intended deployment environment. Keep the provider's TLS options on the connection URLs. Store raw values without quotes or a `VITE_` prefix.

| Name | Value |
| --- | --- |
| `DATABASE_URL` | Direct PostgreSQL connection for `sx_api`, for example `postgresql://sx_api:<generated-password>@<host>:5432/<database>?sslmode=verify-full`. |
| `REDIS_URL` | Provider TCP connection, typically `rediss://default:<password>@<host>:<port>/0`. Use the integration's value if it already supplies this key. |
| `JWT_SECRET` | Independent random signing secret, at least 32 characters. |
| `PRESENTER_KEY` | Private presenter sign-in key, at least 24 characters. Keep this for opening the dashboard. |
| `ML_KEY` | Shared secret for the two services, at least 32 characters. Keep it stable across redeployments so previously trained releases can be verified. |

For Supabase, use the Session pooler on port 5432 with the restricted `sx_api.<project-ref>` user and the host shown in the project's Connect dialog. The Express service trusts the supplied Supabase Root 2021 CA for pooler connections, with full certificate and hostname verification. The certificate is public and shipped in `api/certs`. No separate private certificate variable is needed.

Generate the last three values locally with one PowerShell command. Copy them into Vercel privately.

```powershell
node -e "for (const k of ['JWT_SECRET','PRESENTER_KEY','ML_KEY']) console.log(k+'='+require('node:crypto').randomBytes(32).toString('hex'))"
```

Leave `ML_SERVICE_URL` unset. [Vercel injects the binding](https://vercel.com/docs/services/bindings) into the running app. No binding is used in the browser, build, or routing middleware. Keep `ML_URL`, `REDIS_HOST`, `REDIS_PORT`, `BIND` and `PORT` unset on Vercel. Each image listens on port 80 by default. No external AI key is required.

## 3. Test and deploy

For a local test, start Docker Desktop with Linux containers. Use an isolated test database and Redis reachable from Docker. Supply test values for the same five variables. From the repository root, run

```powershell
npx vercel@latest dev --local
```

For a linked project with development variables, use `npx vercel@latest dev`. [Vercel's container runtime](https://vercel.com/docs/functions/runtimes/container) requires Docker for this local test. The original `node start.mjs` command still runs the local Compose setup independently.

In the Vercel import, select **Deploy** once storage, secrets and services are in place. The first ML image build trains the two synthetic baselines. Allow several minutes. After deployment, open the assigned domain and verify these steps.

1. `/api/health` returns JSON with `ready: true` and a baseline model name.
2. Sign in at `/` with the presenter key. Open separate User UPI, bank and CFIS sessions and replay hidden fraud. Verify updates across all three windows and refresh a direct path such as `/bank/B`.
3. Check **Model explanations** and **Scale lab**. A direct public POST to `/score` must not return a model score. The public URL belongs to Express.
4. In a test workspace, resolve an eligible review, train a candidate, and verify it is still available after a restart. A model must pass the validation gate before promotion.

The Vercel setup targets an interactive simulation. A cold app reads pending work from the PostgreSQL outbox. BullMQ uses stable job IDs so concurrent app instances can share Redis. When Vercel suspends idle containers, processing can pause until the next visit. Keep the demo open while training. The baseline models ship in the ML image. Redis holds signed candidate artifacts and queue state. Preserve Redis, PostgreSQL and the corresponding `ML_KEY` together.
