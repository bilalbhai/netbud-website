# NetBud Merchant Sandbox integration

## 404 root-cause investigation

The owner has already saved variables and uploaded the reviewed ZIP; repeating setup is not a diagnosis. New live prefix/response probes point to the Revolut disabled-gate branch. The exact ZIP Worker was executed locally and returned expected 405/401 statuses with synthetic enabled runtime bindings; root Worker hash, layout and `/api/*` routing were verified. No source/packaging defect was reproduced and no security gate was changed. GET 404 is not explained by the webhook-only approval flag, because method checking precedes that flag.

The exact deployed Worker hash and deployment-specific bindings remain unavailable without Cloudflare account read access. [Detailed evidence and precise requested screenshots/metadata](REVOLUT_404_DIAGNOSIS.md) distinguish confirmed results from the remaining binding/deployment inference. No new order or payment was created.

## Hosted verification and approved test order — 29 November 2026

The hosted payment HTML/JS now return 200 and match the reviewed artifact. Authentication denies anonymous and fabricated tokens; guests=false. However, both owner payment APIs and the callback still return 404, so an active 26-event Worker, Merchant connectivity and real signature verification are not yet confirmed. The owner needs help locating primary-deployment Cloudflare variable settings; precise steps are in [the hosted test report](REVOLUT_HOSTED_TEST_REPORT.md). Saving flags in a dashboard is not proof that the active deployment uses them.

After explicit owner approval and a fresh target check, the exact locally tested data proposal created one accepted, unpaid **A$39 pickup** fixture, UUID **a40d46d7-c5a1-4db9-8289-2756f9dbaddb**. Two notifications are deliberately expired and unsent; zero products remain active. Real revenue/payments, Sandbox intents/events/transactions remain zero. No checkout or real callback has occurred. The report contains the exact SQL checksum, created records and owner checkout instructions. Prior zero-order and not-hosted statements below are historical and superseded by this current evidence.

## All 26 webhook subscriptions preserved

The owner confirms the active Sandbox webhook **NetBud Sandbox Payments**, URL `https://netbud-staging.pages.dev/api/revolut/events`, with all 26 available events selected. This is an owner-confirmed account action, not an independently inspected registration. No subscription changes or registration API calls were performed by this implementation.

The exact allowlist routes 12 order/payment events (including incremental authorisation) and four dispute events into canonical provider reconciliation. Refund-child completion callbacks continue to reconcile their original payment. No event name or claimed event state directly marks an order paid. Amount, AUD currency, intent mapping, provider state, duplicate fingerprints and stale-state protections remain enforced. Incremental authorisation notifications cannot override the fixed server amount or capture funds.

The other ten subscription, payout, disbursement and disbursement-refund events receive HTTP 200 with `{received:true,ignored:true}` only after raw-body signature/timestamp verification. Well-formed unknown event names receive the same no-op acknowledgement. They do not fetch provider records, invoke financial RPCs, retain arbitrary payloads or alter orders/revenue/fulfilment. Only the existing bounded rate-limit operation runs for ignored events. Exact matching prevents names such as ORDER_UNKNOWN_COMPLETED from entering payment handling. Malformed payloads and invalid/expired signatures remain rejected; known relevant events must have valid identifiers.

The reference JSON now records all 26 events without changing the actual webhook. Existing production, guest-order, email and upload activation gates are unchanged. This updated build is not deployed; genuine provider callbacks remain unverified. Earlier statements below about registration pending or a 13-event selection are historical and superseded here.

Validation for this change: **154/154 full local backend tests passed**, including 20 targeted Sandbox tests. New tests deliver every one of the 26 selected event types twice, verify canonical pending state cannot become paid from completion-shaped payloads, ensure unrelated/unknown events make no provider or financial RPC calls, reject bad signatures for ignored categories and reject malformed signed payloads. Existing stale/out-of-order, duplicate, refund/dispute and Sandbox financial-isolation tests passed. **101 website checks and 428 growth/SEO checks passed.** All provider responses were mocked; no genuine callback or card test is claimed. No browser UI files changed.

