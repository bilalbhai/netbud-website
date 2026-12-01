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

## 1 December — approved production credential connection completed

Under the owner's explicit credential-transfer approval, copied only the production project's existing publishable key and compatible service-role credential through the authorised Supabase/Cloudflare browser sessions. Independently checked the server credential's role/project claims before transfer. Saved `SUPABASE_SERVICE_ROLE_KEY` and a newly CSPRNG-generated **256-bit** `RATE_LIMIT_HMAC_SECRET` as **Secret**, publishable key as Text. Verified two encrypted entries, the expected binding names and no unsaved changes. Cleared the clipboard and transient credential variables; no private value was printed, written to a file, committed or added to the public bundle. The current server adapter uses the legacy JWT credential; migration to modern server API keys is required before the provider's announced retirement, not a reason to expose or repurpose staging keys.

Implemented a separate, explicitly gated production Auth setup page, resolving the bootstrap dependency where dashboard activation required MFA to be verified before the enrolment UI could be served. It serves only public Auth configuration and login/MFA assets; it grants no role and exposes no order/admin data. After successful verification it signs out the setup session. The normal admin, guest, payment, upload and mail gates remain off. Setup can be removed by disabling `PRODUCTION_AUTH_SETUP_APPROVED` and deploying the reviewed build; no DB or financial rollback is needed.

Tests executed: **7 production boundary/setup tests + 23 integration/staff-auth tests passed**. Added and reran canonical setup-path coverage after the first hosted test revealed `/admin/setup` was absent from the exact asset allowlist (Cloudflare canonicalises directory URLs). Corrected only that path and redeployed. No further feature gate was relaxed. The prior full-suite 262-test result remains separate; the complete suite was not rerun for this focused change.

Deployed commit `c7b74d6` in `4b8978d5-ce8e-4bc7-9d88-4556308f3a5f`, then the tested canonical-path correction `d89d2e3`, using a **192-file** allowlisted artifact. Final ZIP `.cache/netbud-production-auth-canonical-20261201.zip`, SHA-256 `4a6fa4b49c782d36e808709da43c7cf623c45052921708b26d3f8a53da9fd437`. This deploys only to `netbud-production.pages.dev`, not the live custom domain. Final deployment verified after refreshing Cloudflare metadata: `d0bd3e83-23c7-4049-833c-f6b4ed59d99e`, current primary `https://netbud-production.pages.dev`.

Actual hosted verification:

- `/api/production/readiness`: **200**, `ready=true`, version `production-setup-20261201`. Real Worker-to-production-database RPC succeeded using the installed encrypted credential. Only hashed rate counters are written; no synthetic customer/order/payment rows were created.
- Eleven sequential readiness requests: **ten 200, then 429**. Global budget is additionally bounded at 1,000/day. Provider failures return fixed non-sensitive errors.
- Supabase `/auth/v1/settings` with the production publishable key: **200**, `disable_signup=true`.
- Anonymous production catalogue RPC: **401**, PostgreSQL privilege code **42501**; no private catalogue data disclosed.
- `/admin/setup/`: **200/no-store**; bare path and `index.html` redirect **308** to that URL; setup JS/CSS **200**. No analytics is loaded on setup.
- `/admin/`, `/checkout/`, private backend source: **404**. Closed `/api/admin/overview` and Stripe webhook: **503**. This is not an authenticated admin test or a live payment test.

Owner MFA enrolment remains private and owner-controlled at `https://netbud-production.pages.dev/admin/setup/`. Owner-role binding is verified but full hosted login/MFA/logout/revocation/recovery is not yet claimed. The remaining integration, live Stripe, email, upload, tax and recovery blockers above still apply. No changes to PACES, DNS, existing FormSubmit, live marketing or financial records.

## Confirmed MFA resumption defect and deployed correction

Read-only production inspection found the same confirmed, password-set, active owner identity, successful password sign-in at `2026-12-01T02:36:32Z`, and one **unverified** TOTP factor. Auth logs showed 12 successful password requests, two earlier invalid-credential responses, one `422 mfa_verification_failed`, and eleven `422 mfa_factor_name_conflict` responses. No password hash, session token, TOTP secret or code was queried. The page selected only verified factors; every fresh login tried enrolling another `NetBud staff` factor while the original pending factor still existed. This caused the repeated name conflict after successful password authentication.

