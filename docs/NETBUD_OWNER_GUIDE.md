# NetBud owner handover — 2 December 2026

**PARTIALLY LIVE — marketing/enquiries and production-preview customer email login work. Customer ordering, live payments and the production staff workspace are not operational.**

This guide distinguishes controls already usable from the existing administration workflow that remains locked. An email sign-in is not permission to perform a protected financial action.

## What you can use now

| Destination | Verified result |
| --- | --- |
| https://netbud.com.au/ | Public marketing website, HTTP 200 |
| https://netbud.com.au/shop/ | Public catalogue, HTTP 200; existing prices preserved |
| https://netbud.com.au/cart/ | Quote basket, HTTP 200; not a payment checkout |
| https://netbud-production.pages.dev/account/ | Native six-digit customer email login and order history, HTTP 200 |
| https://netbud-production.pages.dev/admin/setup/ | Existing owner's email sign-in, HTTP 200; AAL1 only |
| https://netbud.com.au/account/ | HTTP 404; customer application is not on the custom domain yet |
| https://netbud.com.au/checkout/ | HTTP 404; not open for orders |
| https://netbud.com.au/admin/ | HTTP 404; no operational owner dashboard at this URL |
| https://netbud-production.pages.dev/checkout/ | HTTP 404; intentionally closed |
| https://netbud-production.pages.dev/admin/ | HTTP 404; intentionally closed |

Customer login was genuinely completed against production Supabase. Reloading the account page restored the existing session and empty order history without another code. No customer password or authenticator was required. These observations do not establish payment, fulfilment or receipt delivery.

Existing marketing enquiries continue through FormSubmit. The owner previously confirmed receiving an activated test enquiry. This session did not send another enquiry or claim a new delivery test. Until backend enquiry intake is separately activated, those enquiries do not automatically appear in the private database dashboard.

## Owner access and current limitation

Use the existing owner email sign-in above. Keep the existing password, owner UUID and permissions. Email OTP yields AAL1. The current staff API policy requires AAL2 for dashboard reads as well as sensitive actions. There is currently **no permitted AAL1 order-management view**; this release does not add an alternate endpoint to bypass that policy. MFA enrolment remains paused as requested.

Normal customer sessions are separate and cannot obtain staff privileges. The deployed change separates customer activation from the admin activation flag; it does not open ordering or change the AAL2 policy. Customer email login is already active on the production preview.

## Existing order-management workflow — locked until production acceptance

These are the existing interface labels and their intended use, not a claim the controls are available on production today.

1. **See orders:** after authorised staff access is activated and tested, use **Orders / tasks**, search, status filtering and pagination, then select an order. A new unpaid order is not received revenue.
2. **Accept or reject:** review the customer's requirements and use the owner action for acceptance or rejection. Customer payment alone does not approve production or accept a custom scope.
3. **Contact the customer:** **Email customer — prepare draft** prepares a draft. A draft, queued notification and provider acceptance are different from a delivered email. Do not assume an enquiry in FormSubmit has been imported.
4. **Prepare a quote:** create a versioned draft with scope, total, deposit and stages. Prepare the specific version and record actual customer approval. Never overwrite an accepted historic quote.
5. **Artwork:** web uploads/downloads are disabled. Do not promise an artwork download button. Use the reviewed manual-email process only after private storage, attachment validation and proof handling have been rehearsed. Send a safe proof and record explicit approval of that exact version. An attachment or open event is not approval.
6. **Confirm payment:** the LIVE flow and private ledger are implemented and deployed with activation disabled. Genuine signed production delivery and independently retrieved Session/PaymentIntent reconciliation still need hosted acceptance. Do not mark Stripe payments manually. **Record verified manual payment** is only for real funds independently checked with evidence; it does not move money and remains protected.
7. **Start work:** use **Authorise item processing / progress** only after owner acceptance, required confirmed funds, latest artwork approval and delivery checks pass. Database guards enforce these requirements. A service deposit does not mean its final balance is paid.
8. **Dispatch or pickup:** record actual carrier, tracking and dispatch details. Australia Post links show recorded tracking, not invented live delivery events. Pickup is by arrangement and requires actual collection confirmation.
9. **Complete:** mark items completed after work/fulfilment is finished, then complete the order. Incomplete items or outstanding funds prevent completion.
10. **Refunds and disputes:** inspect the relevant Stripe payment and recorded financial history once the protected dashboard is available. Canonical refund/dispute recording and production holds are implemented but not live-verified or activated. Releasing a dispute hold requires the existing fresh-MFA review; it does not move funds. Approval of a manual refund is not an executed refund. Never replay Checkout to resolve an uncertain payment.
11. **Sign out:** use **End session** in the staff application when available. Customer accounts have **Sign out**. Do not share browser sessions or authentication codes.

## Daily fulfilment and monitoring

Once these systems pass activation, check new orders, unaccepted orders, confirmed payments versus balances, latest proof approval, failed/uncertain notifications and dispatch tasks daily. Review Stripe webhook failures and refund/dispute notifications. If payment creation times out, preserve the attempt and investigate provider state before another request. Do not fulfil from a redirect or screenshot alone.

Keep customer artwork and approvals private; never put attachments, backup files or internal notes in GitHub or the public build. A five-design order can have ten 10 MB images: email message-size limits still apply, so split submissions by labelled design/side rather than promising one 100 MB email.

## Backup, recovery and incident procedure

Current recovery evidence is a **synthetic local database/archive restoration only**. A real production database/Auth/private-file export and isolated restore have not been verified. No `pg_dump`, `pg_restore` or Docker executable was available on PATH during this check. Do not set `RECOVERY_VERIFIED=true` or call GitHub a customer-data backup.

The required operational backup covers the private schema, immutable payment/audit records, outbox/idempotency state, Auth identities/dependencies and any private files. Encrypt exports, keep keys separately under owner control, retain an off-site copy in an approved destination, and test restoration into an authorised disposable environment. Never restore over the active production database to rehearse recovery. Preserve required financial history and lawful holds when applying retention.

For suspected compromise or a payment mismatch, stop new intake/payments, preserve minimal evidence, revoke affected sessions/credentials through the provider, and reconcile the provider and database before reopening. Do not delete payment history or reset the database. Artifact rollback does not roll back database data.

## Exact remaining launch work

- Resolve seller identity: ABN Lookup reports the supplied ABN as an individual/sole trader while Stripe records a company. Confirm the actual seller before changing legal/tax configuration. No public statement advertising GST registration status was added.
- Finish and hosted-test the separate **LIVE** payment ledger, webhook reconciliation, customer payment routes and operational reporting. The staging TEST ledger must never become real revenue by relabelling it.
- Configure production-only server credentials/webhook delivery and transactional order notifications; native Supabase SMTP login delivery is already working but is a separate system.
- Verify production catalogue/tax handling, private manual artwork handling or secure uploads, and actual recovery.
- Establish an owner operations path that satisfies the unchanged staff assurance policy; no MFA enrolment is being restarted here.
- Move only reviewed public assets and the bundled server application to approved custom-domain hosting after those checks. Preserve DNS/email records; do not merge the backend repository root into GitHub Pages.

Optional improvements after launch include more reporting and automated carrier updates. Payment integrity, customer isolation, reliable notifications, recovery and a usable authorised owner workflow are launch requirements, not optional improvements.
