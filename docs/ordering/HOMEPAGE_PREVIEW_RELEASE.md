# A$50 homepage preview release — 3 December 2026

Live: https://www.netbud.com.au/homepage-preview/

Cloudflare production deployment: `947bb487.netbud-production.pages.dev`.

The dedicated guest checkout uses the existing production Stripe adapter, signed webhook reconciliation, real payment ledger and notification outbox. Customers supply name/email; phone is optional except for callbacks. The business questionnaire is optional. Logos continue through email. No account or OTP is required before this purchase. Account access and quote acceptance require the existing verified customer email session.

The additive `homepage_preview_guest_checkout` migration was applied to `qaydlwohoeumjxbsihcf` only. It introduces private preview and credit records, optional customer phone storage, the A$50 digital product, server-only guest reservation/status, dashboard progress and quote extensions. Existing records were preserved. Both new tables have RLS and no anonymous, authenticated or service-role direct table grants. The guest capability exposes only its order reference/payment/progress and is never placed in a URL.

The owner can select **Update homepage preview and share link**, or **Create full website quotation order**, then use existing quote actions. Eligible website drafts automatically deduct A$50 from the gross entered price. Each paid, unrefunded preview can credit one website order/item. Revisions preserve accepted quote history. Refunded/disputed preview payments cannot generate a new credit; collection against an invalidated credit is held. Customers can accept prepared quotes through their account and use the existing balance payment controls.

Verified locally: guest input rules; mocked Stripe creation/replay; private guest capability; A$50 authoritative pricing; one receipt on duplicate reconciliation; owner requirements/progress; customer account ownership; quote acceptance replay; single credit; refunded-source exclusion. Existing customer, Stripe and ledger targeted tests passed. Mocked browser tests passed at 375px and 1440px, including against the live website with payment/API submissions intercepted.

Hosted verification: preview page 200; guest GET 405; cross-origin guest POST 403; owner dashboard 200; unauthenticated admin/customer order API 401; webhook GET 405 and forged POST 401; private SQL 404. Live homepage/shop/shared scripts and legacy preview page contain no old free-preview offer. Real charges and real preview notification delivery were not tested; no preview order or payment was created by release testing.

Known limits: logos are emailed rather than uploaded. The bare-domain subpath `https://netbud.com.au/homepage-preview/` still returns 404 under the pre-existing apex routing; the canonical `www` website and its internal links work. This release does not change DNS or email routing.

Rollback: redeploy the previously verified production artifact. Preserve all ledger, preview, credit and account records. If retiring the new purchase flow, close its frontend route and deactivate product 21 through a reviewed change; do not drop the tables or reverse financial history.
