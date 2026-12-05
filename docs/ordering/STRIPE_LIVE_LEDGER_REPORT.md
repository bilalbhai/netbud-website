# NetBud LIVE payment implementation — 1 December 2026

## Production activation — 5 December 2026

- Enabled the production payment policy on `qaydlwohoeumjxbsihcf` at 15:15 Sydney time after checking intake, recovery, business, email and bot readiness. The database audit records `stripe_live_policy_enabled`. Stripe confirmed that the pinned account can accept card charges and has no outstanding verification requirements.
- Created one A$50 LIVE operator verification Checkout Session in Stripe for synthetic order `620221401`. Confirmed AUD, the order and payment-attempt association, the exact Stripe-hosted destination, and the NetBud cancel and return URLs. Expired it unpaid. The signed expiry webhook linked the session to the correct attempt, and the production Worker fetched Stripe's canonical record. After the replay, Stripe reported zero pending webhook deliveries and Supabase held one event and zero payments or receipts. The synthetic order was cancelled, with its history retained and both unattempted notifications expired.
- Live estimates passed for Google Review Card shipping, Business Card pickup, mixed-cart free shipping and a quote-only service. An authenticated customer checkout and the guest preview's browser-to-Stripe step could not be independently confirmed. Turnstile rejected the automated browser before it submitted checkout. The operator verification used Stripe CLI for creation and the production Worker for reconciliation, so it verifies the deployed key's read path. No real charge or paid live event was attempted.
- Added the customer quote deposit button and separate idempotency scope in `31d2731`, Cloudflare deployment `3a016b58`. The production customer RPC continues to require the existing authenticated server path. Tests verified the A$50 preview credit, eligible deposit, remaining balance, and rejection after refund. Mocked browser checkout and deposits passed at 375, 430, 768, 1024 and 1440 px. The live script fingerprints matched the reviewed release. The homepage and admin script matched the preceding deployment.
- If the deposit interface regresses, restore Cloudflare deployment `240880df`. The additional private customer projection can stay installed. If new payment creation itself needs to be suspended, set the production payment policy to false and record the reason in the audit. Keep the live webhook available for outstanding sessions and history.

## Original implementation record

This extends the earlier production-preview checkpoint. **Ordering and real payments remain disabled. No live Session/charge, financial record or public ordering activation has been performed.**

## Implemented and locally tested

- Separate production LIVE adapter and native customer-cookie orchestration, server-authoritative AUD order/deposit/balance calculations, stable Stripe idempotency and locked uncertain outcomes. Customers do not need staff MFA.
- Separate LIVE financial schema: policy, attempts, signed events, receipts, refunds, disputes and dispute-update history. It never relabels TEST receipts. Confirmed canonical receipts insert immutable real-ledger records exactly once; refunds have unique immutable negative records. Customer/order isolation is checked again inside the service-only RPC.
- Independently fetched Session/PaymentIntent/refund data must match LIVE mode, the pinned NetBud account, order/attempt metadata, amount and currency. Redirects and browser totals cannot mark an order paid. A signed event arriving before binding can be reconciled without creating another Session.
- A read-only provider type reconciles payments while new charges are paused. It cannot POST. Signed duplicate events can be acknowledged without another provider lookup.
- Current documented dispute states, including appeals, are handled using canonical Stripe reads. Unknown states create a review hold. Disputes never masquerade as refunds or new revenue. Their recorded withdrawals/statuses remain separate from historic receipts. Dispatch/completion/new payment attempts remain held until the owner reviews a recently recorded resolved/zero-withdrawal event through the existing fresh-AAL2 action policy. Late/new dispute events restore the hold conservatively.
- Protected owner order details show LIVE receipts and dispute history. Staff cannot read this owner-only history or release its holds. No owner assurance requirement was relaxed; MFA enrolment remains paused.
- Production customer payment/return pages use native customer sessions, explicit payment clicks, read-only status checks and exact LIVE Checkout URL validation. A return URL cannot confirm payment. Buttons stay hidden when configuration is unapproved; closed checkout links are hidden from the account page. Uncertain/creating/pending states stop another Checkout creation.
- Production checkout copy no longer asks for fictional emails, JSON imports or local server commands. The existing catalogue/prices, form styling and public marketing files are preserved.
- Outbox events for owner new-order alerts, verified payment acknowledgements, verified refunds, dispute alerts and completion. Financial templates require immutable recorded facts and never claim to issue a tax invoice. Real sending remains disabled; provider acceptance is still distinct from delivery.

## Reviewed database change

`backend/review/023_stripe_live.sql`

SHA-256: **`83b2a93705706cc8130c7ddfd53b0bbdadb192e99cefd213428fe80280c860e6`**

