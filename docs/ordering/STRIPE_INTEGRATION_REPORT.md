# Stripe migration — 30 November 2026

Stripe is NetBud's sole active payment provider in the new development build. **One genuine A$39 Stripe TEST payment succeeded. Production payments remain disabled.**

## Staging deployment completed — 30 November 2026

After the owner completed Cloudflare sign-in and MFA, the reviewed 192-file ZIP from commit `5367828` was uploaded and deployed once through the existing `netbud-staging` dashboard. Cloudflare reported success at **12:11PM, November 30, 2026**. Deployment: `aee150a3-f803-40b6-8b06-928d9b034678`; URL: `https://aee150a3.netbud-staging.pages.dev`. Primary URL: `https://netbud-staging.pages.dev`. The prior deployment was `e8671c46-2280-41be-b6ae-be8daedf28ab`. Cloudflare lists 190 static assets plus the bundled Worker/routing configuration, matching the reviewed 192 files. The unique hostname's API remains deliberately excluded by `APP_ORIGIN`; use the primary hostname for API checks.

The saved Production environment **of the staging project** now has `PAYMENT_PROVIDER=stripe`, `STRIPE_TEST_APPROVED=true`, `STRIPE_WEBHOOK_APPROVED=false`, `STRIPE_LIVE_APPROVED=false`. Public guest ordering remains false, `PAYMENTS_MODE=disabled`, and existing mail/upload/scheduler gates remain false. All existing secrets and variables were preserved. No changes to `netbud.com.au`, DNS, Supabase or Revolut subscriptions were made during deployment.

Actual hosted verification:

| Request | Result |
| --- | --- |
| `/admin/payments/`, `/payment/success/`, `/payment/cancel/` | HTTP 200, Stripe pages |
| `/admin/payments.js` | HTTP 200; exact SHA-256 matches uploaded file: `96854579f56835c5ff42e7f4ed790fe741803bdf603e6bedc743d21cd3eedfe1` |
| `GET /api/stripe/events` | HTTP 405, `method_not_allowed`, `X-NetBud-Payment-Version: stripe-test-20261130` |
| Unauthenticated `POST /api/admin/stripe/status` and `/checkout` | HTTP 401, `authentication_required`, same Stripe runtime version |
| `POST /api/stripe/events` with an invalid synthetic signature | HTTP 404, `stripe_webhook_disabled`, correctly closed until secrets are installed |
| `/api/revolut/events` | HTTP 410, `payment_provider_retired` |
| `/backend/review/019_stripe_test.sql`, `/_worker.js` | HTTP 404, private source inaccessible |

Created and confirmed exactly one Stripe **TEST** snapshot webhook endpoint: `we_1UhJ9BR4E3M4cf9j1Jq81Lsn`, URL `https://netbud-staging.pages.dev/api/stripe/events`, API version `2026-11-18.endive`, 12 lifecycle events listed below, `livemode=false`. Its signing secret was issued but was not printed, committed, or put in chat. No new payment or refund was created.

**Signed webhook verification is still BLOCKED:** direct inspection of the Cloudflare configuration confirms both `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` are absent. Stripe connector authorisation does not supply a server runtime key. The owner must enter the sandbox restricted key and this endpoint's signing secret directly into Cloudflare's encrypted Secret fields; never send them in chat. Keep the webhook flag false until both are saved, then activate it and redeploy the same reviewed artifact before resending the existing completion event. No duplicate test payment is needed.

Post-deployment read-only database check: existing Stripe attempt remains paid, exactly one test event/receipt, two historical Revolut intents, zero real payments and zero received revenue. Genuine signed delivery and authenticated Worker-to-Stripe reads remain unverified; the earlier successful test used the authorised Stripe connector.

## Actual hosted results

