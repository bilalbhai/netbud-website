# NetBud customer passwordless authentication — 1 December 2026

## Actual outcome

Implemented and deployed **Supabase-native six-digit email OTP** customer login at `https://netbud-production.pages.dev/account/`. The custom domain remains the existing marketing website. This is not a claim that customer ordering or live payments are enabled.

New customers request a code and Supabase automatically creates their basic Auth identity. Returning customers use the same identity. There is no customer password, reset, social-login, SMS or authenticator UI. Supabase's native email proof is AAL1; no staff or financial permission is granted. Browsing remains public. Checkout preparation requires a verified customer identity, but actual order intake remains gated closed.

## Implemented boundaries

- Separate customer cookie and API; staff identities are denied by database checks, including inactive staff. Owner Auth/account/password/role/factors are unchanged. No MFA enrolment or troubleshooting was performed.
- Supabase `otp` with `create_user:true`, followed by `verify` with `type:email`. Email code length/expiry remain the previously verified **6 / 300 seconds**. Both signup confirmation and returning sign-in templates contain the code, without requiring a link or password setup.
- Native CAPTCHA protection uses the approved free Cloudflare widget **NetBud production email sign-in**, Invisible mode, scoped to `netbud-production.pages.dev` and `netbud.com.au`; pre-clearance is off. Its private key was transferred only to production Supabase's CAPTCHA secret field. Cloudflare receives only the public site key. Temporary private variables and clipboard were cleared.
- Public Auth registration was enabled only under the owner's explicit customer-activation approval, with email confirmation on and anonymous login off. This is Supabase's provider-wide signup setting, not a staff-registration endpoint. Native Auth still supports the existing owner's password; NetBud customer pages collect/store no passwords and provide no password/reset route. Server role tables never trust user metadata.
- Owner email requests now carry the same native bot proof when required; this adds no second factor, no password change, no MFA enrolment and no AAL2 downgrade. The new frontend was deployed before the provider CAPTCHA setting was enabled.
- Request limits: one email per minute, five per email/hour, ten per network/hour, global ninety/day, five code checks per email/five minutes; additional hashed network/global API budgets. Native provider limits/CAPTCHA also protect direct Auth endpoints. Raw email/IP/code/token/provider error bodies are not logged by the NetBud handler.
- Tokens remain inside an encrypted Secure/HttpOnly/SameSite=Strict cookie, never localStorage, sessionStorage or public JSON. Maximum session age **30 days**, limited further by provider session validity. Native refresh-token rotation renews short-lived access tokens without another OTP; database revocation/session/verified-email checks run on every customer access. Cookie envelope keys are purpose/origin separated from owner email cookies.
- Private `customer_accounts` links a verified Auth UUID to an existing contact, or waits until real checkout supplies required contact fields. No dummy contact names or phone numbers are created. Private `customer_auth_sessions` stores token hashes and revocation state, not Auth credentials. Signing out revokes the database capability before the provider logout call, preventing reuse even if the latter fails.
- Orders are paginated (20 per page), ownership-filtered, and project only recorded customer-visible fields. No staff notes, payment evidence, provider identifiers or private file paths. Account routes have no analytics and a no-store policy. New account privacy notice references the Cloudflare Turnstile Privacy Addendum.
- Production checkout server rejects unverified or mismatched email; order creation and contact binding are transactional through a restricted RPC, preserving authoritative price/idempotency rules. Production `/track/` directs customers to native account login. The old eight-digit tracking adapter remains for isolated development/staging only.
- Upload endpoints remain unavailable; no private artwork is disclosed or fabricated. The Stripe adapter remains TEST-only and production payment flags remain disabled.

## Approved migration and actual hosted security

Applied **once**, only to healthy `netbud-production` / `qaydlwohoeumjxbsihcf`, after independently confirming target identity, absence of new objects, production boundary and existing owner role:

`backend/review/022_customer_passwordless.sql`

SHA-256 **3f01d703f48f804da14a9008375d13c001d0879ceeebea17ab2f0041657e4031**.

Two new private RLS tables, two public service-role-only RPCs and one private helper; no existing customer, order, payment, staff role or financial history changed. Hosted checks confirm RLS, browser table denial, browser RPC denial, empty function search paths and active owner unchanged. No earlier migration was rerun.

Supabase security advisor returned two findings; the actionable WARN is existing **leaked password protection disabled**, a paid-plan feature for the preserved owner password. No paid upgrade or password/security change was made. Customers do not enter passwords. See https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection . This does not waive owner AAL2 or launch acceptance.