Commit `bcc0691` resumes the single existing unverified TOTP factor, prefers a verified factor when present, refuses ambiguous multiple pending factors without changing them, and permits a fresh-code challenge after verification failure without re-enrolling or resetting the password. Provider error bodies remain hidden. **11 focused staff-auth/setup tests passed**, including both regression cases. Deployed the 192-file allowlisted build and independently verified the hosted staff-auth script matches the tested artifact byte-for-byte (SHA-256 `86fdd19c61e01827cafff85e35888701fad03f33a05edc1db3be51861476a314`). ZIP SHA-256 `05c955507af49398dfa7c4a43989e7726c7ca9a40c170c07a2bbf4f545291833`. Hosted setup 200; customer checkout 404; disabled Stripe route 503. No account/factor/password/security setting or financial record was changed. Genuine owner MFA verification still requires the owner to submit a current code from the existing authenticator; no successful verification is claimed yet.

## Explicitly approved unverified-factor replacement

The owner subsequently approved removing only pending factor `9d058158-0be5-4e48-81a2-feff48f41c3b`. Rechecked it belonged to the confirmed production owner, remained TOTP/unverified and had no recovery-code set. An atomic guarded transaction removed exactly that row (its linked challenges cascade by the existing Auth foreign key), appended one private `pending_mfa_reset` audit, and verified zero remaining factors and an unchanged active owner role. No password/account/permissions or other security setting was changed. This removal did not assert that a phone-clock or secret mismatch had been conclusively distinguished.

Added a private QR image to the setup page in commit `52b19e1`. The QR is Supabase's fresh enrolment SVG, rendered as an inert local data image with bounded size, no external href/src, scripts, entities or foreignObject. No third-party QR generator is used. Its setup key/QR/code are cleared on successful verification or session clear. Data images are permitted only for the exact setup path's image CSP; script and frame protections remain intact. **13 focused tests passed**, including safe rendering, rejection of unsafe SVG and clearing after verification. Deployed the 192-file production-preview build; ZIP SHA-256 `fd2f8cca492fbb683d39d3fd81ecfd4d146472719279b9580d29e871943ab97f`.

Fresh factor/QR creation requires the owner's private password login; neither a replacement factor nor successful TOTP verification is claimed before that owner-controlled step. Customer ordering and live payments remain disabled. Do not reuse the old authenticator entry for the replacement.

## QR format correction and authenticated fallback

The next owner attempt created a new unverified factor, `185d258b-a2b7-4e63-a45b-32b7c61a094d`, but failed before displaying its setup material. Confirmed the rendering defect against the production Auth version's official source: Supabase Auth v2.199.0 uses SVGo, whose SVG output begins with an XML declaration and generator comment; the frontend required `<svg` as the first non-whitespace characters. This rejects that format before an image is assigned, rather than reporting a CSP load error. No secret response was copied into diagnostic logs.

Commit `e95f8ab` strips only a bounded inert leading XML declaration/comments, retains rejection of entities, other processing instructions, scripts, foreignObject and resource references, and keeps the same inert local image/CSP containment. The manual setup key is now placed into the password-authenticated page before QR handling. Rejected/missing QR output no longer throws away the authenticated enrolment session or manual fallback. No persistence or external QR service was added. `14` focused tests passed, including the actual SVGo prolog format and hostile SVG cases. An isolated Chrome test with synthetic enrolment data confirmed successful image decoding and visible authenticated fallback at 375/430/768/1024/1440px; no real provider request, login or factor creation was made by those tests. The bundled headless Chromium executable was unavailable, so the successful run used installed Chrome with an isolated temporary profile.

Deployed the 192-file build to the production preview; ZIP SHA-256 `1e8a865f13bc2fda048602a0ff814422c1568b015486e61eb695ea8bf9f0e6ca`. Hosted script returned 200 and matched the tested artifact exactly, with prolog handling and authenticated fallback present. The previously failed page had already cleared its one-time enrolment response, so the supported UI cannot recover that existing pending factor's QR/key. **No additional factor was removed or replaced.** Further replacement of the new pending factor requires explicit owner approval; do not tell the owner to submit codes against an enrolment they were unable to scan. Genuine end-to-end MFA verification remains incomplete. No password/role/security setting/payment/customer gate changed in this correction.

