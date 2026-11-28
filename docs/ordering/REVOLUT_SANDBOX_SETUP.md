# Revolut Sandbox staging setup

## Verified artifact — not deployed

Use existing **netbud-staging** only. Migrations 001–016 are applied; do not rerun them.

Upload-ready ZIP:

`C:\Users\mdbil\Documents\ChatGPT\My Own Website\.cache\netbud-release-e50bfd54-d4c4-454e-9067-e1a6efc4c446\netbud-staging-upload.zip`

SHA-256: `f01c30fef007d37ec4423ceaaf0aee042ae058a4017d9c9be698fd78ffe74e25`.

All 190 entries match reviewed artifact hashes, including bundled `_worker.js` and `_routes.json`. SQL, tests, credentials, backups and internal documents are excluded. Upload this ZIP, never the repository or parent release folder. Adjacent artifact-review.json and wrangler.json are local preparation files, not upload assets. The generated Wrangler template has activation gates false; it is not evidence of hosted binding values.

## Owner checklist

1. Open [netbud-staging variables and secrets](https://dash.cloudflare.com/5f9b0457d320a612a9ee70b75d181328/pages/view/netbud-staging/settings/production). Preserve the existing Supabase publishable Text key, encrypted service-role key and encrypted RATE_LIMIT_HMAC_SECRET. Verify these exact settings without revealing any secret:

   | Name | Type / value |
   | --- | --- |
   | ENVIRONMENT | Text: staging |
   | APP_ORIGIN | Text: https://netbud-staging.pages.dev |
   | SUPABASE_URL | Text: https://pzorzppbxgqespexuers.supabase.co |
   | STAGING_ADMIN_APPROVED | Text: true |
   | REVOLUT_MERCHANT_API_KEY | Encrypted Secret: existing Sandbox Merchant key, Orders read/write; Disputes read for dispute reconciliation |
   | REVOLUT_MERCHANT_API_BASE_URL | Text: https://sandbox-merchant.revolut.com/ |
   | REVOLUT_SANDBOX_APPROVED | Text: true for owner-only Sandbox tests |
   | REVOLUT_WEBHOOK_APPROVED | Text: false until step 3 |
   | STAGING_GUEST_APPROVED | Text: false |
   | PAYMENTS_MODE | Text: disabled |
   | TRANSACTIONAL_EMAIL_ENABLED | Text: false |
   | EMAIL_DOMAIN_VERIFIED | Text: false |
   | EMAIL_OWNER_APPROVED | Text: false |
   | EMAIL_WEBHOOK_APPROVED | Text: false |
   | SCHEDULER_APPROVED | Text: false |
   | ARTWORK_UPLOADS_ENABLED | Text: false |

2. Open [Create deployment for existing netbud-staging](https://dash.cloudflare.com/5f9b0457d320a612a9ee70b75d181328/pages/view/netbud-staging/deployments/new), upload the ZIP, save and deploy. Cloudflare calls this project's primary environment Production; it is still the isolated **staging project**, not netbud.com.au. Do not change domains or create another project. Confirm [owner payment screen](https://netbud-staging.pages.dev/admin/payments/) loads the sign-in UI and [admin](https://netbud-staging.pages.dev/admin/) remains available. The webhook route stays closed while its approval flag is false. [Direct Upload documentation](https://developers.cloudflare.com/pages/get-started/direct-upload/) supports ZIP upload and precompiled Worker artifacts.

3. In the authorised **Revolut Sandbox** API Console register one webhook with URL `https://netbud-staging.pages.dev/api/revolut/events`. Select exactly:

   ```text
   ORDER_COMPLETED
   ORDER_AUTHORISED
   ORDER_CANCELLED
   ORDER_FAILED
   ORDER_PAYMENT_AUTHENTICATION_CHALLENGED
   ORDER_PAYMENT_AUTHENTICATED
   ORDER_PAYMENT_AUTHORISATION_STARTED
   ORDER_PAYMENT_DECLINED
   ORDER_PAYMENT_FAILED
   DISPUTE_ACTION_REQUIRED
   DISPUTE_UNDER_REVIEW
   DISPUTE_WON
   DISPUTE_LOST
   ```

   The matching API registration body is `backend/config/revolut-webhook.sandbox.json`. If the Console does not expose webhook creation, use documented Sandbox Merchant `POST /api/1.0/webhooks` through an authorised private API client with this body. Never use Production credentials or expose the bearer key. There is no ORDER_REFUNDED selection; refund-child ORDER_COMPLETED callbacks reconcile the canonical parent. Do not select subscription/payout/disbursement events.

   Save the generated signing secret directly in Cloudflare as encrypted **REVOLUT_WEBHOOK_SECRET**, set **REVOLUT_WEBHOOK_APPROVED=true**, and redeploy the same ZIP. Verify the actual registered URL/events in the Sandbox Console. Merely saving a URL or secret does not establish successful registration. [Signature verification instructions](https://developer.revolut.com/docs/guides/merchant/monitor-and-observe/webhooks/verify-the-payload-signature).

4. Report only upload/registration success or non-sensitive error text. Keep passwords, TOTP codes/setup keys, API and signing secrets private. Use the existing account and authenticator on the owner payment screen. Real testing next needs one controlled accepted synthetic NetBud order and an owner-authenticated create request. Any actual Sandbox checkout URL outside the strict allowlist must stop for review. Keep public guest ordering closed.

## Verification boundaries

The existing key/base URL are owner-confirmed, not independently inspected. No authorised Cloudflare connector/CLI session or local provider credential is available. The account-browser safety stop was respected. The app is not deployed, webhook is not registered and no genuine provider API/card/callback result is claimed.

After the hosted channel is available, verify creation, canonical AUD amount and actual checkout URL; successful/declined/abandoned official Sandbox methods; duplicate requests/webhooks, invalid signatures, delayed reconciliation and refund/dispute isolation. Sandbox receipts must leave real payments/revenue and fulfilment unchanged. Do not issue refunds or capture funds without separate authority. Mocked tests do not satisfy real-provider gates.

The optional read-only probe remains `node backend/review/revolut-sandbox-probe.mjs SYNTHETIC-SANDBOX-ORDER-UUID`, with credentials in a private local environment only. Never extract encrypted Cloudflare secrets or put keys in command arguments.

Rollback: set both REVOLUT approval flags false in this staging project and redeploy the prior known-good Cloudflare deployment. Preserve additive database tables and financial evidence; never reset or reverse migrations.