Dependencies: original migrations 001–014, production boundary 021 and customer identities 022. The existing staging-only 015–020 are **not** dependencies and must not be copied into production. Migration 023 is one transaction. It creates seven private RLS tables, service-only functions and financial/notification guards; wraps the existing payment-summary/outbox-context helpers without altering old records. The LIVE policy defaults **disabled**. Browser roles and direct service-role table reads remain denied.

The exact production project was freshly rechecked as **netbud-production / qaydlwohoeumjxbsihcf**, active/healthy in the NetBud organisation. Preflight confirmed production runtime policy, zero orders/payments, the unchanged active owner, absence of the 023 tables/RPC and absence of the helper alias that this migration creates. No reset, truncation or migration replay is part of this work. Actual application/security verification is recorded below after execution; local tests alone are not hosted evidence.

## Test evidence

- Complete backend suite: **333/333 passed** with synthetic fixtures/mocked providers.
- Website: **68 form + 18 hero + 15 motion checks passed**; growth: **428 passed**. No customer enquiries were sent.
- New local production-build browser flow passed at **375, 430, 768, 1024 and 1440 px**: native-session checkout, one synthetic order, one intercepted/mock Stripe Session, no redirect-based success, recorded-state-only confirmation and no horizontal overflow. All external provider requests were intercepted; no actual order, email or charge was created by these tests.
- The first browser run found an encoding error in the mock Stripe HTML fixture; correcting its content type/ASCII heading resolved it. This was not a production payment failure.

## Configuration and remaining acceptance

New flags default false: `PRODUCTION_CUSTOMER_AUTH_VERIFIED`, `STRIPE_LIVE_SCHEMA_VERIFIED`. The customer assurance flag is separate from the unchanged `PRODUCTION_AUTH_VERIFIED` staff assurance gate. New LIVE credentials must be server-only and for the pinned LIVE account; existing Sandbox credentials are not copied.

Still required before payment activation: review non-registered/registered tax treatment and catalogue classifications, securely configure LIVE key/webhook delivery, verify genuine signed callbacks and ledger reconciliation, complete production recovery and private artwork handling, and establish an operating owner workflow satisfying existing policy. A fresh 2 December account read confirms `company.structure=sole_proprietorship`; the earlier seller-type discrepancy inferred from `business_type=company` alone is withdrawn. Charges and payouts are enabled with no currently-due requirements. Native Supabase login SMTP already works; transactional outbox delivery/scheduling is a separate acceptance item.

No real-money verification charge or refund is authorised by these tests. Existing staging payment receipts and historical Revolut records/subscriptions remain unchanged.

## Rollback

### Actual hosted checkpoint — 2 December

- Migration 023 was applied successfully once to **netbud-production / qaydlwohoeumjxbsihcf**, using the exact checksum above and existing transaction. Do not apply it again or edit the applied SQL.
- All seven new private tables have RLS and deny direct SELECT to anon, authenticated and service_role. The reviewed public RPCs require service_role execution, SECURITY DEFINER and an empty search path; the pre-LIVE alias is not callable by service_role. All 50 private tables have RLS.
- Security advisors: 50 informational RLS-with-no-policy findings are deliberate private deny-all tables; the existing leaked-password-protection warning remains. No permissive public policy was added.
- LIVE policy is disabled. Fresh hosted counts: **0 orders, 0 payments, 0 LIVE attempts, 0 LIVE receipts**. The existing owner account/role is unchanged.
- Source `4731066` is hosted as Pages deployment **8f60d747-c5f3-415a-9e56-a90c78c8d7fe**. Artifact SHA-256: `038289a1dbbfec877f5f1d5397609202e8adbd7e5497add17d4fe0f96e9ae28c` (198 allowlisted files). Previous deployment `5b2a429a-e0c1-4d14-b7be-4368db7d830a` is the application rollback target, without reversing database history.
- Fifteen actual hosted checks passed again: source checksums, authenticated order boundary, foreign-origin denial, closed checkout/admin/payment gates and excluded private files. This is not a LIVE payment or signed LIVE webhook test.
- No production Stripe secret or signing-secret binding exists yet. No charge, Session, refund or fulfilment was created. Production ordering/payments remain disabled; staging history and Revolut subscriptions are preserved.

Keep production public-payment and ordering flags off until acceptance. An application rollback uses the prior Cloudflare artifact; it must not delete payment/audit history. Do not drop or reverse this ledger once it contains records. Fix future schema issues with a separate reviewed additive migration rather than editing applied SQL or resetting the database.

## Official references

- [Stripe dispute retrieval](https://docs.stripe.com/api/disputes/retrieve)
- [Current dispute statuses and balance transactions](https://docs.stripe.com/api/disputes/object)

These inform conservative dispute recording/holds; they do not establish any genuine NetBud dispute, charge or financial loss.
