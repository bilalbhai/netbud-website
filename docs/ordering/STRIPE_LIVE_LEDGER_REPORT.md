# NetBud LIVE payment implementation — 1 December 2026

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

Still required before payment activation: confirm the seller-type discrepancy with Stripe, review non-registered/registered tax treatment and catalogue classifications, securely configure LIVE key/webhook delivery, verify genuine signed callbacks and ledger reconciliation, complete production recovery and private artwork handling, and establish an operating owner workflow satisfying existing policy. Native Supabase login SMTP already works; transactional outbox delivery/scheduling is a separate acceptance item.

No real-money verification charge or refund is authorised by these tests. Existing staging payment receipts and historical Revolut records/subscriptions remain unchanged.

## Rollback

Keep production public-payment and ordering flags off until acceptance. An application rollback uses the prior Cloudflare artifact; it must not delete payment/audit history. Do not drop or reverse this ledger once it contains records. Fix future schema issues with a separate reviewed additive migration rather than editing applied SQL or resetting the database.

## Official references

- [Stripe dispute retrieval](https://docs.stripe.com/api/disputes/retrieve)
- [Current dispute statuses and balance transactions](https://docs.stripe.com/api/disputes/object)

These inform conservative dispute recording/holds; they do not establish any genuine NetBud dispute, charge or financial loss.
