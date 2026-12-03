# NetBud production corrections — 4 December 2026

Deployed to **https://www.netbud.com.au/**. Application release: **21d8123**; Cloudflare deployment **8c18fc7f**. Initial release **96560e5** / **9b19a478** was followed by a verified tablet-layout correction. Private notification worker version: **4caa92b5-e195-486f-9193-6c649fc19483**, existing five-minute schedule unchanged. Public-marketing-only privacy commits **6f279ea** and **d38137d** are on `main`; no backend branch was merged into the publishing root.

## Completion table

“Tested” distinguishes isolated functional tests from read-only live verification below. No real purchase, OTP, financial adjustment or customer order was generated during this release.

| Task | Correction | Implemented | Tested | Live | Remaining limitation |
|---|---|---|---|---|---|
| 1 | Remove homepage form paragraphs and inline privacy link | YES | YES | YES | Footer privacy access retained. |
| 2 | Existing logo intro once per browser session across public pages/tabs | YES | YES | YES | Session cookies follow the browser’s session-restoration behaviour. |
| 3 | Remove duplicate Shop featured-products section | YES | YES | YES | Main catalogue and product URLs retained. |
| 4 | NFC Review A$38.99; Business A$55.99; configured-before-dispatch copy | YES | YES | YES | Historic order snapshots unchanged. |
| 5 | Shared contrast, borders, placeholders and focus improvements | YES | YES | YES | Computed checks cover changed components, not a full-site accessibility certification. |
| 6 | Reliable existing PACES screenshot frame; remove portfolio status banners | YES | YES | YES | Original asset loaded in the baseline too; a missing-file cause was not reproduced. Reveal gating removed, frame made explicit. Concepts remain identified as concepts. |
| 7 | Contact warning/privacy inline copy and “Before you send” removal | YES | YES | YES | Existing validation/submission retained. |
| 8 | Consistent native selects and accessible focus | YES | YES | YES | Country search alone uses a custom picker. |
| 9 | Searchable 245-country phone picker and shared server validation | YES | YES | YES | AU national formats both normalise to +61428456724; international significant digits preserved. |
| 10 | Remove cart quick-add/import controls; Continue Shopping retained | YES | YES | YES | Existing browser basket key preserved. |
| 11 | Simple email/WhatsApp artwork links across product, checkout, confirmation and account | YES | YES | YES | Existing email routing unchanged; no new delivery test or message was sent. |
| 12 | Public residential address removal and private pickup instructions | YES | YES | YES | SMS unavailable: no authorised SMS integration exists. Owner-approved per-order instructions use the existing private order-update email workflow. |
| 13 | Shipping/pickup cards, physical contact/address fields, saved-address reuse, no digital shipping | YES | YES | YES | Saved-address selection appears only when the verified account has recorded shipping addresses. |
| 14 | Transactional numeric references, consistent dashboards/payment metadata/email and confirmation | YES | YES* | YES | Hosted simultaneous-order stress test not claimed; see numbering evidence. No production number consumed by testing. |
| 15 | Consistent responsive commerce controls and presentation | YES | YES | YES | Homepage hero design unchanged. |

## Actual test evidence

