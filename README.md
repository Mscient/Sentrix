# UPI Guard • Combined simulation

This synthetic demo follows UPI Guard Design A, revision 2. It connects a customer, one bank analyst and a Central Fraud Intelligence Service (CFIS) reviewer to the same simulated payment. Use fictional details only.

## Two-minute demo for judges

1. Sign in with ChatGPT. The presenter sees all three panels. For separate screens, use **Set up screens → Create three links**. Open the customer, Bank A and CFIS links in different tabs or scan each code on its intended device. Anyone with a new invitation can claim that role after sign-in. Share them privately.
2. Select **On-time warning → Replay hidden fraud**. Seven payers send money to two collectors. X forwards ₹19,600 of ₹20,000 and Z forwards ₹11,400 of ₹12,000. Both paths reach Y. CFIS generates one provisional G-42 pattern. The replay clock pauses for the customer.
3. On **User UPI**, choose **Pay ₹5,000 → Receive a refund**. The bank’s local score is 32. A fresh X indicator raises the policy band to Medium. The answer conflicts with the debit and raises it to High. The bank stops it. Compare ₹0 debit, ₹0 credit and nine posted edges. Report the attempted scam.
4. Bank A opens **A-017**. Read the captured evidence and leave the case unresolved. Then demonstrate a reviewed outcome, or request a Bank B review. A reviewed payment report can appear in the CFIS registry. A free-text review, customer intent and private account score cannot. Ask Bank B to acknowledge the referral from its own dashboard. The presenter can use the bank selector or invite a distinct Bank B screen.
5. Run **Delayed warning** and pay the same ₹5,000. The warning arrives after posting. Open Bank B to investigate P-205 at 10:01:00. The evidence expired at 10:00:59. Bank B’s own M of 88 opens a review. T of 46 requires verification on the proposed ₹4,900 onward debit.
6. Compare **Busy canteen** and **CFIS off**. Try withdrawing G-42 on the CFIS screen before the payment or after the outcome. Check the version and preserved decision evidence. Export a JSON trace before resetting the run. Resetting clears run-specific payment cases. The presenter can inspect access and actions under **Controls & access**.
7. **Payment replay** is the original V0–V3 walkthrough. **Scale lab** runs independent generated traffic. A scale experiment cannot change the customer’s case. Scorecard targets require a measured study.

## Access and boundaries

The hosted sign-in gateway supplies a site-scoped identity. The worker validates the role and room on server-side reads and actions. Each account has a separate presenter workspace. A participant with a link has restricted access to the inviting session. The presenter is a simulation operator with all three views. A presenter is not a bank principal.

Unclaimed invitations last 10 minutes. First sign-in binds each invitation to one identity for up to two hours. The presenter can revoke access. A workspace lasts 24 hours. Expired data is inaccessible and cleaned up on new room creation. The access log lists recent snapshots and actions. A review keeps up to eight previous revisions per case. Only reviewed categories and scoped tokens enter the run-specific CFIS registry, with expiry bounded by the room. Earlier posting decisions stay fixed. A reset starts a new example.

The hosted worker uses D1 to hold simulation state, memberships and audit records. The frontend never receives raw bank records for another participant role. The domain simulator reconstructs scripted events from accepted actions and projects the permitted view. This prototype uses scripted scores, an illustrative signature marker and logical boundaries. It does not implement the proposed FastAPI, separate PostgreSQL roles, trained models, real service signatures or actual UPI payments. No PIN, OTP, real account details or personal evidence should be entered. A browser load test cannot establish production throughput.

## Development

Use Node 24, npm and Python 3. The source package includes the application, simulated engine, worker, migrations, fixtures, tests and local assets. It excludes hosted credentials, identity, database contents and dependencies.

Run the following commands from the project root in a trusted local development environment. Apply each migration once to an empty local database.

```sh
npm ci
npm test
npm run build
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0000_flippant_senator_kelly.sql
node --import ./scripts/sites-env.mjs ./node_modules/wrangler/bin/wrangler.js d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0001_third_the_hand.sql
npm run dev
```

Local preview supports a development-only simulation identity. Keep it on loopback. Real sign-in requires the hosted authentication gateway. Never trust arbitrary browser-supplied identity headers on a self-hosted server. Replace the gateway integration with trusted server-side identity verification before any independent deployment.

The combined workspace uses public/boot.js, public/panels.js and public/first/. The simulation rules are in core/ and the independent load demo uses the matching public/engine.js. Keep the engines identical. The scoped route is app/api/workspace/route.ts. Run npm run bundle to rebuild the source ZIP. Licences for the local fonts, Lucide and QR implementation are in public/assets/.
