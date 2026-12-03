# Customer registration and domain routing release

3 December 2026. Deployed to `https://www.netbud.com.au` through the existing `netbud-production` project. Deployment: `846035f3.netbud-production.pages.dev` (204-file allowlisted package, including Worker and routing configuration). No PACES resources were accessed.

## Live behaviour

- Separate **Log in** and **Create account** choices at `/account/`. Returning customers use email and OTP only.
- Registration requires first name, last name, valid Australian/international phone and email. Shared frontend/server validation rejects blank/whitespace values; Verify email stays disabled until valid. Inline errors explain corrections.
- Contact details remain in a short-lived encrypted HttpOnly signup cookie until successful OTP verification. The verified account then receives its profile. Existing email identity/contact records are reused, including previous guest contacts; there is no second customer account.
- Signed-in customers can complete missing profile details and update their name/phone. Email remains the verified identity, not an editable ownership claim.
- Owner-only **Customers** view displays registered customer names, verified email, phone, profile completion and order count. Existing order details use the associated contact. Staff cannot obtain the customer directory.
- Existing 30-day encrypted customer sessions, token refresh, staff remembered AAL2 sessions, CSRF, rate limits and bot checks remain in place. The A$50 guest homepage-preview checkout still requires no registration or compulsory questionnaire.

## Production database

Applied additive migrations to production project `qaydlwohoeumjxbsihcf`:

1. `20261203110819_customer_registration_profiles.sql`: nullable profile columns for existing accounts; verified-session-only profile RPC; reuse/link existing contacts.
2. `20261203112330_owner_customer_profiles.sql`: owner-only paginated customer projection; all existing admin resources delegate to the previous implementation, whose direct service-role execution is revoked.

Hosted catalog checks confirm profile execution denied to anon/authenticated and allowed only to service_role. Existing private tables retain RLS. Security advisor results remain 52 informational deny-by-default RLS notices and the existing leaked-password-protection warning; no new advisory category appeared. No passwords, tokens, OTPs, financial records or existing orders were changed by this release.

## Executed verification

- 16 customer-auth/profile/database tests passed, including malformed details, five-minute pending signup expiry, wrong/expired/reused OTP errors, duplicate-contact prevention, profile updates, cross-customer denial, owner/staff restrictions, cookie refresh, logout and RPC grants. Database fixtures ran locally in PGlite with synthetic data.
- 5 remembered-staff-session/guest-preview handler tests passed, including AAL2 persistence/refresh, AAL1 denial, logout/revocation and idempotent guest checkout.
- Customer browser tests passed at 375, 430, 768, 1024 and 1440px: separate login/signup, mandatory fields, invalid phone/code, profile editing, reload without another OTP, logout and no overflow. Provider calls were mocked.
- Guest-preview browser checks: 10 passed at 375/1440px; optional phone/questionnaire and one mocked Stripe transition. No real charge.
- Actual live `/account/`, its shared validation module and `/admin/` return 200 with no-store. New Customers tab is in the deployed admin artifact.
- Actual unauthenticated `/api/customer/profile` and `/api/admin/customers` return 401.
- Actual malformed signup POST returns 400 with first-name/phone field errors before any OTP provider request.
- Independent in-app browser verified the live four-field signup, disabled invalid submission, inline errors and enabled valid submission. The valid synthetic form was not submitted: no test OTP, customer account or payment was created in production.
- Both 1.1.1.1 and 8.8.8.8 resolve apex A/AAAA to Cloudflare. Normal HTTP and HTTPS root requests return 301 to HTTPS www. HTTP shop and HTTPS homepage-preview requests preserve path and encoded query exactly. Independent browser navigation also finished at HTTPS www with the original query.

No fresh real customer registration/email delivery was claimed from mocked tests. The existing verified Supabase/SMTP integration was reused unchanged.

## Files changed

- `backend/build.mjs`
- `backend/public/admin.js`
- `backend/public/customer-account.css`
- `backend/public/customer-account.html`
- `backend/public/customer-account.js`
- `backend/public/customer-privacy.html`
- `backend/public/customer-profile-validation.js`
- `backend/src/admin.mjs`
- `backend/src/customer-auth.mjs`
- `backend/src/repository.mjs`
- `backend/test/customer-auth.test.mjs`
- `backend/test/customer-browser.mjs`
- `backend/test/customer-profile-db.test.mjs`
- Both migrations listed above
- This report and `docs/ordering/NETBUD_REDIRECT_CORRECTION.md`

## Recovery

If frontend/API rollback is necessary, restore the previous production Pages deployment `e4d194a9`. Retain the additive profile columns/data; do not reverse migrations or erase customer profiles. The admin wrapper preserves previous admin reads. No DNS/mail changes were made during this release, so email forwarding, Stripe endpoints and www hosting need no corresponding rollback.
