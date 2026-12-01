# Production execution — 30 November 2026

This records actual work under the owner's full-production authorisation. It does not declare the six requested systems operational.

## Infrastructure actually created and verified

- Supabase organisation: NetBud (`pkuqplqwjoeprqsvpgjc`). New, isolated project: `netbud-production`, ref `qaydlwohoeumjxbsihcf`, Singapore, PostgreSQL 17.12. The provider quoted $0/month before creation. No paid upgrade was selected.
- Confirmed the new project was healthy with an empty NetBud namespace and no Auth users before applying SQL. Never copied staging customers, identities, orders, payment attempts, receipts or secrets.
- Applied the fourteen original migrations in order after independently matching **every LF-normalised SHA-256** against `supabase-staging-migrations.json`. That manifest's original staging approval metadata was not repurposed as production approval: the new user instruction expressly authorised reviewed production migrations.
- Applied `backend/review/021_production_boundary.sql`, SHA-256 `bf6289fe20e8b51f6d190b3f355420d397830c3e6a214b21458fde5aa4c5f991`, after its local database test passed. It admits real-address orders only after separate database readiness checks; intake remains false. Existing staging migrations and financial records were untouched.
- Hosted result: **41 private tables, 0 without RLS, 0 orders/payments, 0 active products**. Browser roles have no schema access; none of the 35 public NetBud RPCs is executable by anon/authenticated. The private artwork bucket allows JPG/PNG up to 10,000,000 bytes and has no client upload policy. This is storage containment, not completed malicious-image validation.
- Supabase security advisor: no warning/error findings in the baseline; 40 informational `rls_enabled_no_policy` findings are intentional default-deny tables reached through restricted server RPCs. A follow-up advisor check is required after future migrations.
- The migration connector twice returned an expired confirmation for 002; migration history confirmed only 001 existed. A fresh, separately named request then succeeded. Final history has 001–014 and 021 exactly once; no reset or SQL changes were used to force progress.

## Cloudflare deployment actually completed

- Created the separate existing-account Pages project **netbud-production**. No DNS, domains, nameservers, mail records, staging bindings or live GitHub Pages configuration changed.
- Uploaded the verified **190-file** allowlisted bundle and clicked Deploy once. Deployment succeeded:
  - https://netbud-production.pages.dev
  - Deployment `d1a90926-30b7-4367-997b-1d2227f7ad4c`.
  - Immutable hostname https://d1a90926.netbud-production.pages.dev
- ZIP: `.cache/netbud-production-verified-20261130.zip`, SHA-256 **f78a15f43aa55f4ebb30f4fb24c359f6c241f2987a62ecf25f5e6703b29baaca**.
- Marketing assets are taken from the reviewed `origin/main` commit `2dcb001b8529e4844d4ae79b44d2e64314df7256`, not an older stacked backend branch. No root merge was performed. Only bundled server code and allowlisted public assets were uploaded; no SQL/docs/private backups/development scripts were published.
- The first file-selector operation lost its browser continuation. Read-only inspection showed the empty, unsubmitted form. A fresh file chooser then uploaded all 190 files successfully; there was only one deployment submission.
- Actual HTTPS checks: `/`, `/shop/`, `/contact/` **200**; `/admin/`, `/checkout/`, `/backend/src/stripe.mjs`, `/docs/NETBUD_FULL_LAUNCH_REPORT.md` **404**; `/api/stripe/events` **503/no-store**, with customer features intentionally closed. This confirms a deployed, closed preview, **not a connected production backend or live payment endpoint**.
- Production secrets, owner identity and readiness configuration have not been installed in the new Pages project. The dashboard-created project does not automatically import the outside-public `wrangler.json` variables.

## Source changes and tests

Implemented exact production project/origin isolation, explicit dependency checks, production OTP transport support, production-safe mail-recipient admission, truthful order submission metadata and a separate production build. The existing Stripe module remains **TEST-only**: no live provider or live financial reconciliation was activated or represented as complete.

Executed:

- **262/262 backend tests passed**, including 3 new production boundary/database tests. Local PGlite and mocked providers are not hosted Auth, delivery, payment or recovery verification.
- **68 form + 18 hero + 15 motion = 101** website checks passed.
- **428** public growth checks passed.
- The focused integration run initially exposed a static staging CSP regression caused by using full runtime readiness for static staging pages. Fixed the entry gate and reran the complete suite successfully.
- `npm` is not on this terminal's PATH, so website checks were run with their exact Node scripts. An initial guessed `scripts/verify.mjs` command did not run because that file does not exist. Neither failed invocation is counted as a passed test.
- No new desktop/mobile browser suite was executed in this production task. Earlier staging browser evidence remains separate.

## What remains genuinely incomplete