The updated inert staging package contains 190 allowlisted files; every ZIP entry hash was checked. Exact artifact path/checksum is in the setup guide. No database changes, credential access, remote subscription changes, staging deployment or production activation was performed for this change. Modified files: backend/src/revolut.mjs, backend/config/revolut-webhook.sandbox.json, backend/test/revolut.test.mjs, this report, REVOLUT_SANDBOX_SETUP.md and NETBUD_FULL_LAUNCH_REPORT.md.

## Resume verification — current outcome

Migration 016 was already applied as hosted version **20261128125215**. It was not reapplied. Read-only management access reconfirmed healthy **netbud-staging / pzorzppbxgqespexuers**, migration history, the strict Sandbox URL constraint, the matching RPC predicate, SECURITY DEFINER with empty search_path, denied anon/authenticated execution, service_role execution and RLS on all three private tables. The reviewed 016 checksum remains **dce5bd0050d6f1de728ea3f96a11b2335d91bed02fc330847421def92ff7af54**.

**REAL HOSTED TEST PASSED:** the existing 015 rollback fixture passed again after 016. New `backend/review/016-hosted-verification.sql` passed against the same project: binding null, production, suffix-spoof, userinfo, HTTP and query-redirect URLs was rejected; an approved Sandbox URL bound successfully. All synthetic changes rolled back. No migrations or permissions were changed. Advisor findings remain 43 private-table RLS/no-policy INFO entries and one leaked-password-protection WARN; no security setting or subscription was changed.

The official Merchant OpenAPI schema revealed an implementation defect: dispute notifications carry dispute_id, not order_id. The handler now retrieves the canonical dispute's payment order before reconciling it. Refund-child order callbacks retrieve the canonical original payment. Both paths retain amount/currency/metadata checks and cannot write real received revenue or release fulfilment. Registration events are recorded in `backend/config/revolut-webhook.sandbox.json`. Sources: [Merchant OpenAPI](https://developer.revolut.com/docs/api/merchant.yaml), [signature verification](https://developer.revolut.com/docs/guides/merchant/monitor-and-observe/webhooks/verify-the-payload-signature).

**DEPLOYMENT BLOCKED:** no authorised Cloudflare connector, CLI session or local provider credential is available. The owner confirms the encrypted Merchant Sandbox key and base URL exist in Cloudflare; their presence/type/value has not been independently inspected in this resume. The browser safety stop was respected, with no account-browser retry. Cloudflare's encrypted secret cannot be used from local tests without a separate authorised execution channel.

Actual HTTPS read-only checks still show `/admin/` 200, `/admin/payments/` 404, `/api/revolut/events` 404 and staging configuration guests=false. These are the existing deployment, not the new payment code. No genuine Revolut API call, returned checkout URL, Sandbox card payment or signed provider callback has been verified. The webhook is **not registered**. Manual upload/configuration instructions and the verified ZIP are in [Sandbox setup](REVOLUT_SANDBOX_SETUP.md). Earlier dated entries below are historical; this section supersedes their pending-016 and missing-owner-credential statements.

### Resume test evidence

- **LOCAL/MOCKED PASSED:** full backend suite 151/151, including dispute/refund callbacks, signatures, replay, authorisation, financial isolation, checkout, tracking and packaging.
- **LOCAL/MOCKED PASSED:** headless payment owner/guest UI checks at 375, 430, 768, 1024 and 1440px; external requests blocked. This used a fresh isolated localhost browser, not the stopped signed-in account browser. The initial runner lacked a Playwright module path; the existing bundled runtime resolved it.
- **LOCAL PASSED:** 68 form + 18 hero + 15 motion checks (101 total), and 428 growth/SEO checks. npm was unavailable on PATH, so the unchanged package-script commands ran directly with Node.
- **ARTIFACT VERIFIED:** all 190 ZIP entries and hashes match the allowlist. ZIP checksum and exact upload path are in Sandbox setup.
- **REAL HOSTED PASSED:** final database counts after rollback are zero orders, real payments, Sandbox intents/events/transactions and active products.
- **NOT TESTED / BLOCKED:** real Merchant connectivity, actual returned checkout URL, Sandbox card outcomes, provider-signed hosted callbacks, dashboard payment operations and deployment of this build. No secure authorised provider/deployment channel is available.