- **90 distinct targeted backend tests** passed across customer authentication/profile, homepage preview/credit, email/bot handling, Stripe/financial integrity, staff permissions, and the new commerce tests. The initial 70-test run was supplemented by 16 admin tests, three focused validation/email tests, and one new Stripe metadata/receipt-email test; overlapping reruns are not counted again.
- **101 existing checks** ran against the built production artifact: 68 mocked form checks, 18 hero-scroll checks, 15 animation checks; zero failures. No enquiry submitted externally.
- Customer signup/profile, invalid OTP, returning-session restoration and logout browser checks passed at **375, 430, 768, 1024 and 1440 px**, using mocked providers.
- Revised checkout checks passed at those same widths with realistic product names: quantity changes, numeric confirmation reference, one mocked Stripe checkout, recorded-status-only payment confirmation, digital no-shipping, and no duplicate checkout from return/status pages.
- Final **real production browser checks passed at all five widths**: actual Shop catalogue, A$38.99 product, add-to-cart, basket persistence, artwork destinations, pickup/address behaviour, eight state options, mandatory signup and searchable country picker, visible portfolio image, cleaned forms, and optional homepage-preview questionnaire. Zero browser errors. No order/OTP/payment POST was allowed by the live harness; only the read-only estimate POST was permitted.
- Real production intro test: fresh Shop landing animates; bare-to-www redirect does not replay; new account tab does not replay; functional cookie is session-only and scoped to `.netbud.com.au`; admin excludes the intro script. Isolated tests additionally exercised refresh, back navigation and fresh-session eligibility.
- Eight public assets matched the reviewed artifact **byte-for-byte**, including checkout code, admin code, customer dashboard, phone validation/picker, product data, theme and intro bootstrap.
- All 211 packaged files were checked for the removed residential address. No SQL, private documents, backups or development files are in the upload allowlist. **73 JSON-LD blocks parsed successfully**.

### Live API evidence

| Check | Actual result |
|---|---|
| Catalogue | HTTP 200; id 10 = 3899 cents; id 5 = 5599 cents; preview id 21 = 5000 cents |
| One of each NFC card, shipping | HTTP 200; A$94.98 items + A$14.95 shipping = A$109.93 |
| Two Business Cards, shipping | HTTP 200; A$111.98 items; free shipping |
| One Business Card, pickup | HTTP 200; A$55.99; no shipping charge |
| Unauthenticated numeric order lookup | HTTP 401; `email_verification_required`; `no-store` |
| Unauthenticated owner session | HTTP 401; `authentication_required`; `no-store` |
| Invalid Stripe webhook | HTTP 401; `invalid_webhook` |
| HTTP and HTTPS bare domain, root and subpage/query | HTTP 301 to HTTPS www, path/query preserved |

Payment creation and genuine Stripe receipt delivery were **not** exercised with real money. Existing signed-webhook and financial safeguards remain intact; isolated duplicate/refund/dispute regressions passed. Existing customer/owner session and MFA enforcement were preserved.

## Database numbering and historical integrity

Applied additive production migration `20261203143030_netbud_commerce_corrections.sql` once to **qaydlwohoeumjxbsihcf**. Reviewed local file SHA-256: **2b6d8e19d42c76f829c3bf0d28e0e7ef3508a89ce3dd5d33b4eb9856ea2f797c**.

- New nullable unique `orders.reference_number`; existing three orders remain NULL and retain their legacy references. Internal UUIDs remain the ownership/payment keys.
- Private RLS counter begins at **620221401**. Atomic transactional UPDATE allocates the number; failed transactions roll it back. The unique constraint independently prevents duplicate assigned references. Assigned references are immutable.
- Isolated first three new orders produced **620221401, 620221402, 620221403**, including the guest preview. Repeated requests reused the same order/reference. Rollback restored the counter. Rejected-order numbers were not recycled. Historical totals remained unchanged.
- Local parallel calls produced unique references, but **PGlite serialises them**. A hosted two-request row-lock probe did not observe overlapping locks and was **inconclusive**; it is not reported as a successful hosted concurrency test. The production atomic-update function, enabled trigger and unique index were independently inspected.
- Hosted post-check: **3 original orders, 0 new references, 0 Stripe receipts, next number still 620221401, no idle transaction**. No production number was consumed by tests.
- `anon` and `authenticated` cannot read/update the counter or execute customer-reference lookup. Service role can execute the lookup but has no direct counter access. Lookup reuses native session/email ownership verification. Local Customer A → Customer B lookup was denied.
- New Checkout reservations return the correct numeric reference and remain idempotent. Stripe requests preserve UUID metadata and add the customer-facing reference, product/payment description and intended customer receipt email from trusted server context. Old payment records are untouched.
- Security advisor: no new critical finding. RLS-with-no-policy INFO notices are expected for deliberately inaccessible private tables. Existing leaked-password-protection warning remains; it was not changed as part of this task: [Supabase guidance](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection).