1. Production Auth: public-registration setting still needs independent verification/closure, plus a real invited owner's UUID/password/TOTP, session revocation and recovery tests. The staging UUID cannot be reused or granted by email alone.
2. Production runtime secrets and verified server configuration are not installed. The new preview must remain closed until they are securely configured and verified.
3. Stripe live adapter, live financial-ledger reconciliation and live signed endpoint acceptance tests remain implementation/integration work. The test receipt is preserved; no charge or new test payment was created here.
4. A fresh authenticated Stripe live-account read still returned `charges_enabled=true`, `payouts_enabled=false`, `requirements.disabled_reason=requirements.past_due`, with the person's identity document outstanding (`verification_failed_keyed_identity`). Owner must resolve this directly with Stripe. Do not interpret charges_enabled alone as launch approval.
5. Transactional provider/sender credentials, verified delivery, bot hostname verification and operational scheduling/retries are not production-verified. Existing FormSubmit continues separately. Stripe Projects provider discovery failed with `broker closed`; no service signup or paid resource was created through it.
6. Upload decoder/re-encoding/content validation and the authorised private upload/read workflow are not implemented/verified for production. The bucket alone is not a secure complete upload system. Keep uploads off.
7. Hosted backup/restore rehearsal covering Auth, private files, configuration and financial/outbox idempotency state has not passed. Existing local encrypted fixture tests do not replace it.
8. ABN/seller relationship and offer-specific GST classifications remain unverified. The official ABR page was inaccessible to the web tool and search did not establish the identity. Never invent a GST classification, change advertised prices or issue final tax invoices on this evidence.
9. Production checkout copy still contains development-only content behind the closed app gate and requires final production acceptance before activation. No customer journey through the production domain was tested or enabled.

## Owner-only actions and rollback

Owner-only requirements are Stripe's identity-document check, creating/accepting the production staff identity and setting its own password/TOTP through the approved flow, secure credential entry where no authorised secret-store connection is available, and seller/tax confirmation. Do not send passwords, OTPs, keys or identity documents in chat. Technical implementation/testing above remains Codex's work; this list is not a claim that only owner actions remain.

Rollback: keep both production intake gates false; keep payments, mail dispatch and uploads disabled. The live marketing domain was never moved, so it needs no rollback. Retain the new private database and migration history rather than dropping it. Do not reverse immutable financial records, restore over an active database, replay the mail outbox or copy staging secrets into production. Future domain cutover needs recorded current DNS/email values and an exact delta/rollback, with no mail-routing changes.

**Marketing website: existing live site preserved. New production preview: deployed, closed. Genuine production ordering/payment/OTP/upload/recovery operation: NOT VERIFIED, NOT ENABLED.**

## Follow-up: production Auth dashboard access restored

Verified the dashboard is signed in as `bilalbhai` to NetBud organisation `pkuqplqwjoeprqsvpgjc`, project `netbud-production` / `qaydlwohoeumjxbsihcf`. Public sign-ups were enabled by the new-project default; switched them off and saved successfully. Anonymous sign-ins and manual linking remain disabled, email confirmation remains enabled. TOTP is already enabled, with AAL1 sessions limited to 15 minutes; no MFA protections were reduced. Changed the default Auth Site URL from localhost to `https://netbud-production.pages.dev/admin/`, saved successfully; no wildcard redirect added and no DNS changed. This target remains app-gated until backend configuration passes.

The production Users table shows no identities (the UI's estimated total is not authoritative). Opened Create new user and prefilled only the approved staff email. No password was entered, identity created or owner role assigned. The owner must enter their own new password and submit the form directly; this creates an Auth identity, not an owner permission grant. UUID verification, role provisioning and actual app MFA/session tests follow after that owner-controlled credential step. These Auth dashboard checks do not activate production checkout or payments.

## 1 December — verified production owner provisioning

After the owner confirmed privately creating the production identity, independently rechecked project identity/health and the actual Auth row. Exactly one production Auth identity existed, with confirmed email, a set password, no deletion/ban and no verified MFA factors. Matched its exact UUID and creation timestamp (not the staging UUID or email alone). Under the owner's explicit grant instruction, ran an atomic, advisory-locked, state-checked owner bootstrap: it refuses unexpected staff rows, grants only that verified UUID, and appends one `owner_bootstrap` audit entry. An existing correct owner is an idempotent no-op.

Hosted post-write verification: active owner **true**, bootstrap audit count **1**, verified MFA factors **0**. No password/hash/token/setup key was retrieved. Owner permissions alone do not bypass AAL2 or the fresh-TOTP checks in the API. Production credentials, hosted Auth/MFA/session/recovery acceptance and the other documented launch requirements remain unverified; production customer features remain closed. No additional migration, order, payment or live-domain change occurred.

Inspected the actual Cloudflare `netbud-production` Production settings: the variables table is empty (not a stale staging binding issue). Changed free-tier exhaustion behaviour from Fail open to **Fail closed** and verified the saved setting. This prevents static application assets being served as a fallback when function allowance is exhausted; it does not activate the backend. Prepared an outside-public `.cache/netbud-production-closed.env` containing only the closed non-secret configuration, not credentials. Production service credentials and rate-limit secret still require secure installation before hosted admin testing.

Then imported and saved 14 non-secret settings in the Cloudflare project's **Production** scope: production environment/origin/project identity plus explicitly disabled admin, guests, both Stripe modes/webhooks, outgoing mail, uploads and scheduler. Confirmed the Unsaved changes panel disappeared after successful Save. No deployment was submitted, so this is saved configuration, not proof that the active deployment has those bindings. No credentials were copied from staging. Missing production bindings remain `SUPABASE_PUBLISHABLE_KEY`, encrypted `SUPABASE_SERVICE_ROLE_KEY` and encrypted `RATE_LIMIT_HMAC_SECRET`; no functional admin/MFA test can be claimed without the server configuration and gated application being ready.