Changed files in this resume: backend/src/revolut.mjs, backend/test/revolut.test.mjs, backend/config/revolut-webhook.sandbox.json, backend/review/016-hosted-verification.sql, docs/ordering/supabase-staging-migrations.json, docs/ordering/REVOLUT_SANDBOX_SETUP.md, this report and docs/NETBUD_FULL_LAUNCH_REPORT.md. No marketing files, applied migration SQL, prices or PACES content changed.

## Historical execution evidence

28 November 2026. Development branch codex/netbud-full-launch, PR #8.

## Approved migration 015 applied and verified

Applied once to healthy netbud-staging / pzorzppbxgqespexuers after a fresh management-identity check, empty-object check and independent checksum comparison with approved commit 13f6c88. Hosted migration version is **20261128124029**, name netbud_015_revolut_sandbox. Original SQL SHA-256 remains **6a0bde5394722070beb3092afc9e84cc1c4a9301e7da05300e8d3c9610357d32**. The existing BEGIN/COMMIT transaction was preserved.

All three private tables exist with RLS enabled. Anonymous and authenticated roles have no table privileges and cannot execute the RPC. Actual SQL requests under each browser role were denied. The function uses SECURITY DEFINER with an empty search_path, zero PUBLIC execute grants and service_role execution enabled. A real hosted service_role transaction successfully reserved a server-priced synthetic order.

Controlled hosted tests in backend/review/015-hosted-verification.sql passed for A$39 pickup, A$53.95 with shipping, accepted-quote A$25 deposit, duplicate reservation/event handling, amount mismatch rejection, immutable evidence, refund snapshots, designer denial and verified-customer isolation. Sandbox completion left real received revenue at zero and real item payment status unpaid. Production transition was refused. Test transactions rolled back. Final counts were zero orders, receipts, provider transactions, real payments and outbox entries, with one existing owner and no active products.