## Actual deployment

Cloudflare `netbud-production`, deployment **cbe28060-e89d-4f23-9a70-99f867b5aabb**, reviewed **198-file** artifact:

`.cache/netbud-customer-passwordless-20261201.zip`

SHA-256 **78525f413971aba49f90e68bc775586ea2a6b6870568a3294549358e8247134e**.

No SQL, internal reports, backups, fixtures or secrets were uploaded. Build preserves marketing assets from `origin/main`. No PR merge, custom-domain/DNS/MX change, live payment or PACES operation occurred.

Hosted HTTP checks:

| Check | Actual result |
|---|---|
| Customer page, JS, privacy, config | 200 / no-store / no analytics CSP |
| Anonymous session/order lookup | 401 |
| Track page | 308 to `/account/` |
| Cross-origin verify | 403 |
| Invalid native CAPTCHA | rejected; Supabase HTTP400 mentioning CAPTCHA; no Auth identity created |
| NetBud invalid-proof response | 503 fixed `email_delivery_unavailable` (generic safe failure, not a successful send) |
| Admin and checkout pages | 404 |
| Admin overview and Stripe webhook | 503, still disabled |
| Private migration/source | 404 |
| Supabase Auth settings | 200 / public basic registration enabled |

No real customer test email, OTP or account was invented. The earlier owner email delivery and owner-confirmed email sign-in are distinct from customer end-to-end acceptance. A genuine new customer login remains pending a non-staff email controlled by the owner and private code entry. Do not use the owner email as a customer or infer a real customer test from mocks.

## Tests actually executed

- Full backend regression: **300 passed / zero failures**.
- Later focused reruns after checkout/bootstrap/owner bot-proof integration: **45 passed / zero failures**.
- Mocked Chrome customer flow: new login, wrong code, return without a new OTP, logout, no token storage, safe text rendering and no overflow at **375, 430, 768, 1024, 1440px**. No real provider calls in browser automation.
- Six local PostgreSQL migration/permissions tests: separate customers, guessed-ID denial, trusted prices, replay-safe order binding, revoked sessions, email change and logout.
- Existing public website checks **101** and growth checks **428**, zero failures.
- Genuine hosted tests are listed separately above; actual customer OTP expiry/reuse/refresh and real checkout/payment reconciliation are not yet claimed.

## Remaining production gates — no MFA work requested

Customer authentication needs genuine customer-account acceptance using a non-admin owner-controlled inbox. Live order intake still requires business/tax classification, bot/fulfilment checks and hosted recovery acceptance. Existing production catalogue remains inactive and DB intake false. Stripe LIVE needs a reviewed live ledger/adapter (current code is explicitly TEST-only), native customer payment authorisation, verified live account/webhook and financial/recovery acceptance. No real charge is authorised here. Privileged administration/manual financial actions remain AAL2-protected and paused at the owner's direction.

Artwork uploads require validated image decoding/re-encoding, quotas, private-access tests and an actual recovery rehearsal; an empty private bucket is not proof of secure uploads. Transactional order confirmations need their production outbox/provider/webhook/scheduler acceptance, separately from the now verified Supabase SMTP login email. Production backups/recovery remain unverified against a separate authorised restore target; local synthetic restoration tests do not satisfy that gate.

## Rollback and local testing

Disable `CUSTOMER_AUTH_APPROVED` and redeploy the reviewed artifact to close customer routes immediately; restore Supabase public registration to disabled if new registrations must also stop. Keep CAPTCHA on unless an independently reviewed rollback requires otherwise. Existing customer rows/history remain private; do not drop tables or delete identities/financial history as rollback. Existing owner email page supports native bot proof and does not enrol MFA. Never roll back owner permissions or passwords.

Local checks: `node --test backend/test/customer-auth.test.mjs backend/test/customer-db.test.mjs backend/test/owner-email.test.mjs`; browser script `backend/test/customer-browser.mjs` uses the existing Playwright module/isolated installed Chrome and mocked providers. Full regression: `node --test --test-concurrency=1 backend/test/*.test.mjs`.

Additional checkout boundary regression: **3 tests passed** proving ordinary verified customers do not invoke staff MFA, mismatched/unverified email cannot create orders, and browser-supplied prices remain rejected. These run locally with synthetic data; no hosted production order was submitted.