- Connected isolated `NetBud sandbox`, account `acct_1UffRZR4E3M4cf9j`, `livemode=false`; authenticated balance, Checkout, PaymentIntent, event and refund reads succeeded.
- Reused the existing accepted, synthetic pickup order `a40d46d7-c5a1-4db9-8289-2756f9dbaddb`. Server-derived total: AUD 3900 minor units. No extra NetBud order was created.
- Created exactly one Stripe test attempt: `9a08309f-2a71-480b-9682-8a6d178db755`.
- Created exactly one Stripe Checkout Session: `cs_test_a0hIOEwjWDXD06hCrMbayecBtB7MbMThGyIbzx8XDNBjO9n93ROdSE1MEc`.
- Browser test using Stripe's official insufficient-funds card produced the expected decline. Replaced it with the official 4242 test card in the **same session**; no saved Link account or payment method was requested.
- Canonical Stripe reads confirm session `complete`, payment status `paid`, currency `aud`, total `3900`, `livemode=false`; PaymentIntent `pi_3UhImYR4E3M4cf9j17Kmsuta` is `succeeded`, amount received `3900`, with matching NetBud metadata. Complete refund list: zero.
- Stripe generated genuine completion event `evt_1UhImxR4E3M4cf9jQzvLGJdw`.
- Controlled staging reconciliation used the authenticated Stripe API results and that genuine event. First call recorded success; replay returned `duplicate:true`. Hosted database has one Stripe attempt, one event and one immutable test receipt.
- **This was connector-orchestrated reconciliation, not a delivered/signed webhook.** The subsequently registered TEST endpoint is documented above; genuine delivery is not yet verified. Signature verification is tested locally only.
- Real payments: zero. Received business revenue: zero. Fulfilment: pending. Both historical Revolut intents remain present.
- Initial Stripe return navigation reached `/payment/success/`, which returned 404 on the old staging build. The deployed replacement now serves both success/cancellation pages with HTTP 200.

## Approved staging database changes

Only project `pzorzppbxgqespexuers`, independently verified as healthy `netbud-staging`, was changed. Existing migrations were not rerun.

| SQL | SHA-256 | Outcome |
| --- | --- | --- |
| `backend/review/retire-revolut-creation.sql` | `7579cc17fec230890223152cbf87dc6f23dab7d7f573651c2b720b391c0af5c9` | Applied once; new/replayed Revolut reservations reject before provider creation. History/reconciliation retained. |
| `backend/review/019_stripe_test.sql` | `ef56ffa2e5e1f4834eef751d3a35f761dc2d98e5613116e7bf3e479da0e56654` | Exact owner-approved SQL applied once. Three private TEST ledger tables and service-role RPC. |
| `backend/review/020_stripe_hosted_url.sql` | `b812865b219f72b19225145645ec57d8ddbb85ef950abca967c6d81fe9e8c9a1` | Exact separately approved correction applied once after Stripe actually returned `/g/pay/`. |