The owner subsequently explicitly approved replacement of pending factor `185d258b-a2b7-4e63-a45b-32b7c61a094d` only. Independently rechecked production project identity, factor ownership/type/unverified status and active owner role. An atomic state-checked transaction removed precisely that factor, refused unexpected recovery-code data and recorded the approval in a private audit entry. Post-check: the approved factor is absent, zero owner factors remain, active owner role unchanged. Rechecked deployed script byte-for-byte against the corrected artifact (200/match) and setup page (200). No deployment or additional account/security change was needed. Fresh QR/key creation and code verification now await the owner's private authenticated interaction; do not claim MFA is verified until independently observed in Supabase.


## 1 December — owner-requested switch to email sign-in

Stopped loading or starting the Google Authenticator enrolment module on the production setup page. No factor was deleted, no password reset, no role change or application-schema migration was performed. Read-only hosted inspection confirms the existing production owner remains confirmed/password-set and active; the new pending factor `a84f1251-098c-4ae1-b9a9-37a922951445` remains unverified and untouched.

Prepared six-digit Supabase email OTP for that existing identity only: `create_user:false`, fixed approved recipient, exact UUID verification, same-origin JSON POST/CSRF checks, bounded request bodies, keyed hashed email/network limits plus global limits, five verification attempts per five minutes, and no raw provider errors/codes/tokens in responses or logs. Successful verification creates a 15-minute encrypted Secure/HttpOnly/SameSite=Strict cookie. No refresh token is persisted or returned. Session reads check the existing server-only staff-session RPC and live Auth user; logout revokes the local Auth session. The cookie is separate from privileged staff authentication and cannot bypass AAL2 or payment freshness checks.

Actual production Auth dashboard: email OTP was already enabled, but configured for **8 digits / 3600 seconds**. Saved the requested **6 digits / 300 seconds**, reopened the provider panel and independently confirmed both persisted. Signup, anonymous login and manual linking remain off; password and account unchanged. Note: Supabase's email OTP expiry also applies to email confirmation/recovery links; these now expire after five minutes. No code requested yet.

**Confirmed external blocker:** production custom SMTP is disabled; email template editing is locked until SMTP is configured. Supabase's default mailer is restricted to organisation members, best-effort and two messages/hour, so it cannot be presented as reliable production email. Resend currently presents its sign-in page rather than an authorised account. No verified sender, SMTP credential or actual inbox delivery is claimed. `PRODUCTION_EMAIL_LOGIN_APPROVED` defaults false and must remain false until SMTP, the Magic Link template containing `{{ .Token }}`, delivery and six-digit verification are genuinely tested. This is explicitly disclosed by the page; a provider acceptance response is not called delivered.

Supabase email OTP is AAL1. Sensitive owner/payment endpoints still require AAL2 and remain disabled. Phone MFA is supported but is a paid Advanced MFA feature (official documentation currently quotes US$75/month for the first project, plus the required plan/provider costs). No upgrade, phone enrolment, SMS sender, permission reduction or additional factor removal is authorised/performed here. A separate approval and reviewed phone AMR/freshness integration would be needed before using that alternative.

Executed local tests: 25 focused email/Auth/setup checks passed; synthetic Chrome email-login tests passed at 375/430/768/1024/1440px, including request cooldown, wrong-code retry, AAL1-only state, no local/session storage, sign-out and no overflow. Unconfigured email is disabled. No real mail/provider request in automated tests. Existing website checks **101** and growth checks **428** passed. Full backend result and deployment verification recorded below when complete. The initial browser test hit the execution network sandbox; the successful rerun used an authorised isolated local Chrome process. No browser safety warning was bypassed.

References: https://supabase.com/docs/guides/auth/auth-email-passwordless ; https://supabase.com/docs/guides/auth/auth-smtp ; https://supabase.com/docs/guides/auth/auth-mfa ; https://supabase.com/docs/guides/auth/auth-mfa/phone .
