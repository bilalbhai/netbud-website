# Revolut hosted staging verification — 29 November 2026

**Follow-up:** the owner has already saved/redeployed the settings. Do not repeat that instruction without new evidence. [The routing investigation](REVOLUT_404_DIAGNOSIS.md) verifies the exact bundled ZIP, distinguishes live Revolut-gate responses from generic routing, and specifies the current deployment metadata needed to determine the account-side cause. Earlier setup suggestions below are superseded by that investigation.

**Immutable deployment follow-up:** 4c43fd36's empty API 404 is consistent with the intentional APP_ORIGIN hostname restriction and is reproduced in the bundled-Worker test. Both hosts serve the Worker-added admin security headers. The current Direct Upload documentation explicitly supports prebuilt `_worker.js`; lack of support for compiling a `functions` folder does not establish that this Worker was dropped. Actual Functions inventory and binding snapshots remain blocked on account-side evidence. No hosting-method change or deployment is approved or performed.

## Real hosted results

Target: **netbud-staging**, `https://netbud-staging.pages.dev`, Supabase **pzorzppbxgqespexuers**. Management access reconfirmed the correct healthy project before the approved data transaction. No migrations were rerun.

| Check | Actual result |
| --- | --- |
| `/admin/` | HTTPS 200; no-store |
| `/admin/payments/` | HTTPS 200; HTML SHA-256 matches reviewed 85c1b24 artifact |
| `/admin/payments.js` | HTTPS 200; JavaScript SHA-256 matches reviewed artifact |
| `/api/staging/config` | 200; correct Supabase URL, publishable key present, guests=false; key value omitted from evidence |
| `/api/admin/orders` without token / with fabricated token | 401 authentication_required |
| POST `/api/admin/revolut/status` | 404 not_found |
| POST `/api/admin/revolut/checkout` | 404 not_found |
| POST `/api/revolut/events` with deliberately invalid signature | 404 not_found; signature verifier not reached |
| GET `/api/revolut/events` | 404 not_found |
| Public order creation / guest payment API | 404; public ordering remains closed |
| Email webhook | 503 webhook_disabled |
| `/_worker.js`, private SQL path, `/.env` | 404 |

The payment application assets are now hosted. This does **not** independently fingerprint the deployed Worker or prove the full 26-event handler is active: the public payment HTML/JS are shared across these recent commits. Both Sandbox admin routes are gated before authentication by the exact `ENVIRONMENT=staging` / `REVOLUT_SANDBOX_APPROVED=true` checks; the callback also requires its approval flag. The observed 404 responses therefore do not establish API-key validity or signature rejection. The owner reports both flags are true, but current primary deployment behaviour disagrees with an active reviewed Sandbox handler. Possible causes include wrong environment scope, saved settings not deployed, or a different Worker deployment. Do not weaken the gate or infer credentials are invalid from this result.

No authorised non-browser Cloudflare management session or owner JWT is available. The prior account-browser stop remains respected. No credentials were extracted, requested or printed. No real Merchant API request, actual returned checkout URL, successful Sandbox payment or valid signed callback is claimed. Owner confirms the active webhook retains all 26 subscriptions; none were altered.

The existing Auth UUID remains an active owner with one verified TOTP factor. This read-only check does not prove a fresh hosted MFA login or authorised payment operation in this session. Public ordering is observably disabled. Payment, email, upload and scheduler switches were not changed; their complete values cannot be independently read through the public API.

## Approved synthetic order — actually created

The owner explicitly approved the exact proposal after local testing. The approved `backend/review/proposed-sandbox-test-order.sql` transaction was executed **once** after rechecking the target identity. Raw file SHA-256: `d1717480ed0b0596f6bd7f2ed30164c690c43649a64eced5858d077ca267d29e`.

- **Order UUID:** `a40d46d7-c5a1-4db9-8289-2756f9dbaddb`
- **Reference:** `NB-A40D46D7-C5A1-4DB9-8289-2756F9DBADDB`
- Synthetic customer: NetBud Sandbox Test, `sandbox-checkout-v1@fixture.example.test`, phone `0000000000`.
- One Custom NFC Business Card, product 5, quantity 1; A$39.00 total; pickup; shipping A$0.
- Accepted and test_only=true. Item remains unpaid, artwork awaiting, fulfilment pending.
- One synthetic customer, one order, one item, two audit entries and two unsent notification records deliberately expired with zero attempts. No email sent or delivery invented.
- Product activation was restored inside the same transaction before commit. Read-only verification confirmed **zero active products**.
- Real payments and received revenue: **zero**. Sandbox intents, recorded callbacks and transactions: **zero**. No provider checkout was created.

