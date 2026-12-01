# Production acceptance checkpoint — 1 December 2026

**PARTIALLY LIVE — marketing and production-preview customer email login verified. Commercial ordering and LIVE payments remain disabled.**

## Fresh provider evidence

- Production Supabase is `netbud-production`, `qaydlwohoeumjxbsihcf`. Read-only counts: one confirmed non-staff Auth user, one customer account, one active customer session; zero orders, zero payments, zero active catalogue products. All 18 product tax classifications remain unconfirmed. No schema, order, payment or owner-permission changes were made; ordinary authentication/security checks may update bounded rate-limit/session state.
- The existing customer's account page was observed signed in, reloaded, and restored the private empty order history without requesting another code. No email address, token, code or private order data was transmitted to analytics. Customer sign-in is genuinely working, not merely mocked.
- LIVE Stripe account `acct_1Uh6iOJKlTLBGseb` reports `charges_enabled=true`, `payouts_enabled=true`, empty currently-due/past-due requirements and no disabled reason. **Earlier reports of an outstanding identity-document/payout restriction are superseded.**
- Stripe Tax settings are active. The complete registration list is empty (`has_more=false`). This does not independently establish the correct treatment of every NetBud product.
- [Official ABN Lookup](https://abr.business.gov.au/ABN/View?id=25504621913), extracted 1 December 2026, identifies the owner-supplied ABN as active and an individual/sole trader. Stripe currently records a company business type. Confirmation of the actual seller has been requested before altering legal/tax settings. No public promotional GST statement, price change or live tax configuration was made.

## Implemented locally in this checkpoint

1. Separated customer ordering activation from the staff dashboard activation switch. Production checkout still requires customer authentication, business/delivery/bot verification and recovery; it does not require the owner's personal MFA enrolment. Staff application pages, ordinary staff APIs and privileged provider APIs retain a separate closed gate. Admin-only activation cannot open checkout.
2. Removed obsolete staging OTP-encryption-secret requirements from the native production customer path. Staging continues to require its legacy OTP envelope. No production bot, email, account or session safeguard was removed.
3. Added a strictly separate LIVE Stripe provider adapter. It requires the exact production origin/account, a LIVE key, explicit live and seller approval, and reviewed tax mode. Before Checkout creation it performs a read-only account eligibility check. It uses the existing authoritative amount supplied by trusted server code, AUD, stable mode-separated idempotency, strict Checkout URL/session matching, no adaptive pricing and no customer contact fields in metadata.
4. Added LIVE raw-body webhook signature verification with expiry, rotation and strict live/test separation. Canonical Session/PaymentIntent/refund reads remain GET-only. Redirect success is never proof of payment. A later account restriction does not prevent read-only reconciliation of previously created payments.
5. Added [the owner operational handover](../NETBUD_OWNER_GUIDE.md), including exact currently usable URLs, explicitly locked controls, fulfilment, notifications, manual artwork, monitoring and recovery instructions.

**The LIVE adapter and signature verifier are deliberately not connected to public payment routes yet.** A production ledger, live webhook persistence/refund/dispute reconciliation and customer payment handler are still implementation work. The existing TEST ledger has not been relabelled or copied into production. No live Checkout Session or charge was created.

`STRIPE_TAX_MODE` defaults to `unconfirmed` in the environment template. `not_registered` requires confirmed seller/tax review; `verified_stripe_tax` additionally verifies active Stripe Tax settings and an active AU registration before creating Checkout. The adapter does not register a business for tax or add a recurring service. These are deployment configuration options, not a statement that the owner has approved either mode.

## Exact hosted URL checks

Read-only HTTPS checks, no forms, emails or payments submitted:

| URL | Status | Meaning |
| --- | --- | --- |
| https://netbud.com.au/ | 200 | Existing public marketing |
| https://netbud.com.au/shop/ | 200 | Existing public catalogue |
| https://netbud.com.au/cart/ | 200 | Existing quote basket, not payment checkout |
| https://netbud.com.au/account/ | 404 | Customer application not routed to custom domain |
| https://netbud.com.au/checkout/ | 404 | No public order intake |
| https://netbud.com.au/admin/ | 404 | No public owner dashboard |
| https://netbud-production.pages.dev/account/ | 200 | Real customer email login/history |
| https://netbud-production.pages.dev/admin/setup/ | 200 | Existing owner email sign-in, AAL1 |
| https://netbud-production.pages.dev/admin/ | 404 | Production staff workspace remains closed |
| https://netbud-production.pages.dev/checkout/ | 404 | Production checkout remains closed |

The actual customer demonstration reaches browse → email OTP → persistent account/order history. Add-to-quote-basket is part of the existing marketing site. A complete production basket → accepted order → LIVE payment → signed receipt → confirmation → owner fulfilment demonstration has **not** passed and is not claimed.

## Current external and implementation blockers

- Seller business type differs between the supplied ABN and Stripe. Resolve the actual legal seller before legal/tax configuration and catalogue activation. Prices are unchanged.
- Existing owner policy requires AAL2 for all dashboard reads and sensitive actions. Owner MFA remains paused. No AAL1 order-data bypass was introduced. This is separate from customer assurance.
- LIVE ledger, customer Checkout routes, refund/dispute handling, live credentials/webhook configuration and hosted reconciliation need completion and acceptance. Stripe eligibility itself now passes the read-only check.
- Native Supabase SMTP login delivery works; production transactional Resend outbox delivery, dispatch scheduling, failure monitoring and order/payment notices are separate and unverified.
- Real production backup/Auth/private-file restoration has not been rehearsed. Local synthetic encrypted recovery tests do not prove hosted recovery. No PostgreSQL dump/restore or Docker command was available on PATH.
- Secure web artwork validation/uploads are disabled. Manual emailed-artwork validation, private archive, proof/reply evidence and retention still need an actual operational rehearsal.
- Main domain remains on the existing marketing host. No DNS, MX, forwarding, nameserver or custom-domain changes were performed. Backend application must be routed only after the above acceptance, using allowlisted assets/bundled server code rather than the repository root.

## Safety and rollback

### Actual production-preview deployment

Implementation commit **`09a2d96`** was pushed to existing PR #8 and deployed through the authorised Cloudflare dashboard, once, to **`netbud-production` only**. The 198-file ZIP's entries were compared byte-for-byte with the inspected allowlisted build. No configuration or secret was changed. Cloudflare reported success and the refreshed project identified the new primary deployment as **`5b2a429a-e0c1-4d14-b7be-4368db7d830a`**. No custom-domain release or PR merge occurred.

- Artifact: `.cache/netbud-production-09a2d96.zip`
- SHA-256: `b1e16220534211631b01b4c28d3f121fc32254bcbc024ce97046b1c5be506f49`
- Production preview: https://netbud-production.pages.dev
- Prior primary/rollback: **`cbe28060-e89d-4f23-9a70-99f867b5aabb`**
- Marketing source remains current `origin/main`, not the stacked backend branch's older marketing files.

**15 genuine hosted boundary/source checks passed after deployment**, including account HTML/privacy 200, exact account JS/CSS source hashes, unauthenticated customer session/history 401, cross-origin OTP request 403, private SQL/docs/Worker 404, closed checkout/admin pages 404 and closed admin/Stripe APIs 503. A closed Stripe gate is not a signature-delivery test. The existing signed-in customer was reloaded again after deployment and its private empty history/session returned successfully without another code.

Post-deployment read-only database checks: zero orders, zero payments, one customer account/session, zero active products, 18 unreviewed products, exactly one unchanged active owner membership and zero private tables lacking RLS. Intake/business/recovery readiness flags remain false. Working native SMTP/CAPTCHA are not misrepresented by those older unadvanced readiness flags.

The hosted checker is `backend/review/verify-production-preview.mjs`; it never sends a login code, creates an order/payment, performs an authenticated provider call or prints credentials. Its detailed result is kept in ignored `.cache/production-acceptance-20261201-hosted.json`. The complete backend log is kept in ignored `.cache/production-acceptance-20261201-backend.txt`.

No owner password, factor, role, provider secret, customer order, payment record, webhook subscription, tax registration or production readiness flag was changed. Historical staging Stripe/Revolut records are untouched. PACES and the live marketing release are untouched.

Source changes are additive/gated development work. Revert the checkpoint commit on the development branch to undo them. No database rollback is needed because no migration or financial write was applied. For a future reviewed artifact deployment, retain the prior Cloudflare deployment as rollback; rolling back code must never delete or rewind real order/payment history.

## Verification log

**Final complete backend run: 311/311 passed, zero failures**, using authorised local loopback access and synthetic/mocked provider tests only. The earlier restricted run had four `EACCES` loopback failures; these were environment restrictions, not ignored test failures. Website regression checks: 68 form, 18 hero, 15 motion; growth: 428, all passed with no real enquiry submissions.

Five-width mocked customer browser checks passed at 375, 430, 768, 1024 and 1440 px: new/returning login, invalid code, logout, no horizontal overflow, no unsafe HTML execution and no browser token storage. These supplement, rather than substitute for, the genuine production customer session/reload observed above.

The marketing source still has the correct GTM `GTM-N9B3W4F5` / GA4 `G-4L3JN7WC5M`, but `analyticsEnabled` and `analyticsContainerReviewed` remain false pending the external Google configuration/privacy review. No production analytics collection is claimed or silently enabled.

| Feature | Implemented | Deployed | Verified live | Notes |
| --- | --- | --- | --- | --- |
| Marketing/catalogue/quote basket | Yes | Custom domain | HTTP checked | Prices/design unchanged |
| FormSubmit enquiries | Yes | Custom domain | Prior owner delivery confirmation | No new send this checkpoint |
| Native customer email login/history | Yes | Production preview | Yes, real login and reload | No password/MFA; no orders yet |
| Separate customer/staff activation | Yes, tested | Production preview | Closed gates verified | No ordering/admin activation performed |
| LIVE Stripe provider/signature adapter | Yes, tested foundation | Not active | Account eligibility read only | No live ledger/charge/webhook acceptance yet |
| LIVE order/payment reconciliation | Incomplete | No | No | TEST receipts do not establish LIVE readiness |
| Owner order management | Existing protected implementation | Closed in production | No | Current policy requires AAL2; setup paused |
| Transactional order/payment mail | Existing outbox foundation | Disabled | No | Working native login SMTP is separate |
| Artwork | Private bucket/manual foundation | Uploads disabled | No handling rehearsal | No download/approval claim |
| Backups/recovery | Local synthetic archive test | No verified operational backup | No | Hosted/Auth/files restore required |
| Optional analytics | Consent implementation | Disabled | No | Google privacy review outstanding |

### Exact checkpoint files

- `backend/entry.mjs`
- `backend/src/environment.mjs`
- `backend/src/integration.mjs`
- `backend/src/stripe.mjs`
- `backend/config/production.example.json`
- `backend/test/production-boundary.test.mjs`
- `backend/test/stripe-live.test.mjs`
- `backend/review/verify-production-preview.mjs`
- `docs/NETBUD_OWNER_GUIDE.md`
- `docs/ordering/PRODUCTION_ACCEPTANCE_20261201.md`
- `docs/NETBUD_FULL_LAUNCH_REPORT.md`

Pre-existing unrelated Cloudflare/Revolut troubleshooting edits and untracked files are excluded from this checkpoint commit.
