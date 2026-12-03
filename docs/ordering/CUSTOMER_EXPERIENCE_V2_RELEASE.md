# New customer experience redesign — 4 December 2026

Deployed to **https://www.netbud.com.au**.

- Deployed code: [`5d77d171141044bb922aa01b3830361c00fc5a82`](https://github.com/bilalbhai/netbud-website/commit/5d77d171141044bb922aa01b3830361c00fc5a82).
- Cloudflare deployment: `bbd8187b.netbud-production.pages.dev`, existing `netbud-production` project.
- Reviewed artifact: `.cache/netbud-production-cb04420b-f7e0-46c4-9249-c4e11f748327/public`, 206 allowlisted files.
- Before: production code `7c3d2bf`, deployed as `d3807214`. This is a new implementation, not a re-verification of that release.

## Research and weaknesses addressed

Inspected the actual public [Apple AU bag](https://www.apple.com/au/shop/bag) and [Nike AU cart](https://www.nike.com/au/cart) in a browser, including their hierarchy, primary actions and separation of bag/summary. Read Apple's [order-management experience](https://www.apple.com/au/shop/help/viewing_changing_orders), Shopify's current [customer-account experience](https://help.shopify.com/en/manual/customers/customer-accounts), and Australia Post's [recorded tracking states](https://auspost.com.au/help/parcel-tracking/tracking-support/what-your-status-means). Opened Amazon's actual [Your Orders entry](https://www.amazon.com/gp/css/order-history), which requires sign-in; no private Amazon account/dashboard access is claimed. Existing Stripe-hosted payment remains the payment experience.

| Previous weakness | New implementation |
| --- | --- |
| Nine equal mobile navigation tiles displaced useful content | Compact native account-section selector, customer identity and sign-out row. Desktop navigation grouped into Workspace and Account. |
| Overview gave every card similar emphasis | High-contrast next-action panel selects a safe recorded preview, unexpired quote or outstanding balance. Lightweight metrics and a separate desktop activity rail. |
| Progress was hidden inside expanders | Current stage and an accessible recorded-stage progress bar visible on each order card; detailed stages/timeline remain expandable. Pickup and partial dispatch labels are distinct. |
| Finding an order required browsing cards | Search by order number/product plus active/completed filters on the loaded page. Existing pagination remains available. |
| Cart quantity was a plain numeric field | Labelled minus/input/plus controls reuse existing quantity validation and server estimates. |
| Product picker competed with the items already in the bag | Collapsible “Add another item”; larger product image and stronger item hierarchy. |
| Mobile summary appeared before the purchased items | Items → price summary → contact/delivery form. Desktop retains a separate sticky summary. |
| Contact fields formed a long undifferentiated stack | Paired contact fields on desktop, single column on mobile; verified existing profile pre-fills blank name/phone without overwriting typed values. |
| Login looked like a narrow utility form | New two-column desktop login composition, simpler mobile heading, understated login/signup tabs and paired signup name fields. |

The new visual system uses NetBud's existing warm coral, charcoal and neutral palette, vector icons, restrained borders and clearer type/spacing. No branding was copied.

## Before and after

These are real browser renders of the old and new allowlisted production artifacts using **identical, isolated synthetic orders and profile data**. They are not production customer records or evidence of real payments. Screenshots have matching viewport dimensions: 1440×1000 desktop and 390×844 mobile.

| View | Before | After |
| --- | --- | --- |
| Desktop overview | [Before](screenshots/customer-premium-v2/before-dashboard-1440.png) | [After](screenshots/customer-premium-v2/after-dashboard-1440.png) |
| Mobile overview | [Before](screenshots/customer-premium-v2/before-dashboard-390.png) | [After](screenshots/customer-premium-v2/after-dashboard-390.png) |
| Desktop order tracking | [Before](screenshots/customer-premium-v2/before-orders-1440.png) | [After](screenshots/customer-premium-v2/after-orders-1440.png) |
| Mobile order tracking | [Before](screenshots/customer-premium-v2/before-orders-390.png) | [After](screenshots/customer-premium-v2/after-orders-390.png) |
| Desktop cart/checkout | [Before](screenshots/customer-premium-v2/before-checkout-1440.png) | [After](screenshots/customer-premium-v2/after-checkout-1440.png) |
| Mobile cart/checkout | [Before](screenshots/customer-premium-v2/before-checkout-390.png) | [After](screenshots/customer-premium-v2/after-checkout-390.png) |

## Executed checks

- Customer browser scenarios passed at **375, 430, 768, 1024 and 1440px**: all sections, native mobile navigation, search/filter, quote action, safe preview link, profile editing, mandatory four-field signup, invalid OTP, persistent reload, logout/data clearing, image loading, text injection defence and no horizontal overflow. Provider calls mocked.
- Production-build checkout scenarios passed at all **five widths**: quantity increase/decrease, server estimate updates, one synthetic order/one mocked checkout per width, existing idempotency flow, payment status independent of redirect claims, and digital service with no shipping fields. No external payment request.
- **10 A$50 preview browser checks passed** at 375/1440px; questionnaire/phone remain optional unless callback requested. Payment mocked.
- **3 presentation/security tests passed**: truthful recorded progress, safe link destinations and next-action selection, including expired quotes, completed/cancelled orders and unsafe preview URLs.
- Twelve before/after screenshots generated; desktop/mobile renders visually inspected.
- Exact-byte comparison confirms homepage `index.html`, owner admin JavaScript/CSS, staff authentication, payment JavaScript, catalogue and bundled server Worker unchanged. No server/API/database migration was needed.
- **Real hosted verification:** account HTML, checkout HTML and new stylesheet return 200/no-store and match the reviewed artifact byte-for-byte. Customer/admin APIs deny unauthenticated sessions with 401; Stripe webhook GET remains 405.
- **Independent live browser:** new login/signup displays four mandatory signup fields and disabled invalid submission. Live cart add/increase/remove works with actual server pricing: one A$39 card plus A$14.95 shipping = A$53.95; two cards = A$92.95. Test item removed afterwards. No order, OTP email, payment intent or charge was created.

## Preserved functionality and boundaries

Homepage hero, owner dashboard, customer records, financial history, prices, shipping rules, Stripe checks, authentication/MFA/session security, DNS and email routing were untouched. A$50 guest checkout, optional questionnaire and server-managed one-time credit remain intact. PACES was not accessed.

Existing document/email and artwork workflows remain unchanged. No fake invoices, files, delivery forecasts, carrier events or customer actions were added. The customer directory and financial permissions remain server-enforced.

## Recovery

Rollback the Cloudflare project to preceding production deployment `d3807214` if necessary. No database, secret, DNS or email rollback is required. All private source/documents and these review screenshots remain outside the public allowlisted artifact.
