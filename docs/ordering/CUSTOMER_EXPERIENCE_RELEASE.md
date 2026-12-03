# Customer experience release — 4 December 2026

Live at `https://www.netbud.com.au`. Final Cloudflare deployment: `d3807214.netbud-production.pages.dev`, existing `netbud-production` project, 205-file allowlisted artifact. No new infrastructure, dependencies, database migrations or provider configuration changes.

## Research applied

| Reference | Relevant pattern applied to NetBud |
| --- | --- |
| [Apple shopping account](https://www.apple.com/shop/help/your_account) | Clear hierarchy, simple account entry points and direct order actions. |
| [Amazon order tracking](https://digprjsurvey.amazon.com/csad/help/node/GENAFPTNLHV7ZACW) | Order-first organisation; shipment tracking remains attached to the relevant order. |
| [Shopify customer accounts](https://help.shopify.com/en/manual/customers/customer-accounts/) and [Shop tracking](https://help.shop.app/en/shop/delivery-tracking/track-orders) | Separate orders/profile navigation, existing identities reused, tracking shown only when supplied. |
| [Stripe Optimized Checkout](https://support.stripe.com/questions/what-is-stripe-s-optimized-checkout-suite-%28ocs%29) | Keep hosted Stripe checkout; reduce visual noise around contact details and the order summary. |
| [Nike customer help](https://www.nike.com/help) | Product-led presentation, clear order-status and support access on small screens. |
| [Australia Post tracking](https://auspost.com.au/personal/receiving/tracking-service) | Distinguish recorded dispatch information from carrier tracking; never invent estimated delivery or live carrier events. |

These are design references, not copied branding or new third-party integrations.

## Implemented

- Responsive customer workspace with Overview, My Orders, My Projects, Quotes & Payments, Artwork & Files, Invoices & Receipts, Personal Details, Addresses, Help & Support, and sign-out.
- Desktop sidebar with consistent vector icons; compact mobile navigation; keyboard focus, labelled inputs, skip link, live status announcements and reduced-motion handling.
- Recent-order cards, public product thumbnails, recorded totals/payment badges, active/completed filtering and global order pagination. Overview metrics explicitly describe the current page rather than claiming totals for unloaded orders.
- Product/service progress trackers from recorded owner-managed order/item states, expandable customer-visible timelines and official Australia Post links when a valid recorded tracking number exists.
- Homepage project stages, safe HTTPS preview links, existing quote acceptance and balance-payment actions. The existing server credit/payment calculation is unchanged.
- Customer profile editing and four-field validated signup retained. Returning email-only OTP and persistent session restoration are unchanged. Logout clears rendered order/profile details.
- Recorded delivery addresses and artwork approval states organised separately. Email artwork remains the existing workflow.
- Cleaner cart with thumbnails and quantity/remove controls, server-priced subtotal/shipping/total summary, digital-only delivery handling and prominent confirmation reference.
- A$50 guest preview presented in a responsive two-column layout with clear benefits, optional questionnaire and communication preferences. Account/cart shortcuts now appear in its shared header. Only name/email are mandatory unless the customer requests a callback.
- Cleaner payment-return pages; returning from Stripe still cannot establish payment success.

## Accurate boundaries

No fake order, payment, tracking, file or invoice information was introduced. Delivery dates display only when provided. Current customer APIs do not supply downloadable invoice/receipt URLs or a saved-address editing API: documents are available through existing verified-payment emails and an order-specific copy request; addresses show recorded order details and can be chosen at the next checkout. No download, file-upload or address-edit button falsely promises unavailable functionality.

## Tests actually executed

- Customer browser tests: passed at **375, 430, 768, 1024, 1440px**. Covered all workspace sections, filters, quote acceptance, preview link, addresses, mandatory signup, invalid code/phone, profile update, remembered reload, logout/data clearing, product-image loading, no overflow and safe text rendering. All Auth/provider calls mocked; synthetic records only.
- Production checkout browser tests: passed at all **five widths**. Covered persistent basket, physical pickup order, existing server-priced Stripe transition, payment-return status without trusting URL claims, and digital-only service with no shipping fields. Exactly one mocked order/session per width; zero external provider requests.
- A$50 preview browser tests: **10 checks passed**, 375/1440px, optional phone/questionnaire and one mocked Stripe redirect. No real payment.
- Two new presentation-security tests passed: recorded-state progress and safe document/preview URLs.
- Visual inspection of synthetic desktop/mobile dashboard screenshots.
- Production packaging inspected successfully. Exact-byte comparison confirms `index.html`, owner `admin.js`, owner CSS, `staff-auth.js` and bundled `_worker.js` unchanged from the preceding production release. The entire homepage, including its hero, is unchanged.
- Real hosted account/module, checkout, homepage preview and payment-success pages: **200**, application responses **no-store**. Unauthenticated customer/admin session APIs: **401**. Stripe webhook GET: **405**.
- Independent browser verified live login/signup presentation, live cart, A$50 page and its working My Account shortcut. The live preview has two initially required fields and an available checkout CTA; no form submission or charge was made.

No claim is made that mocked payments are real transactions. Existing customer records, financial history, prices, server rules, owner permissions, MFA, DNS and email routing were untouched. PACES was not accessed.

## Changed files

`backend/build.mjs`; `backend/public/customer-account.html`; `backend/public/customer-account.css`; `backend/public/customer-account.js`; `backend/public/customer-dashboard.js`; `backend/public/checkout.html`; `backend/public/checkout.css`; `backend/public/checkout.js`; `backend/public/homepage-preview.html`; `backend/public/customer-payment.html`; `backend/public/customer-payments.js`; `backend/test/customer-browser.mjs`; `backend/test/production-checkout-browser.mjs`; `backend/test/customer-experience.test.mjs`; this report.

## Rollback

Restore preceding production deployment `846035f3` if needed. No database rollback or secret/configuration change is necessary. Temporary synthetic screenshots are under `.cache/customer-dashboard-375.png` and `.cache/customer-dashboard-1440.png`, outside the public artifact.