## Screenshots

Screenshots use the prior deployed artifact and the reviewed replacement with synthetic customer/owner records. They demonstrate presentation without exposing customer records, credentials or the residential address. They are **not screenshots of real new paid orders**. Matching desktop versions end in `1440.png`; mobile versions below end in `375.png`.

| View | Before | After |
|---|---|---|
| Homepage form | [Before](screenshots/commerce-corrections/before-home-form-375.png) | [After](screenshots/commerce-corrections/after-home-form-375.png) |
| Shop | [Before](screenshots/commerce-corrections/before-shop-375.png) | [After](screenshots/commerce-corrections/after-shop-375.png) |
| Our Work | [Before](screenshots/commerce-corrections/before-portfolio-375.png) | [After](screenshots/commerce-corrections/after-portfolio-375.png) |
| Contact | [Before](screenshots/commerce-corrections/before-contact-375.png) | [After](screenshots/commerce-corrections/after-contact-375.png) |
| Signup | [Before](screenshots/commerce-corrections/before-signup-375.png) | [After](screenshots/commerce-corrections/after-signup-375.png) |
| Country picker | Previously a phone text field | [After](screenshots/commerce-corrections/after-country-picker-375.png) |
| Cart | [Before](screenshots/commerce-corrections/before-cart-375.png) | [After](screenshots/commerce-corrections/after-cart-375.png) |
| Artwork | [Before](screenshots/commerce-corrections/before-artwork-375.png) | [After](screenshots/commerce-corrections/after-artwork-375.png) |
| Shipping/pickup | [Before](screenshots/commerce-corrections/before-shipping-375.png) | [After](screenshots/commerce-corrections/after-shipping-375.png) |
| Confirmation | [Before](screenshots/commerce-corrections/before-confirmation-375.png) | [After](screenshots/commerce-corrections/after-confirmation-375.png) |
| Customer orders | [Before](screenshots/commerce-corrections/before-customer-orders-375.png) | [After](screenshots/commerce-corrections/after-customer-orders-375.png) |
| Owner orders | [Before](screenshots/commerce-corrections/before-owner-orders-375.png) | [After](screenshots/commerce-corrections/after-owner-orders-375.png) |

## Remaining limits and recovery

- **SMS:** an authorised transactional provider/sender and securely stored credentials would be needed. No subscription or SMS promise was introduced. Email and WhatsApp remain available.
- **Pickup:** owner selects the relevant order and uses **Email order update / private pickup instructions** after confirming collection arrangements. Include the approved location, readiness/date/time and order number. The existing protected owner email workflow and audit history are reused; no address is released just because someone signs up or checks out.
- **Address history:** the address was present in public marketing repository sources. Current `main` and development sources, metadata generators, current planning documents and deployed HTML/JS/config/schema now omit it. Development source cleanup commit: **064fce2**. Historical Git commits remain accessible; no destructive history rewrite was performed. Search-engine caches were not independently verified or claimed purged.
- Notification rendering/idempotency and the updated private scheduler were verified; no new real confirmation email was sent merely to test the change. Previously working inbound forwarding and customer OTP delivery configuration were not altered.
- For a code rollback, restore the prior reviewed Pages deployment **bbd8187b** and previous notification-worker version through Cloudflare. Keep the additive database objects and counter/history; **never renumber orders or reset the counter**. Reversing current advertised prices would need an explicit business decision and a forward change, not restoration of historical records.
- No PACES repository, database, hosting or website was touched. Only its existing authorised image inside NetBud was displayed. No DNS/email-routing change, new payment attempt, refund, production test order or real charge was made.

Machine-readable live evidence: [five-width results](commerce-corrections-live-results.json), [deployed asset comparison](commerce-corrections-artifact-matches.json), [production animation checks](commerce-corrections-live-intro.json). Actual unauthenticated production captures: [homepage form](screenshots/commerce-corrections/live-home-form-1440.png), [Our Work](screenshots/commerce-corrections/live-portfolio-1440.png).
