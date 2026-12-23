# UPI Guard · Version 3 reference

**Run [Sentrix from the repository root](../README.md)** with `node start.mjs`. All local workspace launch commands share the same Node, PostgreSQL, Redis and FastAPI services on port 8000. The local sign-in uses the presenter key or a one-use invitation. To see the exact scripted examples below, select **Presenter → Use original replay**.

This directory preserves the upstream renderer, worker, fixtures and tests for comparison. The notes below describe the original hosted reference. The [active application](../web/guided/boot.js) and [workspace API](../api/guided.ts) implement the combined experience. [View the original standalone snapshot](https://github.com/Mscient/Sentrix/tree/aa40ac470cedd7c7b2d8b531fa5d71a3a3a186c8/published-platform).

## Reference files

The npm manifest, lockfile and Next.js and Vite configuration files have a `.reference` suffix so repository scanners skip the old app. The contents are preserved. For standalone comparison, copy this directory outside the deployment checkout and remove the suffix from those four files in that copy. Run the active application with `node start.mjs` from the repository root.

## Original hosted version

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