The stable idempotency key in the reviewed SQL prevents creating another fixture on retry. Local testing executed the exact transaction twice and confirmed one order and unchanged counts. The hosted proposal was executed once only. No real Auth account or owner role was added. Keep this synthetic record as test evidence; do not delete immutable audit/financial records to tidy up.

## Exact owner steps

1. Open [Cloudflare staging settings](https://dash.cloudflare.com/5f9b0457d320a612a9ee70b75d181328/pages/view/netbud-staging/settings/production), choose **Settings → Variables and Secrets** and the **Production** environment of this existing staging Pages project. Production here means the primary pages.dev deployment; never change netbud.com.au. Keep `ENVIRONMENT=staging`. Set `REVOLUT_SANDBOX_APPROVED=true` and `REVOLUT_WEBHOOK_APPROVED=true` as exact lowercase Text values. Preserve encrypted Merchant/signing keys and all other activation flags.
2. Save, then **Deployments → Create deployment → upload the same verified 190-file ZIP → Save and Deploy**. Current ZIP is recorded in [Sandbox setup](REVOLUT_SANDBOX_SETUP.md). No application fix requiring a different artifact has been identified. Report completion so the unauthenticated payment API can be checked for expected 401 and the invalid-signature callback for expected 401. A 404 is not a successful security test here.
3. Once those route checks pass, open [owner Sandbox payments](https://netbud-staging.pages.dev/admin/payments/), privately sign in using the existing password and authenticator. Enter order UUID `a40d46d7-c5a1-4db9-8289-2756f9dbaddb`. Select **Outstanding balance including shipping** and leave the quote item UUID blank. Click **Open Revolut Sandbox checkout** once.
4. The expected amount is **AUD 39.00**. Continue only at HTTPS `sandbox-checkout.revolut.com/payment-link/…`. If NetBud reports an unexpected provider response/destination, stop for review; do not weaken validation or create another order. Use only official Sandbox test methods. Revolut currently lists Visa `4929420573595709` for success, with any three-digit test CVV and a future expiry; never enter a real card. [Official test cards](https://developer.revolut.com/docs/guides/merchant/test-and-go-live/testing/test-cards).
5. After the Sandbox payment, return directly to the owner payment page, sign in again (tokens intentionally exist only in memory), enter the **same UUID**, and choose **Refresh provider status**, not a new checkout. The generic `/payment/` return page uses guest verification, which intentionally remains disabled. A redirect or UI message is not proof of payment or callback delivery.
6. To verify genuine callback handling, inspect the existing **NetBud Sandbox Payments** webhook's delivery log. Share only non-sensitive event type and HTTP result, never headers, keys or payloads containing credentials. If the Console offers a test delivery for an unrelated selected event, its signed delivery should receive 200 ignored after authentication; no subscriptions need changing. A genuine payment callback plus independently verified provider data is required before claiming success. Database reconciliation rows alone can also come from owner status polling and do not independently prove callback delivery.

After payment testing, verify exactly one linked provider intent/transaction, duplicate-delivery idempotency, correct AUD amount and no real payments/revenue, item-paid flags, artwork approval or fulfilment release. All of these **real payment tests remain blocked/unperformed** until the runtime gate and owner-controlled checkout are completed.

## Local tests and boundaries

The proposed fixture passed a local PostgreSQL-compatible test with migrations 001–016 loaded into a disposable synthetic database, including retry/idempotency, restored product inactivity, two unsent expired notifications, two audit entries and zero real payments. The initial local harness omitted 015/016; adding those existing migrations to the disposable test setup resolved that test-only failure. No hosted migration was applied.

This task changes only the reviewed data proposal, local test and documentation. Existing 26-event application code and public website files are unchanged. No new deployment, DNS/email changes, production payment activation or PACES changes were performed.

Full local backend regression completed: **155 tests passed, zero failures/skips**. This includes all 26-event classification, HMAC, stale/duplicate reconciliation, financial isolation, checkout, authentication and packaging tests plus the new fixture test. Provider responses in that suite are mocked; they do not establish real hosted Merchant or callback success. No new browser/UI regression run was necessary because this task changes no frontend or runtime application code; prior five-width and 101 website/428 growth results remain historical evidence from the preceding implementation.