Hosted checks: all three Stripe tables have RLS; neither `anon` nor `authenticated` has SELECT or RPC execution; service role alone has RPC execution; function search path is empty. Actual anonymous SELECT and authenticated RPC attempts received PostgreSQL permission denial. Security advisors show 46 INFO notices for deliberately deny-default private tables and the existing leaked-password-protection WARN; no new unsafe-function warning. [Supabase password-protection guidance](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

## Implementation

- Stripe-hosted Checkout only; fixed API origin, pinned API version `2026-11-18.endive`, native Workers fetch binding, manual redirect handling, bounded requests/timeouts and sanitised errors.
- Follow-up review against the installed Stripe best-practices skill added a stable `integration_identifier` with an eight-letter random suffix for future sessions. The existing completed test session was not recreated or changed. Nine affected tests and native workerd passed again.
- Prices, shipping, accepted quote deposits and outstanding balances derive from trusted database records. Browser amounts are rejected. Test funds never enter real revenue or enable production.
- Order row locking, request-key/hash checks, active-session reuse and stable Stripe idempotency keys prevent duplicate creation. Ambiguous outcomes stay locked. No automatic payment retry.
- Owner recent TOTP MFA and live-session checks; customer path requires the existing verified email session and CSRF. Guest ordering remains disabled.
- Raw-body HMAC-SHA256 webhook verification, five-minute timestamp tolerance, two-secret rotation, event deduplication and canonical Checkout/PaymentIntent/refund retrieval. Signed unknown events are acknowledged without financial effects. Arrival timestamps do not override canonical financial state.
- Payment success requires a matching independently succeeded PaymentIntent and exact amount/currency/mode/metadata. Browser redirects never confirm payment.
- Pending, failure, expiry and bounded monotonic refunds are supported; chargeback/dispute automation is not activated. No refund was issued during testing.
- Existing Revolut API paths return 410 in the replacement build; its creation code is not bundled. Existing database/history and the 26 subscriptions were not deleted or changed. The old deployed UI remains until deployment.

## Tests actually executed

| Test | Result / scope |
| --- | --- |
| Full backend `node --test --test-concurrency=1 backend/test/*.test.mjs` | **257 passed, zero failed**, with loopback permission; providers/Auth mocked except the separately described hosted checks. |
| Forms / hero / motion scripts | **68 + 18 + 15 = 101 passed**, no real enquiry sent. |
| Growth static audit | **428 passed**. Public marketing files were not changed. |
| Stripe owner/guest/success/cancel browser suite | Passed at **375, 430, 768, 1024, 1440px**, provider/Auth mocked; no overflow or browser errors. |
| Analytics browser suite | **68 assertions passed** at all five widths; Google/FormSubmit/API mocked. |
| Native Cloudflare workerd | Passed native bound fetch, one synthetic create, AUD39, real runtime URL validation and canonical retrieval. Upstream mocked; no external request. |
| Real Stripe TEST hosted Checkout | Decline and subsequent success on the same session verified through actual UI and authenticated Stripe API. |
| Real Supabase permissions / reconciliation / duplicate isolation | Passed, as described above. |
| Genuine Stripe signed HTTP delivery to Cloudflare | **BLOCKED / not tested**. Worker is deployed; both encrypted Stripe secrets remain absent. |
| Live payment / production ordering | **Disabled / not tested**. No real charge made. |

The initial full run exposed four loopback permission failures and two obsolete assertions (retired Revolut diagnostics and analytics gates after the marketing merge). Tests were corrected to reflect the actual safe configuration; the complete rerun passed. No production analytics flags were enabled to satisfy a test.

Final conservative handling of HTTP 400/idempotency conflict 409 and intermediary timeout 408 keeps the existing attempt locked instead of permitting a second session. After that change, all nine affected transport/handler/database/artifact tests and the native workerd test passed again.

## Tax and live readiness

Stripe Tax is active in the sandbox but has no registrations. A genuine TEST tax calculation for AU/NSW/2150 returned `amount_total=3900`, inclusive tax `0`, **`taxability_reason=not_collecting`**. Stripe Tax collects no tax in a country/state until a registration is added. Checkout uses automatic tax and inclusive prices, so the advertised A$39 test total is preserved. This does not verify production GST obligations or mixed product/service classifications. [Next steps: Stripe Tax setup](https://docs.stripe.com/tax/set-up).

Read-only live account inspection showed charges enabled, payouts disabled and identity verification requirements outstanding. No live account configuration was changed. Final trading identity, tax handling and the live Checkout/refund/recovery workflow remain launch gates.

## Deployment and remaining access

The prepared artifact has **192 allowlisted files**, including `_worker.js`, `_routes.json` and two new return pages; diagnostics are off. SQL, fixtures, internal docs, backups, local authorisation code and secrets are excluded. The artifact contains the compiled server application, which Cloudflare executes and which the Worker denies as a public download.

Verified ZIP: `C:\Users\mdbil\Documents\ChatGPT\My Own Website\.cache\netbud-stripe-staging-20261130.zip`.

ZIP SHA-256: `bc0bdc2653becedaa54f3dcdd569a25416e6e6eae747707733dd6d5a1f657586`.

Worker SHA-256: `b58cce2d99f58510441ac20bb062e61e424bb156c8badadb4d35364fbc56cec9`.

Every ZIP member was compared with the allowlist and its SHA-256; 192 files matched. Only the contents of `public/` are inside the ZIP. This artifact is a fallback, not a request to upload before server credentials and gates are ready.

No Cloudflare API token or cached Wrangler login was needed: the owner-authenticated dashboard was used for the staging deployment above. Stripe OAuth access does not provide a server API key for the Worker. **No production release was performed.**

Required staging configuration, using Cloudflare's existing server-side secret store:

| Name | Type / value |
| --- | --- |
| `PAYMENT_PROVIDER` | Text `stripe` |
| `STRIPE_TEST_APPROVED` | Text `true`, staging only |
| `STRIPE_WEBHOOK_APPROVED` | Text `true` after endpoint secret is installed |
| `STRIPE_LIVE_APPROVED` | Text `false` |
| `STRIPE_SECRET_KEY` | Encrypted **NetBud sandbox** restricted TEST key preferred (`rk_test_`), scoped to required Checkout creation and canonical payment/refund reads; never a live key |
| `STRIPE_WEBHOOK_SECRET` | Encrypted signing secret for the exact TEST endpoint |
| `STRIPE_WEBHOOK_PREVIOUS_SECRET` / `STRIPE_WEBHOOK_PREVIOUS_UNTIL` | Optional bounded rotation only |

Retain existing Supabase Auth/server secrets, `ENVIRONMENT=staging`, HTTPS `APP_ORIGIN`, admin approval and rate-limit HMAC. Keep public guest ordering, real payments, mail, uploads and scheduler disabled. Do not upload `wrangler.json` or automatically apply its default false variables over the configured account.

The registered Stripe TEST **snapshot** endpoint at `https://netbud-staging.pages.dev/api/stripe/events` uses version `2026-11-18.endive` and these events:

`checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `payment_intent.succeeded`, `payment_intent.payment_failed`, `payment_intent.processing`, `payment_intent.canceled`, `charge.refunded`, `refund.created`, `refund.updated`, `refund.failed`.

Store its signing secret privately. Verify GET callback 405, unauthenticated owner POST 401, invalid signature 401, genuine delivered signature, canonical reconciliation and duplicate delivery. The existing completed Stripe event can be resent after registration to test delivery/deduplication; do not create another charge merely to test the endpoint.

Production `netbud.com.au` is still GitHub Pages and cannot execute this backend. A reviewed server hosting arrangement preserving the domain/email is required; do not merge private backend source into the Pages root. Production adapter/ledger, live credentials, email OTP/Turnstile, recovery, tax and real hosted security tests remain incomplete. New code deliberately refuses live keys and live orders.

## Rollback

Keep the current verified staging deployment identifier before a future upload. If staging fails, disable only the new Stripe staging activation flags and roll back to that captured artifact; leave Revolut creation retired. Do not reset/drop tables, delete payment history or rerun migrations. Preserve the completed Stripe TEST receipt. Do not restore a build that creates new Revolut payments. Production marketing was not changed by this migration.

## Files changed

`backend/src/stripe.mjs`, `integration.mjs`, `repository.mjs`; `backend/build.mjs`; staging/production config examples and `.env.example`; payment/owner payment HTML and JS; review SQL retirement/019/020 and native workerd test; Stripe unit, ledger, handler/database, frontend, browser and URL tests; retired-provider artifact/UI/diagnostic expectations; analytics safety-gate regression; this report and the full-launch report. Unrelated local authorisation work was left unstaged.

Official references: [Checkout API](https://docs.stripe.com/api/checkout/sessions/create), [API versioning](https://docs.stripe.com/api/versioning), [webhooks](https://docs.stripe.com/webhooks), [fulfilment](https://docs.stripe.com/checkout/fulfillment), [test cards](https://docs.stripe.com/testing?testing-method=card-numbers).

## Current launch verification checkpoint

### Final post-rotation verification — successful

After the owner corrected the current endpoint signing secret, redeployed the same reviewed artifact to **`04e09b12-27a5-4863-b79f-aa3ff389781c`** on `netbud-staging`. Cloudflare reported success and the primary deployment list showed that ID. No other variable or secret was changed by Codex. The owner performed secret expiry/replacement privately; no new secret was read or exposed by Codex.

Official sandbox CLI resent **only** `evt_1UhImxR4E3M4cf9jQzvLGJdw`. Stripe's actual latest delivery **`wc_1UhKgpR4E3M4cf9jGisylO8h`** records **30 November 2026 02:51:39 UTC / 13:51:39 Sydney**, **HTTP 200**, **Delivered / Recovered**, `{"received":true}`. This is **after** the owner-reported rotation and supersedes the preceding 401. Final hosted DB read confirms paid TEST attempt, **exactly one TEST receipt and one event**, **zero real payments**, two preserved Revolut intents. No additional payment, Checkout Session or receipt was created. The old-secret rejection was not separately probed because its value was not retained; owner confirmation plus successful current-signature delivery is the recorded rotation evidence.

Final staging rejection tests again passed: callback GET405, forged signature401, unauthenticated owner checkout401, public intake404 and private source404. Earlier in the same window, 259 backend tests, 101 website checks, 428 growth checks, five-width Stripe UI and 68 analytics browser assertions passed. No implementation changed after those tests; only owner-saved bindings were deployed.

**Production outcome:** existing verified marketing/enquiry website remains live at `netbud.com.au` on commit `2dcb001b8529e4844d4ae79b44d2e64314df7256`. No new production release occurred in this window because no additional backend feature met its release gates. Ordering and real payments remain disabled. Specific remaining blockers: live Stripe identity-document requirement/payout restriction; backend entry/integration and ledger are implemented for staging/TEST only; approved artifact-only production server/domain integration and isolated production secrets/database are incomplete; real OTP/email/bot protection, hosted restoration and tax/trading checks are not verified. The genuine sandbox success is not evidence of production readiness. PR #8 was not merged, backend files were not published to GitHub Pages, and PACES/DNS/email routing were untouched.

### Post-rotation replay — current blocker

The owner reported completing signing-secret rotation/entry. Redeployed the exact same reviewed artifact as **`ba153e6b-e340-4f61-9700-8c35f8ac7ce4`**; Cloudflare confirmed success. Resent only the existing event once through sandbox CLI. Stripe recorded **30 November 2026 02:45:21 UTC / 13:45:21 Sydney**, response **401 `{"error":"invalid_webhook"}`**. No additional replay or payment creation was attempted after observing this failure.

The previously confirmed 13:28:55 delivery was 200 before rotation. With the same application artifact and payload, the current failure is the signature boundary: Cloudflare's active signing-secret value does not verify Stripe's current signed callback. Its format is accepted (otherwise the handler returns a configuration error). This does not prove whether an old value, a different endpoint's secret or a mistyped value was saved. Do not guess or weaken signature checks. The smallest correction is owner-controlled entry of this exact sandbox endpoint's **current** signing secret into only encrypted staging `STRIPE_WEBHOOK_SECRET`, followed by the same artifact redeploy and existing-event replay. No API-key change or further rotation is required to fix a copy mismatch. Current post-rotation signed delivery is **NOT verified**; the earlier successful delivery remains historical evidence.

### Corrected-key successful hosted reconciliation — 30-minute execution window

Window started **30 November 2026 13:27:20 Sydney**, deadline **13:57:20**. The owner confirmed correcting the encrypted staging API key. Redeployed the same reviewed 192-file artifact to **`868203b1-c763-40e6-a912-c104f51df10b`**, without changing other settings or credentials. Cloudflare confirmed success. Resent only the existing event through the official sandbox CLI.

**Genuine signed HTTP delivery and canonical reconciliation passed:** Stripe's destination records **30 November 2026 02:28:55 UTC / 13:28:55 Sydney**, HTTP **200**, **Delivered / Recovered**, response `{"received":true}` for `evt_1UhImxR4E3M4cf9jQzvLGJdw`. This replaces the earlier 404 failure. Fresh hosted DB read: the existing attempt remains paid, exactly **one TEST event and one TEST receipt**, **zero real payments**, two preserved Revolut intents. The callback did not create another receipt or charge. The previous signing secret is still in use for this checkpoint; post-rotation final verification remains pending.

Executed in this window:

- **259 backend tests passed, zero failures**, including ledger, OTP/isolation, authentication, artefact/private-source and encrypted fresh-engine recovery checks. The initial restricted run had four loopback permission errors (255/259 passed); the full authorised rerun passed 259/259. No security check was disabled to satisfy it.
- **101 website checks** and **428 growth checks** passed.
- Stripe owner/guest/return-page browser regressions passed at **375, 430, 768, 1024 and 1440px**, with external requests blocked. Analytics browser tests passed **68 assertions** at those widths using mocked Google/FormSubmit/API calls. Initial browser invocation lacked its module path; reruns used the bundled Playwright runtime and passed.
- Actual production read-only check: **31 pages, 47 assets, five exact marketing candidate hashes**, HTTPS/www and **eight excluded private/ordering routes** passed; zero enquiries sent. Existing production commit remains `2dcb001b8529e4844d4ae79b44d2e64314df7256`; no new production release is claimed.
- Actual corrected-key staging rejection tests: webhook GET405, invalid signature401, same-origin unauthenticated checkout401, public ordering404, private source404.
- Actual Supabase permissions: **46/46 private tables RLS-enabled**, anon/authenticated lack private-schema usage and Stripe RPC execute; service_role retains execute. Security advisor reports 46 expected INFO deny-default/no-policy notices and one existing leaked-password protection WARN ([provider guidance](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection)); no grants were loosened.

Remaining release gates are factual, not a flags-only deployment task: live Stripe read still reports `requirements.past_due`, identity-document due and payouts disabled; current backend entry/integration and Stripe ledger explicitly support staging/TEST only; production backend hosting, live ledger/credentials, real email OTP/bot protection, hosted recovery and tax checks are not verified. Public ordering/live payments remain off. The existing working marketing/enquiry website remains deployed, with no safe new public feature pending publication. No wholesale PR merge was attempted.

**Signing-secret rotation is not yet completed.** Official connector search exposed no supported rotation operation. The sandbox dashboard's existing endpoint **Roll secret** dialog is prepared without confirming it or revealing a new secret. Browser credential-change rules require owner-controlled confirmation and secure entry of the new value into encrypted staging `STRIPE_WEBHOOK_SECRET`. Once saved, redeploy this same artifact and resend the same event; no replacement charge or endpoint is necessary. Expire the exposed old secret immediately for staging, keep subscriptions unchanged and do not copy the exposed secret into previous-secret configuration. No new credential belongs in chat, logs or GitHub.

### Confirmed credential root cause — diagnostic deployment

Owner-approved `6126e16` was deployed to **netbud-staging only** as **`1acf4ce0-52b7-42fb-82ba-565055261a4f`**, Cloudflare status success, **30 November 2026 13:14 Sydney**. Upload contained 192 reviewed files (190 static assets plus Worker/routing). No environment variable or secret was changed. Preceding successful deployment available for rollback: `23cdd976-96c1-4888-a204-e7fd511293fe`. First unsubmitted file selection was empty due to native path handling; it was cleared before any deployment, then the verified ZIP uploaded correctly using a forward-slash absolute path. Save/deploy was submitted once after 192/192 files completed.

Resent the same genuine event once with the authorised sandbox CLI. Stripe recorded the callback at **02:15:33 UTC / 13:15:33 Sydney**. Sanitised deployed response:

```json
{"error":"stripe_request_rejected","provider_http_status":404,"provider_operation":"retrieve_checkout","provider_code":"resource_missing","provider_request_id":"req_T593r8okjszQIB"}
```

Exact failing operation: `GET https://api.stripe.com/v1/checkout/sessions/cs_test_a0hIOEwjWDXD06hCrMbayecBtB7MbMThGyIbzx8XDNBjO9n93ROdSE1MEc`.

**Confirmed root cause, no longer a hypothesis:** request `req_T593r8okjszQIB` does not exist in NetBud sandbox `acct_1UffRZR4E3M4cf9j`, but its exact request log was retrieved read-only under NetBud shared test mode **`acct_1Uh6iOJKlTLBGseb`**. That log shows HTTP 404 `resource_missing`, `invalid_request_error`, and "No such checkout.session" for the bound session. Cloudflare is therefore using a valid TEST credential for the wrong Stripe account/environment. The separate sandbox CLI can retrieve the session successfully. The webhook signing secret is correct: its genuine signature passed before this provider read failed.

**Smallest correction:** replace only encrypted Cloudflare staging `STRIPE_SECRET_KEY` with a key belonging to **NetBud sandbox / acct_1UffRZR4E3M4cf9j**, then redeploy the same verified artifact to load the new secret and resend the existing event. Keep `STRIPE_WEBHOOK_SECRET`, subscriptions, all database records and production flags unchanged. Do not add a Stripe-Account header to try to make a different account's key work. Owner-controlled credential entry is required; no key was revealed, copied or changed by this investigation.

Post-deployment actual HTTP checks passed: callback GET 405; bad signature POST 401; same-origin unauthenticated checkout POST 401; private source 404. Fresh DB reads: paid attempt, one event, one TEST receipt, zero real payments, two preserved Revolut intents. Successful webhook reconciliation remains blocked until the credential correction. No additional charge, financial write, Supabase change, production deployment or PACES change occurred.

### Official CLI resend — subsequent verified result

Installed official Stripe CLI **1.55.15** in ignored `.cache/`, verifying the downloaded Windows ZIP against the official SHA-256 manifest: `ddfd4733b4d9ee8e822b4db2785623d2236c6426fcaa601320d7e9cbc7e877ff`. The owner authorised the official browser pairing. `whoami --format json` confirmed only **NetBud sandbox / acct_1UffRZR4E3M4cf9j / test**. Credentials stay in an ignored local CLI configuration; none were copied into code, reports or public artifacts.

Executed the authorised existing-event resend once through the real CLI (exit 0), targeting `evt_1UhImxR4E3M4cf9jQzvLGJdw` and `we_1UhJ9BR4E3M4cf9j1Jq81Lsn`. No new charge or Checkout Session was created. Stripe's actual Event deliveries page now records delivery failures, including **30 November 2026 02:01:05 UTC** (13:01:05 Sydney), with response **HTTP 502**, `error=stripe_request_rejected`, `provider_http_status=404`.

This proves the genuine callback reached the deployed handler and passed signature verification before failing an authoritative provider read. It does **not** establish successful HTTP delivery/reconciliation. A separate authenticated CLI GET retrieved the exact bound TEST Checkout Session successfully: complete, paid, AUD3900. The saved database session reference matches exactly. The sandbox dashboard's failed-GET request-log search returned no records; account/key-scope mismatch is a possible explanation, not a confirmed diagnosis. The deployed response does not identify which canonical read failed (Session, PaymentIntent or refunds), so no key replacement or account change was performed on an assumption.

Fresh Supabase read remains paid TEST attempt, **one event, one receipt and zero real payments**. No financial mutation or forced success occurred. Successful duplicate acknowledgement through the hosted webhook is still unverified because reconciliation returns 502 first.

Prepared local-only bounded diagnostics: failing operation enum, allowlisted Stripe error code and validated Stripe request ID; never raw provider messages, form values, object IDs or credentials. Regression tests cover each canonical read's 404, no ledger mutation/no creation, malformed and oversized bodies, hostile request IDs and unknown codes. This change requires a new approved staging deployment before it can identify the remaining hosted failure; no diagnostic deployment was performed. Local security/recovery integration checks also ran: **42 passed**, including fresh-engine encrypted recovery, permissions, OTP/session isolation and production-default-off guards. These are local/mock checks, not a hosted recovery rehearsal.

Local diagnostic verification: **33 Stripe tests passed, 0 failed**. Prepared but did not deploy `.cache/netbud-stripe-read-diagnostics.zip`, SHA-256 `ce4eeba0f02b9e47c45da6f479a0e06f9d5f2d0336608f0cbf677432ad8445a1`; all **192 ZIP members** matched their reviewed source hashes. No internal documents, SQL, CLI files, credentials or backups are included. The earlier generic environment diagnostics remain off. Rollback is the previous unchanged staging artifact documented above; no database rollback or financial mutation is needed.

### Earlier pre-CLI checkpoint (superseded by the result above)

30 November 2026: owner sign-in/MFA is now genuinely available in the controlled NetBud sandbox dashboard. The exact registered endpoint was retrieved and confirmed enabled with the existing 12 Stripe subscriptions. Its Event deliveries tab at that time explicitly reported **No event deliveries found**, and its overview reported total 0. The endpoint was registered after the completed payment event, so registration alone did not deliver that older event.

Stripe Workbench advertises `stripe events resend` with positional `event` and `--webhook-endpoint`, but both the run and prefill tools reject the exact documented command as not naming an action on `events`, before execution. The dashboard's Send test events control only offers CLI-generated sample data; it does not provide a resend of this existing payment. The connected Stripe API search exposes no resend operation. This is a concrete delivery-tool blocker, not a new login or missing-key diagnosis. No new event, charge, session or registration was created to work around it.

Fresh hosted checks: webhook GET **405**, invalid-signature POST **401 invalid_webhook**, same-origin unauthenticated owner checkout POST **401 authentication_required**, missing-Origin POST **403 origin_denied**, retired Revolut checkout **410**, private backend source **404**. These validate rejection boundaries, not delivery of a real Stripe signature. Fresh read-only Supabase results remain one paid TEST attempt, one event, one TEST receipt, zero real payments and two preserved Revolut intents.

Executed again: **31 Stripe tests passed, 0 failed** (including local ledger/duplicate/signature tests; provider responses mocked) and **101 website checks passed** (68 forms, 18 hero, 15 motion). No source implementation changed and no deployment was performed in this checkpoint.

Fresh live account read: charges_enabled=true, payouts_enabled=false, disabled_reason=requirements.past_due, verification document due; the account reports verification_failed_keyed_identity. The owner must resolve the identity document requirement directly in Stripe; no document or identity setting was changed. Fresh production HTTP reads: homepage/shop/contact 200 on GitHub.com; checkout and Stripe API 404. Current backend explicitly restricts Stripe to staging pages.dev and TEST records, so enabling production flags alone cannot launch ordering. Required next gates remain genuine signed-event resend, verified production backend/ledger/hosting, live credentials, OTP/email/bot protection, recovery and tax review. Existing marketing/enquiry service is preserved; real customer payments remain disabled.
