# Production authentication and email fixes — 3 December 2026

## Deployed

Pages deployment: `0def1a11.netbud-production.pages.dev`, serving `https://www.netbud.com.au`. Private notification Worker version `3e846c5a-8c0f-4dc9-99dd-b89962d8e9e4`. Only allowlisted public assets and bundled Worker deployed; backend source remains inaccessible.

Owner sessions previously existed only in JS memory, and `netbud_staff_session_live` independently imposed a 30-minute database cutoff. The new encrypted Secure/HttpOnly/SameSite=Strict host cookie remembers an AAL2 session for at most 30 days. Refresh tokens stay in the encrypted cookie; access tokens are returned only to same-origin no-store requests and held in memory. Every restoration checks live Supabase identity/session and active staff role. The separate ten-minute fresh-MFA requirement for sensitive actions remains unchanged. Logout revokes the provider session and expires the cookie. No passwords, roles or MFA factors changed.

The login waits for restoration before presenting credentials. After password verification it disables the password field, retains the pending MFA token in memory, and allows a new challenge after an incorrect code. Password-manager autocomplete remains enabled. Customers already had native OTP with encrypted 30-day sessions and refresh; their account page now waits for restoration before showing the sign-in form. Existing basket storage is unchanged.

Applied production migrations: `remembered_staff_sessions` and `owner_communication_notifications`, version-controlled under `supabase/migrations/`. The latter queues deduplicated owner quote-acceptance and homepage-requirements notifications without changing financial records. Owner messages include the order reference and direct the owner to `/admin/`. Existing order/payment/refund/dispute notices and FormSubmit are retained.

## Actual email verification

The correct sales address is **sales@netbud.com.au**, not the hostname sales.netbud.com.au. Existing MX is ForwardEmail, not Cloudflare Email Routing. Existing apex TXT forwards all business aliases to **mdbilalzafar0@gmail.com**. Resend remains outbound, with Reply-To sales@netbud.com.au. No customer OTP recipients or private customer links are redirected to the owner.

Three authorised, non-customer test notifications were sent through the real private production dispatcher and Resend, one each to sales@, orders@ and bilal@netbud.com.au. Each was accepted once. All three were independently found in the destination Gmail **INBOX** around 20:35 Sydney time. Gmail metadata confirms Delivered-To mdbilalzafar0@gmail.com, SPF/DKIM/DMARC/ARC pass. Existing genuine owner-order notices were also present in Inbox. Some unrelated inbound mail had been placed in Spam; no global spam bypass was installed.

Fixed delivery-check renderer is restricted to those three existing business addresses, contains no customer details/authentication links and has no public sending endpoint. A further single orders@ check after the DNS switch was accepted once and independently found in Gmail Inbox at 21:00 Sydney time. Initial Gmail self-to-alias test messages were not used as proof because Gmail can suppress a forwarded copy of its own sent message.

## Tests actually run

- **55 targeted backend/database/UI boundary tests passed**, including real JWT verification tests, remembered-cookie encryption/refresh/revocation, expired/missing/cross-user sessions, AAL1 staff denial, origin/CSRF checks, owner OTP isolation, pending-MFA expiry recovery, preview idempotency/credit, quote/requirements notification deduplication and transport safeguards. Providers in these tests were mocked; database tests used PGlite.
- Browser tests: owner password requested once, incorrect MFA retry, reload and a new browser context restored from persistent cookies; 375 and 1440 widths, 8 assertions. Customer new/returning login, wrong code, logout, no overflow or unsafe HTML at 375/430/768/1024/1440. Production checkout browser regression also passed at all five widths, with one synthetic order/session, verified-state-only display and no overflow. All provider responses mocked; no real charge.
- Actual hosted: `/admin/`, `/account/`, `/checkout/`, `/homepage-preview/` 200; session/admin/customer unauthenticated APIs 401; forged Stripe webhook 401; source-file URL 404. App/session responses no-store. The homepage-preview checkout path was retained; no new real-money checkout/payment was created.
- Actual production SQL confirms server-only grants, active new notification triggers and 30-day session check. Security advisors retain the existing 52 informational private-table RLS/no-policy findings (intentional server-only tables), plus the existing [leaked-password-protection warning](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection). No permissions were opened to browsers.

## Verification limits and rollback

Real owner password/MFA and browser-restart verification requires the owner to sign in once on the updated page with Remember me checked; old memory-only sessions cannot be retroactively remembered. Automated provider mocks are not claimed as a real owner login. Thirty days is a security boundary, not an indefinite session promise. Fresh MFA may still be required for sensitive actions without logging out the dashboard.

DNS correction and propagation evidence are in `NETBUD_REDIRECT_CORRECTION.md`; backup is `NETBUD_DNS_BACKUP_20261203.zone`. HTTPS apex issuance is a provider dependency being checked separately. No production errors were deliberately generated to test failure-alert emails, and no new general-purpose failure-email monitoring service was activated.

Application rollback: redeploy prior Pages artifact/deployment `947bb487` (pre-change). Notification rollback: use the previous operations Worker version in Cloudflare; retain outbox/audit records, do not resend accepted messages. Database rollback if needed: restore the prior staff-session function's 30-minute predicate and drop only the two added communication triggers; no table/customer/financial deletion. DNS rollback is documented separately. No rollback has been executed.