Security advisor findings comprise 43 INFO entries for RLS with no client policies, matching this private server-only architecture, plus one WARN for disabled leaked-password protection. Supabase currently lists leaked-password screening as a Pro feature. The existing Free plan, owner-controlled password and TOTP setup were preserved. [RLS advisor explanation](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy), [password protection availability](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

## Checkout URL finding and separate correction

Migration 015 accepts both checkout.revolut.com and sandbox-checkout.revolut.com. Revolut's environment guide confirms separate Sandbox API credentials and host; the Hosted Checkout guide uses generic checkout.revolut.com examples. These documents do not conclusively prove the actual Sandbox response hostname for this account. No genuine API response is available until the owner supplies Sandbox credentials.

Application checks now accept only HTTPS sandbox-checkout.revolut.com/payment-link/ with a UUID-shaped token. Production hostnames, userinfo, explicit nondefault ports, queries, fragments and other paths are refused by the server and both frontends. Replayed links are checked again before returning them. If the real Sandbox API returns another host, the integration fails closed for review.

**Separate database approval required** for backend/review/016_revolut_sandbox_url.sql. LF-normalised SHA-256 is **dce5bd0050d6f1de728ea3f96a11b2335d91bed02fc330847421def92ff7af54**. This proposal adds a strict Sandbox URL constraint and tightens only the RPC binding predicate, including null rejection. It passed local PostgreSQL tests and remains unapplied to hosted Supabase. The approved 015 file remains unchanged.

Current verification passed **150 backend tests** and both mocked payment browser flows at 375, 430, 768, 1024 and 1440px, including deliberate production URL rejection. A fresh allowlisted build verified 190 files with activation disabled. Application changes remain on the development branch. Actual Sandbox checkout URL behaviour, provider payment/card tests and signed hosted callbacks remain blocked on credentials and the separate URL correction approval.

Earlier implementation details follow. The approval request for 015 below is satisfied by the recorded execution above.

## Actual hosted admin results

Read-only Supabase inspection confirmed the existing active owner UUID bf9b95f7-54f8-4d1a-9101-0188702a601e, one verified TOTP factor and one recent Auth session. The session-live database function returned true. In the owner's actual HTTPS browser session, the dashboard opened as Staff owner. Reports and Staff views loaded, including the correct owner UUID and active state. The existing overview showed zero orders and received revenue of A$0.

The agent clicked End session as part of the authorised logout test. The browser returned to Staff sign in, and a subsequent hosted Auth query counted zero remaining sessions for the owner. Backend authorisation checks require that live session record. Direct replay of a saved pre-logout bearer token was not performed, and no token was extracted. Natural 30-minute expiration and owner MFA recovery remain untested on the real provider. Mocked JWT/session expiration and revocation tests remain separately recorded in the backend suite. Other staff role denial and payment/quote operations are tested with synthetic local database identities; no additional real staff identities were provisioned.

To continue owner testing, sign in again with the existing password and authenticator. Keep setup keys, passwords and codes private. For recovery, retain owner-controlled access to the Supabase organisation and authenticator backup. A lost-factor recovery rehearsal needs verified owner identity and an approved recovery procedure. Do not disable MFA or grant privileges from an email match.

## Implemented development flow

- Merchant Sandbox API and Hosted Checkout Page. Server uses the documented API version 2026-10-06 and the fixed Sandbox API host. Production API origins are rejected.
- Owner demo at /admin/payments/ uses the existing password/TOTP frontend. Server checks active owner role, live Auth session and fresh MFA. Customer endpoints additionally require the existing verified guest session, CSRF token and guest staging gate.
- The private reservation RPC locks the NetBud order, checks ownership, acceptance and synthetic-only status, derives balance including shipping or an accepted quote deposit, and reserves exactly one unresolved provider attempt. Browsers cannot supply prices. Mixed baskets with unresolved quotes are refused until acceptance.
- Provider-created checkout_url is validated and returned for browser navigation. The redirect to /payment/ contains no order ID, bearer token or proof of payment. Customers verify their email and match their recorded order reference before reading or initiating payment.
- Create-order POST is issued once per reservation. The current create-order reference does not document an idempotency header. Network timeouts, invalid success responses and 5xx results leave an uncertain reservation that blocks another creation. A verified signed webhook can recover the mapping using server-generated intent metadata. Missing response plus missing webhook needs provider reconciliation before retrying. A definitive provider rejection permits a new attempt with a new key.
- Webhooks verify HMAC-SHA256 over the timestamp prefix and exact received bytes, with a five-minute tolerance, bounded body and rate limit. Current and time-limited previous signing secrets are supported. The event requests a canonical provider GET; its claimed payment state never directly records success.
- Canonical amount, AUD currency, metadata mapping, order ID and completed transaction amounts must match. References are unique, duplicate events are safe, stale provider snapshots are ignored, and completed/refunded results cannot regress to pending states. Authorised or failed attempts create no received-funds record. Refund amounts and dispute review flags are retained.

Sandbox receipts and transactions have separate private tables. They never add real business revenue, alter manual payments, issue refunds/captures or release fulfilment. Sandbox outstanding balances are derived separately. A future production payment ledger adapter requires explicit review and approval.

## Applied migration 015 scope

SQL is backend/review/015_revolut_sandbox.sql. It remains outside the automatic migration directory for explicit hosted execution. Its approved staging execution is recorded above.

LF-normalised SHA-256 is 6a0bde5394722070beb3092afc9e84cc1c4a9301e7da05300e8d3c9610357d32.

The transaction creates only three private tables (revolut_intents, revolut_events, revolut_transactions), their constraints/indexes, immutable evidence triggers, and one server-only public.netbud_revolut RPC. All three tables have RLS and denied client access. The RPC denies public/anon/authenticated execution and grants execution to service_role. Existing migrations, financial rows, Auth settings, staff roles and production records are unchanged.

The owner approved this exact additive transaction once on netbud-staging / pzorzppbxgqespexuers. Hosted ACL, integrity and synthetic transaction results are recorded above. Any follow-up SQL change requires a separate checksum and review.

## Cloudflare configuration

No Revolut bindings were present in the inspected staging settings. Enter secrets directly in Cloudflare Variables and secrets, never in chat or source control.

| Name | Type | Staging value or source |
| --- | --- | --- |
| REVOLUT_MERCHANT_API_BASE_URL | Text | https://sandbox-merchant.revolut.com/ |
| REVOLUT_MERCHANT_API_KEY | Secret | Authorised Merchant Sandbox key with Orders read/write |
| REVOLUT_WEBHOOK_SECRET | Secret | Signing secret from the Sandbox webhook registration |
| REVOLUT_WEBHOOK_PREVIOUS_SECRET | Secret | Optional old signing secret during provider rotation only |
| REVOLUT_WEBHOOK_PREVIOUS_UNTIL | Text | Optional ISO expiry matching the provider rotation window |
| REVOLUT_SANDBOX_APPROVED | Text | false until migration/configuration approval and provider eligibility checks |
| REVOLUT_WEBHOOK_APPROVED | Text | false until signed callback testing is approved |
| PAYMENTS_MODE | Text | disabled |

The future Sandbox callback URL is https://netbud-staging.pages.dev/api/revolut/events. Register it only after the approved migration and verified allowlisted build are deployed. Do not alter the existing email webhook setting. Guest ordering, emails, uploads and the scheduler remain disabled. Owner demonstrations can use the owner-only payment page while guest ordering remains closed.

The inspected browser had a Revolut sign-in page, not verified Merchant Sandbox API access. Approved Business status alone establishes neither Merchant eligibility nor order-create permissions. Owner must confirm Merchant/API access in the API Console and select Sandbox. Current official documentation makes request signing optional in Sandbox, while Production requirements depend on the API key's signing setup. This implementation supports Sandbox only.

## Tests executed

- Full backend suite passed 147 tests, including existing financial, checkout, tracking, auth and packaging regression checks.
- Final targeted rerun passed all 13 Revolut tests after fixes. Tests exercise quote deposits, server shipping totals, shared reservations/concurrent requests, declined attempts, authorisation, abandonment, uncertain timeouts, HMAC tampering/expiry/rotation, duplicates, delayed snapshots, unknown metadata, amount/currency mismatch, refunds, disputes and preservation of real revenue/fulfilment.
- Forms 68, hero 18, motion 15 and growth/SEO 428 checks passed.
- New mocked payment browser flow passed at 375, 430, 768, 1024 and 1440px. Existing HTTPS integration browser flow also passed at those widths with mocked Auth, mail and Turnstile.
- New allowlisted build verified 190 files. SQL, reviews, probe, fixtures, secrets and internal documents are excluded.
- Real Revolut Sandbox API calls, card tests and signed hosted callbacks performed: zero. Blocked on Sandbox credentials and migration approval. New Sandbox application code is not deployed.
- No migrations 001–014 were rerun. No live site, DNS, email routing or PACES changes were made.

Initial local failures exposed an ambiguous SQL column and two incorrect test expectations. They were corrected and the affected tests rerun. Mocked provider results do not establish real Merchant eligibility or actual Sandbox payment completion.

## Remaining launch gates and owner actions

1. Approve the separate strict URL correction 016 proposed above.
2. Privately provide Merchant Sandbox credentials through Cloudflare, confirm Merchant/API eligibility, and authorise the Sandbox webhook registration. Then run the official test-card scenarios and canonical API reconciliation using synthetic orders.
3. Complete natural hosted session-expiration and owner recovery checks. Actual owner MFA, reports, staff view and logout were observed.
4. Verify real guest OTP delivery, customer checkout, backups/restore, refund operations, seller identity, terms and tax treatment before any public payment release.

Do not merge or enable real-money payments. On a failed staging rollout, disable Revolut gates and restore the previous verified artifact. Preserve reservations and immutable evidence, especially uncertain provider outcomes. Use a reviewed forward database correction instead of dropping the new tables or replaying schema migrations.

## Official references

- [Merchant get started](https://developer.revolut.com/docs/guides/merchant/get-started)
- [Hosted Checkout Page API](https://developer.revolut.com/docs/guides/merchant/accept-payments/online-payments/hosted-checkout-page/api)
- [Merchant API version and order reference](https://developer.revolut.com/docs/api/merchant)
- [Webhook verification](https://developer.revolut.com/docs/guides/merchant/monitor-and-observe/webhooks/verify-the-payload-signature)
- [Environments](https://developer.revolut.com/docs/guides/merchant/test-and-go-live/environments)
- [Signing requirements](https://developer.revolut.com/docs/guides/api-console/signing-requirements)
