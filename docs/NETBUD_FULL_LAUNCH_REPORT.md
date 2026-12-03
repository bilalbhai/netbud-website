# NetBud full launch execution report

## Custom-domain launch — 3 December 2026

NetBud is live at [https://www.netbud.com.au](https://www.netbud.com.au) on Cloudflare Pages deployment `61302e55-6251-47c7-8a02-007d8d4b63d8` (reviewed 198-file artifact, source `cdb5fbe`). GoDaddy DNS now points `www` to `netbud-production.pages.dev`; `https://netbud.com.au` permanently redirects to the canonical `www` hostname. The production Worker and Turnstile widget were updated to the exact canonical hostname without changing encrypted secrets or payment gates.

Hosted verification passed: homepage, checkout, customer account, `/api/config` and `/api/customer/config` return 200; customer ordering and LIVE Stripe flags are enabled; Stripe webhook GET returns 405 and a forged POST returns 401. Public DNS resolves the new CNAME. Both Forward Email MX records and the existing forwarding TXT record remain unchanged.

## Production activation — 3 December 2026

**Operational production preview:** [https://netbud-production.pages.dev](https://netbud-production.pages.dev), Cloudflare Pages deployment `1f76f6d4-a146-476f-b8fa-88eb0a62e48f`, source `cdb5fbe`. Passwordless customer access, the authoritative 18-product catalogue, guest order intake, quote/fixed/mixed baskets, shipping/pickup, Stripe-hosted LIVE Checkout, signed Stripe webhooks and the private five-minute notification worker are enabled. Hosted configuration reports `guests:true` and `paymentsEnabled:true`; checkout/account return 200, webhook GET returns 405, forged webhook POST returns 401, and the privileged admin route remains 404. No test or real charge was created during activation.

Production Supabase `qaydlwohoeumjxbsihcf` has all reviewed migrations plus migration 024. The catalogue now records `not_registered` instead of mislabelling supplies as GST-free, preserves all advertised prices and activates all 18 products. Intake is enabled only after the database confirmed email, bot, business and recovery readiness. NetBud's supplied ABN remains recorded as not currently GST-registered; the Stripe adapter is configured not to add GST.

The recovery gate is complete: official PostgreSQL 17.12 tools created an AES-256-GCM production backup, decryption integrity passed, and a full Auth/application restore into an isolated disposable Supabase project matched production row and catalogue fingerprints. The disposable target is paused and staging was restored to `ACTIVE_HEALTHY`. The encrypted backup remains local with a DPAPI-protected key; an independent off-device copy is still an operational improvement, not a launch gate.

The LIVE Stripe account `acct_1Uh6iOJKlTLBGseb` reports charges/payouts and card payments active with no current requirements. Webhook endpoint `we_1Ui5vbJKlTLBGseboLemD7yK` retains the reviewed 17 payment/refund/dispute events. A genuine existing LIVE non-financial Stripe event was resent through the official CLI; Stripe recorded `pending_webhooks=0`, proving signed LIVE transport without creating a charge, receipt or financial record. Ledger/idempotency/refund/dispute/fulfilment isolation tests passed. The first customer payment remains the first real-money financial reconciliation; monitor it in Stripe and NetBud before fulfilment.

The private `netbud-production-operations` Worker is deployed as version `7569c6b7-7e7f-4103-a11b-5c3200f8e92b`, has no public fetch route, and runs every five minutes. Its Resend and database credentials remain encrypted. Artwork uploads remain deliberately disabled; checkout directs customers to email high-quality artwork to `orders@netbud.com.au` with their order reference, full name, phone number and design/side labels.

Focused final suites passed **37/37** after the tax classification change, in addition to the previously recorded **262 backend, 101 website and 428 growth checks**. Current production remains empty of customer orders/payments at activation.

**Custom-domain cutover pending one owner-only login:** Cloudflare Pages now has `netbud.com.au` and `www.netbud.com.au` attached, pending DNS verification. Authoritative DNS is still GoDaddy (`ns41/ns42.domaincontrol.com`), with four GitHub Pages apex A records and `www -> bilalbhai.github.io`. MX `mx1/mx2.forwardemail.net` and TXT `forward-email=mdbilalzafar0@gmail.com` must remain unchanged. The GoDaddy sign-in page is open; after the owner signs in, replace only the website records with the exact Cloudflare Pages target and verify TLS. Until then, [netbud.com.au](https://netbud.com.au) continues serving the existing marketing site while the operational ordering system is available on the production Pages origin.

The owner dashboard is intentionally still closed because the owner paused AAL2 enrolment. No security control was weakened. This does not block customer ordering or Stripe Checkout; it blocks privileged financial/status actions until a supported AAL2 factor is enrolled.

## Current checkpoint — 2 December 2026

**Fast-launch verification:** the official ABN Lookup record for ABN `25 504 621 913` reports active Individual/Sole Trader `ZAFAR, MD BILAL` and **not currently registered for GST** (record extracted 2 December 2026). The production configuration template therefore uses the already-supported `not_registered` Stripe tax mode; advertised prices remain unchanged and customer communications remain non-tax-invoice records. The existing Turnstile widget is restricted to `netbud-production.pages.dev` and `netbud.com.au`; its server key was transferred directly into encrypted Pages configuration without entering source or chat. The reviewed 198-file production artifact `.cache/netbud-production-launch-20261202.zip` (SHA-256 `387cf4e4e3d6e96a63b91701e1f3c3597616084c3344ee729cbc32315ba110db`) was deployed successfully to `https://netbud-production.pages.dev` on 2 December 2026. Thirty-nine critical customer-auth, production-boundary and LIVE-payment tests passed. After deployment, the hosted verifier passed all 17 boundary/source checks, including readiness 200, webhook GET 405, invalid signature 401, private source 404, admin/checkout closed and customer ownership endpoints protected. No order or payment was created. Guest ordering and LIVE payment flags remain closed pending recovery and production-readiness verification.

**Latest production payment boundary:** a restricted LIVE Stripe key for account `acct_1Uh6iOJKlTLBGseb` and the signing secret for webhook destination `we_1Ui5vbJKlTLBGseboLemD7yK` are stored only as encrypted Cloudflare secrets. The destination points to `https://netbud-production.pages.dev/api/stripe/events`, uses Stripe API version `2026-11-18.endive`, and subscribes to the reviewed 17 checkout, payment, refund and dispute events. `STRIPE_WEBHOOK_APPROVED=true` and `STRIPE_LIVE_SCHEMA_VERIFIED=true` are deployed; payment creation remains closed because `STRIPE_LIVE_APPROVED`, `PRODUCTION_GUEST_APPROVED` and `PAYMENTS_MODE=live` were not enabled. Hosted checks return **405** for webhook GET, **401** for an invalid signature, **404** for public checkout, and **200** for production readiness. The production ledger remains empty: zero orders, payments, LIVE attempts, events, receipts, refunds and disputes. No charge or customer order was created. Supabase reports the project healthy and all checks complete, with no critical issues; leaked-password protection remains a warning and the private server-only tables intentionally expose no browser RLS policies. Genuine Stripe-signed LIVE delivery and server-side restricted-key connectivity are not yet claimed.

**Latest verified deployment:** source `95135a3`, production preview **f2bda0c2-902c-40f9-9f56-226a0104b544**. Fixed the real transport allowlist for LIVE ledger RPCs and deployed support for modern server keys. **338 backend tests** and **15 fresh hosted boundary/source checks passed**; real production database readiness is HTTP 200. The approved modern server credential is encrypted in Pages and the private worker; its five-minute schedule is configured with email sending disabled. Stripe requires an owner email verification link before issuing the exact approved restricted key. A legacy database credential appeared in tool output; after explicit owner approvals its API keys were disabled and its previously used HS256 signature key revoked. The current ECC key is unchanged; database readiness remains HTTP 200 and the existing customer session restored without a new OTP. No key value is included in source/reports. [Current connection, incident and deployment evidence](ordering/PRODUCTION_CREDENTIAL_CONNECTION_20261202.md) supersedes the earlier same-day connection status below.

**PARTIALLY LIVE.** Production preview deployment `8f60d747-c5f3-415a-9e56-a90c78c8d7fe` hosts reviewed commit `4731066` (198 allowlisted files). Native customer email login and its existing persistent session work. Migration 023 has been applied once to production: seven private LIVE-ledger tables, RLS and restricted RPCs verified; all 50 private tables have RLS. LIVE policy remains disabled; fresh counts are zero orders, payments, LIVE attempts and receipts. Fifteen hosted source/boundary checks passed again on 2 December, including explicitly closed ordering/payment configuration. The live custom domain remains the existing marketing/enquiry release.

The fresh LIVE Stripe read confirms `charges_enabled=true`, `payouts_enabled=true`, no currently-due requirements, and `company.structure=sole_proprietorship`. The earlier apparent seller-type discrepancy was caused by inspecting `business_type=company` without its structure; **it is not a confirmed identity mismatch and no account change is requested**. Tax/catalogue configuration still needs accurate treatment of the verified seller's registration status.

The approved sending-only Resend key restricted to netbud.com.au was created once and saved encrypted in Pages `netbud-production` and the private `netbud-production-operations` Worker. The cron-only Worker code is deployed, with workers.dev/preview URLs disabled and no public HTTP handler. It has no cron schedule or production database binding yet; transactional sending remains disabled. Pages needs a later deployment to receive its new secret. No real notification delivery is claimed. Additional database access for this private scheduler and restricted LIVE Stripe access were presented for action-time security confirmation; no Stripe key was created.

See [LIVE ledger evidence](ordering/STRIPE_LIVE_LEDGER_REPORT.md), [private operations checkpoint](ordering/PRODUCTION_OPERATIONS_20261202.md), and [owner handover](NETBUD_OWNER_GUIDE.md). Earlier dated checkpoints below are historical and do not override this status.

## Previous checkpoint — 1 December 2026

**Fresh final-master checkpoint:** real production-preview customer login and persistent session have now been verified, and LIVE Stripe reports both charges and payouts enabled with no currently-due/past-due requirements. Earlier identity/payout-blocker statements below are historical. Official ABN Lookup identifies the supplied seller ABN as a sole trader while Stripe records a company; seller confirmation is required before tax/catalogue activation. Customer/admin activation has been separated locally without opening staff routes; a gated LIVE provider adapter and LIVE signature verifier are tested but not yet connected to a production financial ledger. Commercial checkout, live payments and protected owner operations remain disabled. See [fresh evidence and exact remaining implementation](ordering/PRODUCTION_ACCEPTANCE_20261201.md) and [owner handover](NETBUD_OWNER_GUIDE.md).

**Checkpoint deployed:** commit `09a2d96`, reviewed 198-file artifact, Cloudflare production-preview deployment **`5b2a429a-e0c1-4d14-b7be-4368db7d830a`**. All **311 backend**, **101 website**, **428 growth** and five-width mocked customer browser checks passed; **15 actual hosted boundary/source checks** passed after deployment. The genuine existing customer session survived deployment. No ordering, payment or privileged-admin feature was activated, no financial record was created, and the live custom domain/DNS/email routing remained unchanged.

Production preview now hosts native six-digit, passwordless **customer** email login, separate customer sessions/order-ownership checks, and verified Supabase SMTP with approved invisible bot protection. Reviewed customer migration 022 applied; owner/admin AAL2 restrictions remain unchanged and MFA setup is paused. Earlier 300 backend / 101 website / 428 growth checks passed, plus five-width mocked customer browser checks and actual hosted anonymous/CSRF/private-route rejection checks. A non-staff customer has since completed real production email login; the account survives a full reload. **Real order intake, live Stripe payments, uploads and sensitive owner actions remain disabled** pending their separate production acceptance. Live marketing/custom-domain routing remains unchanged. See [actual customer implementation and verification](ordering/CUSTOMER_PASSWORDLESS_REPORT.md).

The sections below retain historical launch evidence; this checkpoint supersedes their older infrastructure/authentication status.

## Latest outcome — 30 November 2026 Stripe migration

**Final successful post-rotation result:** current-secret staging deployment **`04e09b12-27a5-4863-b79f-aa3ff389781c`** is hosted. Existing Stripe event delivered at **13:51:39 Sydney**, **HTTP200 / Delivered**, `{"received":true}`. Final Supabase counts: **one TEST receipt/event, zero real payments**; existing paid attempt and Revolut history preserved. No new charge. Forged signatures/unauthenticated checkout are401; public intake/private source404. This supersedes the preceding post-rotation401. Owner handled secret expiry/entry; Codex did not reveal or retain the new secret.

| Requested outcome | Verified result |
| --- | --- |
| Website deployed | **YES — existing marketing/enquiry release remains live; no new production release in this window** |
| Customer ordering | **NO — disabled** |
| Real Stripe payments | **NO — disabled** |
| Signed webhook verification | **YES — genuine sandbox post-rotation HTTP200 and one-receipt isolation** |

Live ordering/payment blockers remain: Stripe identity document/payout restriction; staging-only backend/TEST ledger needs a reviewed production implementation and artifact-only server/domain deployment; production credentials/database, real OTP/email/bot protection, hosted recovery and legal/tax checks are incomplete. No feature was enabled by weakening guards or copying Sandbox credentials into production. 259 backend/101 website/428 growth checks and five-width Stripe plus68 mocked analytics browser assertions passed during the window. [Final detailed evidence](ordering/STRIPE_INTEGRATION_REPORT.md#final-post-rotation-verification--successful).

**Post-rotation current status:** owner-reported rotated secret was deployed as `ba153e6b-e340-4f61-9700-8c35f8ac7ce4`. Existing-event replay at **13:45:21 Sydney** returned **401 invalid_webhook**. Current Cloudflare secret does not verify the endpoint's current signature; no bypass/repeated charge was attempted. The earlier successful 200 remains valid before-rotation evidence, but final post-rotation verification is now blocked on secure entry of the exact current endpoint signing secret. Ordering/live payments stay disabled.

**Successful corrected-key checkpoint (13:27–13:57 Sydney execution window):** redeployed staging as `868203b1-c763-40e6-a912-c104f51df10b`. The existing Stripe event was genuinely delivered at **13:28:55 Sydney**, HTTP **200**, `{"received":true}`. Canonical reconciliation passed and hosted counts remain exactly one TEST receipt/event, zero real payments. No new charge. **259 backend, 101 website and 428 growth checks passed**, five-width Stripe UI and 68 mocked analytics browser assertions passed. Live read-only smoke passed 31 pages/47 assets/five marketing hashes/HTTPS/www/eight excluded routes. Supabase 46/46 private tables retain RLS and no browser Stripe RPC grant.

Marketing remains live at its existing verified commit; no unverified backend was published. **Ordering and live payments remain disabled**: Stripe identity document/payout restriction remains, production backend/live ledger/hosting and OTP/recovery/tax gates remain unverified. Exposed signing-secret rotation is prepared but awaits owner-controlled credential confirmation/entry; successful callback above used the current secret, so post-rotation final verification is not claimed. [Detailed evidence and rotation boundary](ordering/STRIPE_INTEGRATION_REPORT.md#corrected-key-successful-hosted-reconciliation--30-minute-execution-window).

**Confirmed root cause after approved diagnostic deployment:** staging deployment `1acf4ce0-52b7-42fb-82ba-565055261a4f` serves `6126e16`. Existing-event callback passes its real Stripe signature, then `retrieve_checkout` returns 404 `resource_missing`. Exact request `req_T593r8okjszQIB` was found in **NetBud shared test mode acct_1Uh6iOJKlTLBGseb**, while the payment/webhook belong to **NetBud sandbox acct_1UffRZR4E3M4cf9j**. Cloudflare's TEST API key is for the wrong environment. Required correction is only the encrypted staging `STRIPE_SECRET_KEY`, followed by redeploy of the same artifact and resend of the same event. No key was revealed or changed. Signing secret stays unchanged. Hosted rejection boundaries passed; DB still has exactly one TEST receipt and zero real payments. Owner-controlled credential entry remains necessary. [Exact endpoint, response and evidence](ordering/STRIPE_INTEGRATION_REPORT.md#confirmed-credential-root-cause--diagnostic-deployment).

**Subsequent official CLI result:** owner-authorised CLI access is confirmed for NetBud sandbox only. Resent the existing completion event once, without another charge. Stripe now records a genuine callback reaching staging; it passes signature verification but returns **502 / stripe_request_rejected / provider HTTP 404** during canonical reconciliation. The same Checkout Session is readable with the sandbox CLI. One TEST event/receipt and zero real payments remain. Prepared and tested bounded per-operation error diagnostics locally; no new deployment or credential change was made. Successful hosted reconciliation remains blocked pending identification of the exact canonical read/key access failure. Another **42 local security/recovery checks passed**; hosted recovery and production readiness are still not verified. [Current evidence superseding the earlier zero-deliveries checkpoint](ordering/STRIPE_INTEGRATION_REPORT.md#official-cli-resend--subsequent-verified-result).

**Latest hosted verification:** the Stripe staging build is deployed and the owner has installed both encrypted Stripe secrets. The webhook now rejects invalid signatures with **401 invalid_webhook**, rather than a configuration error. Fresh checks confirm webhook GET **405**, same-origin unauthenticated owner payment POST **401**, retired Revolut checkout **410**, and private source **404**. Stripe sign-in/MFA is genuinely available. However, the exact endpoint has zero recorded deliveries: Stripe Workbench rejects its own documented existing-event resend command before execution, and the dashboard only offers CLI-generated sample events. No signed delivery is claimed, and no replacement charge was made. Production and public ordering remain unchanged. [Detailed delivery-tool evidence](ordering/STRIPE_INTEGRATION_REPORT.md).

The owner replaced Revolut with Stripe. One genuine **A$39 Stripe TEST Checkout payment succeeded**, following a verified insufficient-funds decline on the same session. Canonical Stripe Session/PaymentIntent reads and a genuine completion event were reconciled through the approved staging TEST ledger; duplicate replay was ignored. One receipt, zero real revenue, pending fulfilment. Historical Revolut records remain, and new Revolut reservations are database-blocked.

Approved Stripe migrations 019 and 020 were applied once to `netbud-staging` with verified checksums, private RLS and service-only grants. **257 backend tests, 101 website checks, 428 growth checks, five-width Stripe browser tests and 68 analytics browser assertions previously passed.** At this checkpoint, **31 Stripe tests and all 101 website checks passed again**. Fresh Supabase reads confirm one paid TEST attempt, one event, one receipt, zero real payments and two preserved Revolut intents. These local/provider-mocked tests and connector reconciliation do not prove signed HTTP delivery.

Fresh live Stripe reads show charges enabled but payouts disabled, `requirements.past_due`, and a required identity document following failed keyed identity verification. Owner-controlled identity verification, genuine signed webhook delivery, a reviewed production backend/ledger/hosting arrangement, live credentials, email OTP/bot protection, recovery and tax verification remain launch blockers. Fresh live homepage/shop/contact reads are HTTP 200 on GitHub Pages; checkout and Stripe API remain 404. No additional production feature met its activation gates in this checkpoint, so none was enabled or deployed. [Exact results, configuration, remaining gates and rollback](ordering/STRIPE_INTEGRATION_REPORT.md). Earlier Revolut continuation instructions below are historical and must not be executed.

## Latest outcome — 29 November 2026 production marketing release

The owner authorised release of the verified public website while unverified features remain disabled. Marketing-only PR [#9](https://github.com/bilalbhai/netbud-website/pull/9) was merged and successfully deployed as `2dcb001b8529e4844d4ae79b44d2e64314df7256` to https://netbud.com.au. PR #8 remains unmerged; no backend, Sandbox credential or ordering/payment feature was included in production.

Passed 101 existing checks, 428 growth checks and 486 browser checks at five widths. Post-release verification passed for 31 public routes, 47 assets, five exact candidate-file comparisons, eight excluded private/ordering routes, HTTPS/www, and live browser smoke at all five widths. Five contact submissions were intercepted; zero actual enquiries or analytics events were sent. Optional analytics is explicitly disabled pending Google privacy review. Existing design, animations, catalogue/prices and FormSubmit remain preserved.

Sandbox remains locked: the required fresh authenticated provider lookup could not be repeated after the browser URL-verification safety stop. No continuation SQL, third intent, payment request, financial change, DNS/email change or webhook-subscription change occurred. Full production ordering/payment readiness is not claimed. See [actual production result and rollback](NETBUD_PRODUCTION_RELEASE_REPORT.md). Earlier sections below are historical and do not supersede this dated outcome.

## Immutable deployment comparison corrected

The owner supplied 4c43fd36's URL. Its empty API 404s match the intentional APP_ORIGIN restriction, not proof that dashboard upload omitted the Worker. Both hosts return NetBud's Worker-added admin security headers. The bundled-Worker test now covers this case and passed. Current Cloudflare Direct Upload docs explicitly allow a prebuilt `_worker.js`, while excluding dashboard compilation of a `functions` folder. Actual deployment/Functions metadata remains inaccessible without owner-provided account evidence; no project, deployment method or safety gate was changed. [Evidence and precise Functions screen requested](ordering/REVOLUT_404_DIAGNOSIS.md).

## Follow-up: diagnose the active deployment, do not repeat setup

The owner confirms variables and ZIP upload are already complete. New routing fingerprints and execution of the exact bundled Worker rule out a reproduced defect in the reviewed ZIP's API route configuration. The observed live response matches the Revolut disabled-gate path; deployed-code identity and the active binding snapshot are still inaccessible without Cloudflare account metadata. GET callback 404 is not explained by a webhook-only false flag. [Current diagnostic evidence and exact non-secret deployment screens required](ordering/REVOLUT_404_DIAGNOSIS.md). One compiled-artifact regression test passed; application code, security gates and the existing synthetic order remain unchanged. No repeat deployment is requested without new evidence.

## Hosted payment app check and authorised fixture — 29 November 2026

Staging payment application assets are now available and hash-match the reviewed build, but the payment APIs/webhook return 404 before authentication/signature verification. Merchant connectivity and genuine callbacks remain **BLOCKED**, with Cloudflare primary-environment flag/deployment checks required. Owner authentication remains required; public guest ordering is disabled.

One explicitly approved accepted test-only A$39 pickup order was created: **a40d46d7-c5a1-4db9-8289-2756f9dbaddb**. Read-only verification confirms unpaid item, artwork awaiting, fulfilment pending, two expired unsent notifications, zero active products and zero real or Sandbox payments. No migrations or production resources changed. [Full actual hosted results, approval evidence and checkout instructions](ordering/REVOLUT_HOSTED_TEST_REPORT.md). No payment success or valid provider callback is claimed.

## Owner's 26-event Sandbox webhook selection retained

The owner confirms the active **NetBud Sandbox Payments** webhook has all 26 subscriptions. No remote webhook configuration was changed. The development handler authenticates every payload, reconciles exact known order/payment/dispute events against canonical Sandbox data, and safely acknowledges unrelated or unknown event types without financial/fulfilment changes. The reference configuration and setup instructions now preserve all 26. Updated code remains undeployed and real signed-provider delivery remains unverified; production payments and public ordering remain disabled. See [current integration evidence](ordering/REVOLUT_INTEGRATION_REPORT.md).

## Resumed Sandbox setup — current outcome

Migration 016 is independently confirmed applied (version 20261128125215); migrations 001–016 were not rerun. Hosted strict-URL rejection, service-only RPC grants, private-table RLS and rollback-only synthetic financial-isolation tests passed. The existing active owner was not reprovisioned. Dispute/refund webhook compatibility defects were fixed on the development branch using the official Merchant schema.

A new 190-file allowlisted staging ZIP is prepared and hash-verified. It has **not** been deployed. No authorised non-browser Cloudflare access is available; the previous account-browser security stop was respected. Owner-confirmed Sandbox secrets cannot be independently inspected or used through the available tools. Existing HTTPS `/admin/` is 200, but the new `/admin/payments/` and `/api/revolut/events` remain 404. Public guest ordering remains disabled.

The webhook is not registered, actual Sandbox API connectivity/checkout URL/card tests and provider-signed callbacks remain untested, and production launch remains **BLOCKED**. See [current integration evidence](ordering/REVOLUT_INTEGRATION_REPORT.md) and [exact manual staging upload/configuration steps](ordering/REVOLUT_SANDBOX_SETUP.md). Historical entries below retain their original evidence and are superseded by this current status.

## Revolut staging migration 015 completed · 28 November 2026

Approved SQL from commit 13f6c88 was applied once with its matching checksum, recorded as hosted version 20261128124029. Three private RLS tables and the restricted service-role RPC were verified. Synthetic hosted pricing, quote deposit, idempotency, refund evidence, role/customer isolation and fulfilment denial checks passed and rolled back. Final test data and real payment counts are zero.

The checkout URL review found that approved 015 allows the production hostname. The development application now rejects that hostname in new and replayed links and both customer/owner frontends. A separate strict database correction 016 is prepared and awaiting approval. Actual provider URL behaviour and real Sandbox end-to-end tests await the owner's private credentials.

150 backend tests and payment browser checks at all five widths passed. The advisor reports 43 expected private-table INFO findings and one Free-plan leaked-password protection WARN. [Detailed hosted evidence, URL analysis, correction checksum and owner actions](ordering/REVOLUT_INTEGRATION_REPORT.md).

## Owner MFA verified and Merchant Sandbox implementation · 28 November 2026

The actual hosted owner dashboard, Reports and Staff views were verified after owner password/TOTP login. Supabase confirmed a verified TOTP factor and live owner session. The authorised logout test returned the app to sign-in and removed the Auth session. Natural hosted expiration, token replay and owner recovery remain incomplete.

Merchant Sandbox Hosted Checkout implementation, additive SQL approval request, configuration names and actual test evidence are in [the integration report](ordering/REVOLUT_INTEGRATION_REPORT.md). Full backend regression passed 147 tests; 13 targeted payment tests and browser flows at all five widths passed. Real Revolut tests remain blocked on credentials and approval of the proposed staging migration. No new migration was applied and the Sandbox code remains undeployed.

## Admin secret activation verified · 28 November 2026

Cloudflare showed RATE_LIMIT_HMAC_SECRET and SUPABASE_SERVICE_ROLE_KEY as encrypted Secrets. Their values were never revealed. The existing verified ZIP was uploaded again, all 186 files completed, and Cloudflare reported successful deployment. The source artifact remains based on 0fd2b2b.

Actual HTTPS results after deployment: /admin/ HTTP 200, /api/staging/config HTTP 200 with correct Supabase project and guests=false, /api/admin/orders HTTP 401 authentication_required. A fabricated token also returned 401 and an untrusted POST origin returned 403 origin_denied. The previous configuration_required response is resolved. Reaching authentication after the rate-limit RPCs establishes that the hosted service credential can execute those database calls. It does not establish authenticated financial or dashboard operations.

The original UUID bf9b95f7-54f8-4d1a-9101-0188702a601e remains an active owner. No duplicate account or role assignment was performed. At the final read-only check there were zero verified TOTP factors and zero recent Auth sessions for that identity. Owner password login, TOTP enrollment, dashboard access, session expiry, logout and revoked-session denial remain pending owner interaction. No successful login is claimed.

Owner next action is to open https://netbud-staging.pages.dev/admin/, enter their password privately, add the displayed setup key to their authenticator, and enter its six-digit code. Report only dashboard success or error text. Never share the password, setup key, code or session token. Once authenticated, use synthetic fixtures for dashboard testing and check logout/revocation against a previously valid session without recording tokens.

Independent Revolut Sandbox preparation adds a development-only read probe and setup guide under docs/ordering/REVOLUT_SANDBOX_SETUP.md. Two mocked tests passed for live-origin rejection and safe canonical-response projection. No real Revolut call, payment, callback registration or database payment write occurred. The probe is excluded from the deployment package. Guest ordering, emails, webhooks, scheduler, artwork uploads and payments remain disabled.

## Admin activation check · 28 November 2026

The existing verified 186-file ZIP was redeployed after the owner saved Supabase bindings and enabled the staging admin gate. **https://netbud-staging.pages.dev/admin/ now returns HTTP 200** and contains the staff login form. The staging config endpoint returns the correct Supabase URL, a present publishable key and `guests=false`.

Read-only inspection of project `pzorzppbxgqespexuers` confirmed a healthy NetBud staging instance. The intended email has one confirmed Auth identity with UUID `bf9b95f7-54f8-4d1a-9101-0188702a601e`, no ban/deletion and an existing active `owner` staff row. No owner assignment was executed. No verified TOTP factor exists yet. The observed role is an existing database assignment, independently joined to the Auth UUID.

Cloudflare settings showed the publishable key as Text and service-role binding as Secret with its value encrypted. No secret value was revealed. Admin gate was already true. Guest, mail, scheduler, webhook and upload flags were false, with payments disabled.

The hosted admin API currently returns HTTP 503 `configuration_required`. Source tracing identifies missing `RATE_LIMIT_HMAC_SECRET` (minimum 32 characters) before database rate limiting/authentication runs. The presence of a secret binding therefore does not yet prove the service credential works. Owner must add a separate cryptographically random server secret under that exact name using Cloudflare's encrypted Secret type and redeploy this same artifact. Keep the value private. Then verify the unauthenticated admin endpoint returns 401 and complete owner-controlled password login and TOTP enrollment.

Hosted login/MFA, dashboard views/actions, session expiry, logout/revocation and service credential operation remain blocked on that configuration and owner interaction. Earlier database and mocked tests remain evidence within their documented scope. No password, TOTP secret or code was requested or entered by the agent. No migrations or role writes were executed during this activation check.

## Cloudflare staging deployed · 28 November 2026

**Staging website is hosted at https://netbud-staging.pages.dev. Admin authentication remains blocked on owner and server-secret setup.** Source commit `0fd2b2bd488c206339dfe10df860b60f9a88c334`. Cloudflare deployment `c81b3f96-8c1b-438d-a6cd-2e07ed05356b`, immutable URL https://c81b3f96.netbud-staging.pages.dev.

The existing packaging workflow rebuilt 186 allowlisted files for project `netbud-staging`. Every ZIP entry matched its reviewed SHA-256. The ZIP has assets, protected application files and the bundled Worker at its root. Private SQL, test fixtures, backups, configuration secrets, source maps and internal documentation are excluded. ZIP SHA-256 `153eb550ff313a29268294f9efe66eb596b5d196dd97b00b8f7d8c40c32bce84`.

Local archive is `.cache/netbud-release-0e64994a-967e-4077-b69b-b0cc9abbc010/netbud-staging-upload.zip`; upload folder is its sibling `public/`. For a replacement deployment, choose **Create deployment → file**, select that ZIP and deploy. Upload only that archive or the public folder. The parent directory contains private deployment-review material. Cloudflare supports this precompiled `_worker.js` in dashboard uploads. The dashboard confirmed all 186 files uploaded and deployment success.

Production environment settings of this isolated Pages project were saved and verified after a dashboard reload. `ENVIRONMENT=staging`, `APP_ORIGIN=https://netbud-staging.pages.dev`, `SUPABASE_URL=https://pzorzppbxgqespexuers.supabase.co`. Admin, guest, webhook, scheduler, transactional-email, verified-email, owner-email and artwork gates are false. `PAYMENTS_MODE=disabled`. These settings belong to the staging project's primary pages.dev deployment.

Real HTTPS checks returned homepage 200, admin/checkout 404, API config 503 with `staging_disabled`, private SQL/docs paths 404 and Worker-source URL 404. The protected results confirm that the bundled server is running and activation is closed. TLS certificate verification succeeded. No forms, login credentials or analytics events were submitted during verification. No migrations were rerun.

### Remaining owner setup for admin

Open the [staging settings](https://dash.cloudflare.com/5f9b0457d320a612a9ee70b75d181328/pages/view/netbud-staging/settings/production). Under **Variables and secrets**, add `SUPABASE_SERVICE_ROLE_KEY` as a **Secret** directly from the authorised staging project's API settings. Add its public `SUPABASE_PUBLISHABLE_KEY` as Text. Keep the privileged key outside chat, source control and browser assets. Server API access cannot be completed through the Supabase management connector alone. Once those settings and the owner Auth identity are verified, enable `STAGING_ADMIN_APPROVED=true` and redeploy this same archive so bindings take effect. Keep guest and mail gates false. Admin URL is https://netbud-staging.pages.dev/admin/ and currently returns 404 intentionally.

The owner must create their own password for bilal@netbud.com.au in staging Supabase Auth, independently confirm its user UUID, approve the corresponding owner-role assignment, and enrol TOTP through the hosted admin flow. Hosted owner login, MFA, logout/revocation and dashboard operations remain untested. The preceding database-only and local/mock results do not establish them.

Rollback for this first deployment is to keep all activation gates false. Later releases can restore this verified artifact. No custom domain, live marketing deployment, email routing or database contents were changed.

## Staging execution · 28 November 2026

**Database installed and tested. Hosted admin login and production release are blocked.** The Supabase management API confirmed NetBud staging project `pzorzppbxgqespexuers` in Singapore, healthy on PostgreSQL 17.12. Before writing, its NetBud namespace and migration history were empty. Each file was rehashed immediately before submission. The history below was independently read back after the final commit. **Do not reapply these migrations.**

| Migration | Hosted version | SHA-256 (UTF-8, LF) | Result |
| --- | --- | --- | --- |
| netbud_staging_rls_helper_permissions | 20261128051737 | `072ba494fa457fdaed8e61408614951b12cb0873db29825ecc52f0aff674d993` | Applied |
| netbud_001_foundation | 20261128051811 | `74fdd3c4e0ff17ccfdcd6a134145b37dc9a433e239587e3eb2e34a170159c99e` | Applied |
| netbud_002_operations | 20261128051829 | `9c3a58157690051a2dcdd94848774f00768b1240ef95c24effb2979885146537` | Applied |
| netbud_003_outbox_storage | 20261128051836 | `a27306107ad5bfb66bb4d83b50ac031b415a90c038a399ef0d21d84849752d28` | Applied |
| netbud_004_catalogue | 20261128051841 | `764fd40d8640203db5570032b39b489bf3b1664c9003494606485b7e421744c0` | Applied |
| netbud_005_integrity | 20261128051848 | `169e7057a14e8b10417e1e7c145ffbfedc06e60582469e601cdea01f69502970` | Applied |
| netbud_006_guest_checkout | 20261128051853 | `012bd3471f3f64519f459e31f313f90afaf93129b50e2b8b8f6ae01e8f009f94` | Applied |
| netbud_007_customer_tracking | 20261128051859 | `cbf3f61d05a22011a6464af241a3142d922b15bf39031552cf47228997c9e076` | Applied |
| netbud_008_admin | 20261128051907 | `beffe770295da134fd112f811ae08fb5fc7e68a0750f49deb4da7b824d56aeb7` | Applied |
| netbud_009_admin_actions | 20261128051914 | `1681b9a4f1d5526551ce7fb399dba305e9e40ab08fe42ada5e89789fc74840ad` | Applied |
| netbud_010_tracking_quote_totals | 20261128051921 | `1ae71ba310846aeac176ebd239171d356585a96463d6f761136568dce6b02433` | Applied |
| netbud_011_launch_operations | 20261128052027 | `3a07b3eb0aedf66e679a326d7ce11117315886bdfe96d8d6f2da4de14704cd5a` | Applied |
| netbud_012_integration | 20261128052137 | `a0260c5c8ca90e4728db853f9f057eead3e7b226a0139bc7c2688931a06df204` | Applied |
| netbud_013_manual_refunds | 20261128052143 | `272aeb62cf9f2f5b89eb950b7b0e59817c06271156573fa5c2f89216879f5e84` | Applied |
| netbud_014_manual_retention | 20261128052149 | `5b1317cf252a3737ba20330dba181db9d996cebb69529c8aec0fe788af6b4b27` | Applied |

### Real hosted verification

Installed private tables (40): `admin_requests`, `artwork`, `artwork_approvals`, `artwork_reservations`, `assignments`, `audit`, `bot_tokens`, `communication`, `customer_updates`, `customers`, `deliveries`, `delivery_items`, `enquiries`, `guest_sessions`, `internal_notes`, `invoices`, `limits`, `mail_budget`, `mail_events`, `manual_proof_approvals`, `manual_proofs`, `order_items`, `orders`, `otp_challenges`, `outbox`, `outbox_attempts`, `payment_allocations`, `payments`, `products`, `quote_acceptances`, `quote_versions`, `quote_workflow`, `quotes`, `rate_limits`, `refund_approvals`, `refund_records`, `retention_jobs`, `runtime_policy`, `staff`, `staff_invites`.

Additional hosted checks confirmed OTP expiry, the five-attempt ceiling and repeat-request throttling. On 28 November a fresh read of the public GTM configuration confirmed that automatic email, phone, address and PII collection flags still resolve to true. This inspection did not execute a tag or establish that personal data was transmitted.

- Both browser roles lost EXECUTE on the automatic-RLS helper. The original event trigger remained enabled. Both prior warnings cleared.
- All 40 NetBud tables have RLS. Anonymous and authenticated roles have zero direct table/view grants, no schema usage and no execute privilege on any of the 35 public NetBud routines. Definer search paths are set. Actual SQL requests as each role were denied; a REST request with the staging publishable key returned HTTP 401 / SQLSTATE 42501. Project-wide default grants were preserved. The advisor reported 40 informational findings: private tables intentionally have no client policy. [Advisor explanation](https://supabase.com/docs/guides/database/database-linter?lint=0008_rls_enabled_no_policy)
- The private artwork bucket allows JPEG/PNG up to 10,000,000 bytes; zero object policies. Browser upload and emailed-artwork production handling still require independent validation.
- Rollback-only synthetic transactions exercised server-side order pricing (A$39 pickup, A$53.95 with shipping), mixed quotes, replay of an order key, pending-payment state, owner acceptance, quote draft/preparation/acceptance and refusal to record unverified funds.
- A synthetic customer's verified database session retrieved only its own order. Another customer's reference returned an empty list. Incorrect and reused OTPs failed; logout invalidated retrieval. No email was sent. Synthetic staff role tests checked reports for the owner, financial-export denial for other roles, denial of unassigned access and rejection of an unknown Auth session. These tests ran inside PostgreSQL; no owner password or MFA was simulated as a hosted login.
- Two concurrent replay-guard calls using the same synthetic digest returned exactly one acceptance and one denial. That test used one expiring replay marker. Products remained inactive, and the post-fixture check counted zero orders, staff and outbox messages.
- The live Auth settings endpoint confirmed public signup disabled. JWKS advertised ES256, supported by the existing verifier. No Auth identity exists for the intended owner. Verified end-to-end login, AAL2, token expiration, logout and revocation require the owner and a hosted runtime.

### Local and mocked evidence

134 backend tests passed after repeating the suite with loopback permission. Public form/hero/motion checks passed 68/18/15; growth/SEO passed 428. Public browser suite passed 486 checks and analytics passed 68 mocked browser assertions. Admin, guest checkout, tracking and HTTPS integration browser suites completed at 375, 430, 768, 1024 and 1440px. Mocked Auth, mail, Turnstile, Google and FormSubmit results are local evidence. Encrypted fixture recovery passed locally. No disposable hosted restore target or provider-level backup was available.

The allowlisted Pages build passed integrity verification for all 186 files. No Cloudflare project URL or authorised deploy session was available. The separate cron-only Worker in `backend/staging-scheduler.mjs` imports the existing bounded dispatcher; its staging-only configuration disables routes, previews and operations by default. The bundle and disabled invocation passed locally. Actual cron execution, alarms and delivery monitoring require Cloudflare. There is no hosted admin or Pages preview URL to give the owner yet.

### Owner actions and activation order

1. In [staging Authentication → Users](https://supabase.com/dashboard/project/pzorzppbxgqespexuers/auth/users), select **Add user → Create new user**, set your own unique password for **bilal@netbud.com.au**, and confirm the identity under your control. Verify the displayed user UUID independently before authorising the one-row owner assignment. Keep credentials and MFA codes in your possession. On the eventual staging admin page sign in, enrol your authenticator and complete the verification challenge. Test sign-out, revoked-session denial and owner-controlled recovery.
2. In [Cloudflare Workers & Pages](https://dash.cloudflare.com/) create a free staging Pages project and authorise deployment access scoped to NetBud. Provide its assigned HTTPS pages.dev origin. Generate the final deployment package with the exact project and origin using the command below. Set server variables and secrets listed in the setup section below. Enable admin testing first. For cron use the separate `backend/wrangler.scheduler.staging.jsonc` Worker configuration with its own server secrets and dashboard monitoring. Enable the scheduler only when its target and operating limits are verified.
3. Configure Turnstile for that exact hostname. For email, authorise a verified Resend sender, owner-only test recipients and webhook secret. Approve any sender DNS changes separately. Verify delivery, retries and signatures before enabling guest OTP. Keep customer ordering, uploads, online payments and unverified manual payment actions closed.
4. Authorise an encrypted backup destination, owner-controlled recovery keys and a disposable restore target. Follow [the recovery runbook](ordering/OPERATIONS.md). Verify the application schema/rows, Auth identity mapping and MFA recovery, object bytes, access controls, immutable payments, outbox deduplication and secrets before admitting orders. Suppress outgoing mail on restore and reconcile uncertain messages before resuming.
5. Complete the Google settings and seller/tax checks detailed below. Website consent and identifiers are preserved. Last published-container inspection detected automatic contact-data collection settings. Actual Google account remediation and GA4 receipt require authorised access.

**Rollback:** keep staging activation gates closed. On a later failed deployment, disable the scheduler and guest/admin routing and roll back the Pages artifact to the previously verified version. Retain migration history. For database issues use a reviewed forward correction or a verified isolated restore followed by reconciliation. Never replay the initial schema or reset the active database.

| Component | Current status |
| --- | --- |
| Supabase database | COMPLETE |
| Database migrations | COMPLETE |
| Database security | VERIFIED for the hosted database checks above |
| Owner authentication | BLOCKED |
| Admin dashboard | BLOCKED |
| Cloudflare staging | BLOCKED |
| Checkout | TESTED in hosted PostgreSQL and local browser; hosted HTTPS checkout blocked |
| Email OTP | BLOCKED on real delivery |
| Manual payment management | BLOCKED on authorised hosted operator |
| Backups and recovery | BLOCKED on hosted rehearsal |
| Production launch | BLOCKED |

## Historical preflight and previous launch evidence


**Latest 28 November read-only result:** access to the exact Supabase staging project is restored and its empty NetBud namespace is verified. The permission correction and original migrations remain unapplied, awaiting approval. [Current findings and exact approval plan](ordering/SUPABASE_READ_ONLY_REVIEW.md). No production deployment or account provisioning occurred.

**28 November update:** owner has created `netbud-staging` (`pzorzppbxgqespexuers`). Both connected Supabase accounts deny project and migration-history access; no hosted migration, test or owner provisioning has run. See [the current staging setup report and approval plan](ordering/SUPABASE_STAGING_SETUP.md). The 23 November report below is retained as historical launch evidence.

23 November 2026, Australia/Sydney. **Full operational launch: BLOCKED.** Marketing website remains live. Integration branch: `codex/netbud-full-launch`, based on current production `a5eb696`. No production deployment, merge, DNS/MX change, paid subscription, real order, real email or payment was performed.

## Deployment status

| Component | Status and evidence |
| --- | --- |
| Website | **LIVE**, existing [netbud.com.au](https://netbud.com.au), production source `a5eb696`; origin/main rechecked 23 November. Public HTTPS checked 20 November: apex 200, www HTTPS redirects to apex, valid certificate covering both names. This integration is not deployed. |
| Staging | **BLOCKED**; no Cloudflare account/project is ready, so there is no deployed URL or commit. A local package is not a hosted preview. |
| Admin dashboard | **BLOCKED**; no authorised NetBud Supabase project or hosted authentication. `/admin/` is not live; real owner password/TOTP/login/recovery not tested. |
| Customer ordering | **BLOCKED**; retained staging-only adapter and database admission rules. Production origins are rejected. |
| Email OTP | **BLOCKED**; no Resend account, verified sender, reliable hosted dispatcher or real inbox/latency evidence. |
| Manual payment recording | **BLOCKED** for real operations; implemented and tested locally, but requires the secured hosted owner dashboard. No bank details invented or payments activated. |
| Google Analytics | **BLOCKED** for production-readiness verification. Current consent-based flags remain enabled, as requested; published Google settings still conflict with the intended privacy restrictions. |

The owner confirmed that Supabase has not been created for NetBud and neither Cloudflare nor Resend is ready. Supabase connector discovery found only an unrelated project: it was not modified or used. Browser account access ended because computer control could not verify the current Windows browser URL reliably. No alternative browser access was used to bypass that stop.

## Integration completed

- Reconciled the stacked A–H backend into a separate branch from latest marketing main. PRs #1–#6 remain unmerged. Imported backend and ordering documentation from Phase H `7fcfe52`; did not replace current marketing sources with older Phase H files.
- Preserved the catalogue, prices, FormSubmit, cookie settings, design and readable animation/controller sources. Fixed outdated regression assertions that expected superseded GST wording and disabled analytics; updated the shop analytics fixture for the current rendered-product-list selector.
- Regenerated the public minified script and cache versions from current readable source. Added LF rules for generated assets to prevent Windows line endings invalidating content hashes. Public HTML changes are asset-version references, not a redesign.
- Excluded backend/docs HTML from the public marketing asset-build and SEO-check loops. Backend templates are packaged separately.
- Added `backend/prepare-cloudflare.mjs`: generates a **staging-only, disabled** Pages artifact and configuration in ignored `.cache/`. Its artifact audit rejects extra files, missing files, symlinks and modified assets. Private source, SQL, docs, dependencies, local authentication, environment files and backups are excluded. No secrets are read or written by preparation.
- Added negative packaging tests for production/custom-origin rejection, defaults remaining disabled, unexpected files and tampering. This is an upload candidate, not a deployment or a production adapter.

### Remaining code/operations blockers

The existing integrated API explicitly accepts staging only; SQL `runtime_policy` allows only local/staging and test/allowlisted emails. Real email sending is allowlisted. These are deliberate safety boundaries, not account-setup switches for a production launch. A reviewed production runtime/admission change and its hosted security tests remain required after isolated staging works. Do not bypass these checks or claim that creating accounts alone makes public checkout live.

Pages does not run the existing `scheduled` export automatically. A separately reviewed Worker/controlled runner with bounded dispatch and monitoring is required before OTP can be dependable. Web uploads and previews remain disabled. Manual artwork handling requires a real privacy/safe-file/proof-approval/archive-capacity/retention rehearsal. Hosted PostgreSQL/PostgREST/Auth/concurrency and full database/Auth/private-file restore tests remain outstanding; local PGlite recovery is not hosted recovery.

## Tests actually executed

Evidence is retained locally in ignored `.cache/full-launch/`; no real Google property, enquiry recipient or customer was used in automated tests.

- Backend suite: **134 passed, zero failures**, final combined run on 23 November, including two new release-package checks. [Full output](full-launch/backend-tests.txt).
- After extending checksums to the server bundle and route manifest, all **20 affected integration/package tests passed again**, including deliberate server-bundle tampering. [Output](full-launch/final-package-tests.txt).
- Public invariant checks: 68 forms + 18 hero + 15 motion = **101 passed**. Growth regression: **428 passed** after correcting outdated assertions and regenerating assets.
- Public browser review: **486 checks passed**, widths **375, 430, 768, 1024, 1440px**; consent, successful/failed mocked enquiries, navigation, basket, keyboard, responsive layout and animation smoke.
- Analytics browser suite: **68 assertions passed**, mocked Google/forms/APIs; private-area exclusions, withdrawal, order deduplication and blocked-analytics checkout covered.
- Checkout, tracking and admin browser suites passed all five widths, including role/assignment denial, truthful payment states, logout and financial CSV permissions.
- HTTPS integration browser evidence covers Secure/HttpOnly cookies, synthetic OTP, JWT/TOTP, enrollment, cross-customer denial and packaged app surfaces. These tests use a temporary loopback certificate and mocked providers; they do not establish public-provider security or email delivery.

[HTTPS browser output](full-launch/integration-browser.txt), [published-container inspection](full-launch/published-container-check.json), [public HTTPS/asset inspection](full-launch/live-checks.json). Synthetic screenshots: [admin desktop](full-launch/admin-1440.png), [checkout mobile](full-launch/checkout-430.png), [tracking mobile](full-launch/tracking-375.png), [marketing desktop](full-launch/marketing-1440.png). External public inspections are dated 20 November; final local integration and combined backend tests completed 23 November. No live-provider verification is inferred from either.

Initial failures were investigated rather than reported as passes: stale analytics/tax/DOM fixtures, stale generated asset versions, and restricted localhost network access. Tests requiring local networking were rerun with the appropriate execution access. Real service tests were not attempted without provider setup.

The staged text-file credential-pattern scan found no matching private keys, service-role secrets, token patterns or credential-bearing database URLs. This bounded scan is not a guarantee against every possible secret. Unrelated local chart outputs, emoji assets and temporary files remain excluded. [Changed-file inventory](full-launch/changed-files.txt).

## Exact owner setup needed

1. **Supabase:** open [dashboard](https://supabase.com/dashboard), choose your own organisation, **New project**, name `netbud-staging`, eligible **Free** plan, Australian region if available. Set the database password yourself and keep it in your password manager. Share only the project URL/name. Do not select the unrelated existing project. Disable public user signup under **Authentication → Sign In / Providers**. Staff accounts are privately invited; verify the actual Auth UUID before granting the owner role. You set your password and enroll TOTP. Do not paste passwords or keys into chat. Apply reviewed migrations 001–014 once to the empty authorised project, never test bootstrap/reset scripts; validate hosted grants/RLS and Auth before activation.
2. **Cloudflare:** create/sign into [dashboard](https://dash.cloudflare.com/), enable account MFA and create a free Pages staging project under **Workers & Pages**. No domain or nameserver changes are needed for its assigned `pages.dev` preview. Supply the project name/URL and authorise deployment access. Upload only the prepared `public/` directory through Wrangler advanced mode, never the repository root. Keep automatic deployments off until reviewed.
3. **Server settings:** in the Pages project **Settings → Variables and Secrets**, keep the staging gates false initially. Copy nonsecret variable names/defaults from `backend/config/staging.example.json`; set `APP_ORIGIN` to the exact assigned HTTPS staging origin. Store `SUPABASE_SERVICE_ROLE_KEY`, `RATE_LIMIT_HMAC_SECRET`, `OTP_HMAC_SECRET`, `OTP_TRANSPORT_KEY_HEX`, `TURNSTILE_SECRET_KEY`, `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET` only as server secrets. Public configuration may contain only `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` and `TURNSTILE_SITE_KEY`; never a service-role key. Generate separate strong random secrets privately. Configure **Turnstile** with the exact staging hostname and server-validated actions. Do not activate guests before the hosted checks.
4. **Resend:** create an account at [dashboard](https://resend.com/), add a sender domain under **Domains**, and obtain the exact verification/DKIM records shown there. Before any DNS change, export the current GoDaddy zone/nameservers/DNSSEC and review the exact proposed records and rollback. Preserve existing incoming MX and forwarding. Sender currently expected by code is `NetBud <noreply@netbud.com.au>`, Reply-To `sales@netbud.com.au`; verify these are owner-controlled. Use an authorised owner recipient allowlist and authenticated webhook; mail gates stay off until review. An API acceptance is not confirmed delivery.
5. **Google privacy correction:** at [Google Analytics](https://analytics.google.com/), choose the intended property → **Admin → Data streams → NetBud web stream** and verify **G-4L3JN7WC5M**. In **Enhanced measurement**, disable unapproved automatic events, particularly forms/history/query capture. Under **Configure tag settings → Allow user-provided data capabilities**, turn off automatic user-provided data collection/detection (email, phone and address); keep enhanced conversions, remarketing and Google signals off. At [Tag Manager](https://tagmanager.google.com/), select **GTM-N9B3W4F5**, inspect the Google tag and all event/settings tags for duplicate or overriding collection. Keep `send_page_view=false`, explicit safe data-layer events only, `analytics_storage` required and advertising denied. Verify in Preview/Tag Assistant before publishing a corrected version; then verify consented GA4 DebugView/Realtime. This task has not changed or published Google settings. See [analytics setup](ordering/ANALYTICS_SETUP.md) for exact event fields. Website flags are preserved true; this is explicitly **not** a safe-container or live-receipt claim.

Dashboard labels may change; verify each setting in the current provider interface. Account signup, passwords, MFA and any terms acceptance remain owner-controlled. No paid plan or automatic paid upgrade is authorised.

### Business identity and tax

Owner supplied ABN `25 504 621 913`. [Official ABN Lookup](https://abr.business.gov.au/ABN/View?abn=25504621913) was read on 20 November: the number is active and identifies an individual/sole trader. The response did not establish the NetBud trading-name relationship. Confirm the actual contracting seller/trading name and accountant-approved offer classifications before publishing verified seller identity or issuing tax invoices. No promotional registration-status statement was added; the current neutral AUD/quote/tax wording and advertised prices are unchanged. Do not assume all offers have the same tax classification.

## Local reproduction and staging preparation

From repository root, with Node 22+ and pinned dependencies installed:

```powershell
node --test --test-concurrency=1 backend/test/*.test.mjs
node scripts/check-forms.cjs
node scripts/check-hero-scroll.cjs
node scripts/check-motion.cjs
node scripts/check-growth.cjs
# After Cloudflare assigns/approves your real staging project and origin:
node backend/prepare-cloudflare.mjs YOUR-STAGING-PROJECT https://YOUR-STAGING-PROJECT.pages.dev
```

The preparation command prints its fresh `.cache/netbud-release-...` path. The adjacent `wrangler.json` and `artifact-review.json` stay **outside** public output. Deploy only `public/` using the authorised Cloudflare Pages CLI/account; preparation itself performs no network call or deployment. The example project is a placeholder, not a claimed existing URL. Backend and browser scripts/runbooks live in [ordering operations](ordering/OPERATIONS.md); real provider variables are never needed by local fixtures.

## Production release and rollback

Do **not** merge this branch while GitHub Pages publishes repository root: that could expose backend source/docs. First approve and test an artifact-only deployment configuration, isolated staging, owner MFA/revocation/recovery, real recipient OTP/webhooks, concurrency, customer isolation, manual artwork and hosted recovery. Review production adapter/admission changes and legal/tax requirements. Capture current DNS/email records before presenting exact assigned-domain changes for owner approval. No DNS delta is proposed without an actual assigned hosting target.

Keep the existing marketing site/FormSubmit operating while staging is tested. Only after every gate passes, deploy the reviewed allowlisted production artifact, bind approved domains, verify both TLS names, recheck incoming mail and ordering, and record the actual deployed commit. No deployment is claimed in this report.

Rollback: disable new guest intake and outgoing dispatch first; preserve private orders, immutable quotes/payment/refund evidence and deduplication records. Restore the previously reviewed static artifact and working FormSubmit. Use captured DNS records only if a separately approved DNS change occurred, accounting for caches and mail continuity. Never reset a real database, replay an old outbox or reverse financial history as a code rollback. Recover data/Auth/private files only through a successful authorised recovery rehearsal.

- **WEBSITE — LIVE (existing production)**
- **ADMIN DASHBOARD — BLOCKED**
- **CUSTOMER ORDERING — BLOCKED**
- **EMAIL OTP — BLOCKED**
- **MANUAL PAYMENT RECORDING — BLOCKED**
- **GOOGLE ANALYTICS — BLOCKED (privacy correction and real verification; consented loading remains enabled)**

## 30 November 2026 — authorised production execution update

Current production execution evidence supersedes the older infrastructure preparation statements above: [production execution record](ordering/PRODUCTION_EXECUTION_20261130.md).

Created the isolated `netbud-production` Supabase project (`qaydlwohoeumjxbsihcf`) and applied checksum-verified migrations 001–014 plus tested production boundary 021. Hosted verification: 41 private RLS-protected tables, no browser schema/RPC access, no production customers/orders/payments, products and intake inactive. The post-021 security advisor returned only 41 informational default-deny/no-policy notices, no warnings/errors. This does not verify Auth, delivery, uploads or recovery.

Actually deployed the 190-file, diagnostics-off, allowlisted production preview to **https://netbud-production.pages.dev**, deployment `d1a90926-30b7-4367-997b-1d2227f7ad4c`. HTTPS home/shop/contact returned 200, private source/docs and closed admin/checkout returned 404, closed Stripe API returned 503/no-store. Production credentials and owner Auth are not configured. No domain/DNS/email changes or root merge occurred; netbud.com.au retains its existing marketing deployment.

Passed 262 backend tests, 101 form/animation checks and 428 growth checks. These tests do not represent hosted production ordering, live Stripe payment, genuine mail delivery, secure uploads or a hosted recovery rehearsal. Those systems remain disabled and require both further technical implementation/testing and the specific external prerequisites documented in the execution record.

The Supabase browser dashboard requires sign-in, although the database MCP connection works. Owner-controlled dashboard access is needed to verify/disable public registration and prepare the new production staff identity. The authenticated Stripe account still reports past-due identity-document verification and payouts disabled. No real-money test charge or additional Sandbox payment was made.

## 2 December 2026 — hosted recovery rehearsal

An isolated hosted recovery rehearsal was performed in the NetBud Supabase organisation without modifying production. `netbud-staging` was temporarily paused to release the organisation's second free active-project slot. The disposable project `netbud-recovery-drill-20261202` (`vubiaqgaczyolwoscnra`) was then created in Singapore at the provider-confirmed US$0 monthly project cost.

All 17 production migrations were applied in reviewed order to the fresh hosted PostgreSQL 17 project: 001–014, production boundary 021, customer passwordless 022 and Stripe LIVE ledger 023. The recovered database contained the expected 50 private `netbud` tables, 17 private helper functions, 41 public service RPCs, 18 catalogue products and the private `netbud-artwork` bucket limited to JPG/PNG and 10 MB. All 50 tables had RLS enabled; anonymous/authenticated roles had zero `netbud` table grants and zero NetBud RPC execution grants; the service role retained the expected 38 NetBud RPC grants. The production and recovered catalogue hashes matched (`bfccd369d6b3c4becea1b38651d74d25`). Production readiness configuration was recreated with intake and Stripe remaining disabled.

Supabase security advisors returned only the expected 50 informational default-deny `rls_enabled_no_policy` findings; health advisors were empty. Performance advisors reported informational new-database/foreign-key observations, not recovery failures. Local encrypted fresh-engine recovery tests also passed 42/42, including wrong-key/tamper rejection, manual proof approvals, refund evidence and private fixture bytes.

The hosted drill does **not** complete the recovery launch gate. Production currently contains two Supabase Auth users, one staff record, one customer-account link and three audit entries. Supabase Free and the authorised connector did not provide a safe supported export/restore path for managed Auth identities, sessions/MFA or a full protected database dump. Those records were deliberately not exposed to the agent or copied into the disposable project. Production has zero orders, payments, outbox messages, artwork rows and private Storage objects, so no customer financial/artwork data was omitted, but Auth/account recovery remains unverified. `recovery_verified` and `intake_enabled` therefore remain false.

The disposable recovery project was paused after verification, leaving no active runtime. `netbud-staging` was restored and confirmed `ACTIVE_HEALTHY`. Production remained online and unchanged throughout. A complete launch rehearsal still requires a supported encrypted database/Auth export, separately protected private-object copy, restoration into an isolated target, session revocation/secret rotation and owner/customer access verification. No ordering or payment gate was opened.
