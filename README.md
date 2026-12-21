# Sentrix · UPI Guard

Run a synthetic payment through three banks, a customer UPI screen and a Central Fraud Intelligence Service (CFIS). Each bank trains a payment fraud model **T** and a mule-account model **M**. CFIS detects relationships across posted transfers. The payer bank makes the decision.

This is a self-hosted simulator for Design A, revision 2. Use fictional data only. There is no connection to UPI, NPCI, a bank core or a live identity provider. Never enter account details, PINs or OTPs.

## Start the full application

Install Python 3 and start Docker Desktop with Linux containers, or use Docker Engine with Compose v2. The app container uses Python 3.12. From the extracted project directory, run

```sh
python start.py
```

On Windows you can also run `py start.py`. On Linux or macOS use `python3 start.py` if needed.

1. The launcher creates a private `.env.sentrix` file, starts PostgreSQL 16 and builds the FastAPI service. The first launch downloads dependencies, generates the data, trains two model bundles and evaluates both. Wait for the ready message.
2. Open [127.0.0.1:8000](http://127.0.0.1:8000). In `.env.sentrix` copy only the value after `SENTRIX_PRESENTER_KEY=` into the sign-in form. Keep this file private and retain it with the installation.
3. Use **Set up screens → Create three links** to open customer, bank and CFIS views. Localhost links work on this computer. Use separate browser profiles to demonstrate independent sessions. Never give participants the presenter key.
4. Run `python start.py` again to restart. Named volumes retain the database and trained models. **Reset payment** starts a new run while keeping prior evidence and training data.

```sh
# Check status and training progress
docker compose --env-file .env.sentrix ps
docker compose --env-file .env.sentrix logs -f app

# Stop and retain data
docker compose --env-file .env.sentrix down
```

Use one installation per demo. The default port is bound to loopback. An invitation expires after 10 minutes and binds to its first browser session for up to two hours. The presenter session lasts 24 hours. Revoke individual screens from **Set up screens**. The database persists across sign-outs.

## Demonstrate the system

1. **Live simulation** — choose **On-time warning** and **Replay hidden fraud**. Seven payers fund X and Z. Both forward most receipts to Y. Open CFIS and inspect the posted transfers behind G-42.
2. **User UPI** — choose **Pay ₹5,000** and **Receive a refund**. On the default trained bundle, the graph match triggers a purpose check. The answer conflicts with the outgoing debit. Confirm the stop, ₹0 debit, ₹0 credit and nine existing graph edges. Use **Export trace** to save the decision.
3. **Bank dashboard** — inspect T, M and the Tree SHAP contributions. Open **Case queue** to review the attempted scam. A report alone cannot label a mule account. Use **Delayed warning** to inspect Bank B's separate account evidence and the proposed onward payment.
4. **Change inputs** — vary the amount, device, location, pending attempts or V0–V3 policy. Choose **Prepare payment** and pay again. Try a known merchant or run with CFIS off. **Explore payments** scores held-out requests for the selected bank, 20 at a time.
5. **Scorecard** — compare detection, false alerts and review capacity on the frozen test sets. **Model releases** lets the presenter train a candidate after a resolved review, switch eligible bundles with a recorded reason and roll back. A switch affects the next run. The scorecard stays tied to the original benchmark.

## Implementation

| Module | Responsibility |
| --- | --- |
| [data.py](sentrix/data.py) | Generates 90 days, 5,000 accounts and 100,000 attempts per seed. Simulates delayed labels, merchant activity, scams, takeover bursts and forwarding. |
| [learning.py](sentrix/learning.py) | Fits independent XGBoost classifiers for T and M at each bank. Adds an Isolation Forest anomaly feature, a logistic baseline, probability calibration and Tree SHAP explanations. |
| [risk.py](sentrix/risk.py) | Builds rolling local features. Detects two collectors at different banks forwarding over 90% of recent receipts from at least three distinct payers each to the same new destination. Checks scope, expiry and version. |
| [runtime.py](sentrix/runtime.py) | Applies V0 local checks, V1 reviewed indicators, V2 provisional graph matches and V3 purpose checks. Only a Medium V3 decision triggers a prompt. A High decision stops immediately. |
| [storage.py](sentrix/storage.py) | Stores balances in paise, applies idempotent postings and maintains participant ledgers, the event outbox and decision revisions. |
| [api.py](sentrix/api.py) and [views.py](sentrix/views.py) | Enforce session, role and revision checks. Project the assigned view for each browser. |
| [worker.py](sentrix/worker.py) | Delivers posted events, trains on resolved review snapshots and tracks releases. A changed label during training invalidates that candidate. |

Scores from 0 to 100 are policy indices. A score of 75 does not mean 75% fraud probability. The displayed feature contributions explain the raw model margin. The bank applies the shared evidence and purpose answer separately.

### Reproducible benchmark

Training uses mature labels available by day 40 (v1) or day 50 (v2). Days 51–60 calibrate probabilities. Days 61–75 select operating points, optional payee features and the bundle by mean validation average precision across six models. Days 76–90 are held out. Both versions use the same reference postings for all four policies. In the interactive simulator, only posted transfers enter the graph.

The [saved benchmark](docs/benchmark.json) selected **v2**. On seed 204 there were 1,013 synthetic fraud attempts among 16,667 test requests.

| Policy | Fraud flagged | All alerts | Precision | Recall | Fraud found in 450 review slots |
| --- | ---: | ---: | ---: | ---: | ---: |
| V0 · Local | 461 | 904 | 51.00% | 45.51% | 286 |
| V1 · Reviewed | 490 | 935 | 52.41% | 48.37% | 292 |
| V2 · Graph | 507 | 952 | 53.26% | 50.05% | 293 |
| V3 · Intent | 507 | 952 | 53.26% | 50.05% | 346 |

A flag includes verification or a stop. V3 escalates some already flagged payments, changing review priority. It prompted 731 customers, including 403 genuine ones. The budget takes ten requests per bank per day. With lower simulated prevalence (seed 205), V3 precision fell to 19.97% and it flagged 153 of 288 fraud attempts. The generator simulates answers and reviewed indicators. These results measure the simulation only. They cannot establish real fraud reduction, payment throughput or prevented losses.

### Deployment boundaries

One trusted FastAPI process coordinates one shared synthetic workspace and a background worker. A restricted PostgreSQL login switches to separate bank, CFIS and control roles within transactions. This separation still trusts the coordinator and the presenter. Indicator signatures use a simulation marker. Independent bank installations, real participant signing, production authentication, payment network adapters and validation on authorised bank data are outside this demo.

The original hosted JavaScript application and its setup are preserved in [the reference guide](docs/reference-v3.md). `npm run dev` runs that edition. The **Reference replay** and **Scale lab · Rules** views preserve their original illustrative scoring. Use `python start.py` for trained inference. No hosted AI API key is needed.

## Native development and tests

Use Python 3.12 in a virtual environment and PostgreSQL 16 on a fresh, dedicated local cluster. Create the empty `sentrix` database as its administrator. Set `SENTRIX_DB_PASSWORD` to a random URL-safe password before running the bootstrap once. The SQL creates cluster roles and restricts the public schema.

```sh
python -m pip install -r requirements.txt
psql -v ON_ERROR_STOP=1 -d sentrix -f sentrix/init.sql
export SENTRIX_DATABASE_URL="postgresql://sx_api:${SENTRIX_DB_PASSWORD}@127.0.0.1:5432/sentrix"
python -m sentrix
```

Native startup creates `.sentrix/presenter.key` if `SENTRIX_PRESENTER_KEY` is unset. Training runs automatically when artifacts are absent. For an offline training run with no database, use `python -m sentrix.learning` in a separate model directory selected with `SENTRIX_HOME`. Only load trusted, locally generated joblib artifacts. Keep the model volume and database together.

```sh
# Rule tests plus model checks when trained artifacts are present
python -m unittest discover -s tests -v

# Original reference simulator tests with Node.js 24
npm test
```

For all integration tests, use a separate bootstrapped PostgreSQL test installation and an isolated `SENTRIX_HOME` with trained artifacts. Set `SENTRIX_TEST_DB` to that test login URL, `SENTRIX_TEST_TRAIN=1` for candidate training and `SENTRIX_TEST_UI=1` for Node rendering, then rerun the unittest command. Tests write synthetic runs, reviews, invitations and release records.
