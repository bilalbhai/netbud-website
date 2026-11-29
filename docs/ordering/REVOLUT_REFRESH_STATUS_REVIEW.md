# Local Refresh status correction

Prepared locally on `codex/netbud-full-launch`, 29 November 2026. Not deployed. No hosted SQL, configuration, financial records, order creation or provider calls were performed for this change.

## Corrected diagnosis

The database's browser-safe `status` projection omits `provider_order`, but the existing backend already calls the restricted `find` action to obtain that private field. Omission from the public projection is not itself the cause of failed reconciliation. The earlier diagnosis overstated this point.

An intent without a stored provider order cannot be reconciled by Refresh. The genuine defect was the unconditional UI claim `Canonical Sandbox status checked.` even when no provider call occurred.

## Proposed behaviour

- Keep using the existing restricted private lookup after the owner/guest-scoped status lookup. Validate that its intent and order IDs match before contacting Revolut.
- Fetch linked provider orders using GET only, retaining existing validation and Sandbox-only reconciliation. No `reserve`, provider creation, binding, guessed ID, or automatic retry is added to Refresh.
- Add `provider_lookup` to each item in the existing status array: `checked`, `missing_provider_order`, or `not_checked`. Private provider IDs, checkout URLs and tokens remain server-side.
- Show an explicit unresolved-link message for an unlinked uncertain intent, and tell the owner not to create another payment. Report a provider check only when one actually completed.
- Continue bounding each refresh to the latest three intents. Older items are labelled not checked.

No migration or new database permissions are required. When eventually deployed, a linked intent may record independently verified Sandbox provider state through the existing reconciliation procedure; this is not a manual paid-status override. An unlinked intent is unchanged.

## Regression coverage

Tests cover linked pending, uncertain and completed records; missing-provider uncertainty; an internal lookup returning the wrong order; and UI wording. Provider requests are asserted to be GET only. Tests prove no new intent, no real payment record, no fulfilment activation, and no mutation or network request for the unlinked uncertain case. All databases and identities in these tests are disposable synthetic fixtures.

Executed results: the full local backend run executed 190 tests: 186 passed and four localhost socket tests failed with environment EACCES. Those same four tests were rerun with local socket permission and all passed. No code failures remain from these runs. The six new Refresh tests passed, including the UI test. `git diff --check` passed. No browser automation, real provider requests or hosted tests were run for this patch.

## Files for this change

- `backend/src/revolut.mjs`
- `backend/public/sandbox-payments.js`
- `backend/test/revolut-refresh.test.mjs`
- `backend/test/revolut-refresh-ui.test.mjs`
- This report.

Other pre-existing diagnostic and Cloudflare authorisation changes in the working tree are outside this patch. Existing reviewed ZIPs were not overwritten.

## Read-only lookup for the original attempt

Existing intent: `cd2dbe7b-6da0-48c7-bd26-ec09aeed371e`.
Existing order: `a40d46d7-c5a1-4db9-8289-2756f9dbaddb`.
Created: 29 November 2026, 18:55:38 Sydney / 07:55:38 UTC. Amount AUD 3900 minor units.

Use the existing Sandbox account in Revolut API Console. The separate Revolut Business Sandbox dashboard is at `https://sandbox-business.revolut.com`; use the Sandbox credentials from Console, not production credentials. Inspect existing orders only, including pending/unpaid orders, around the creation time. Do not create a payment link, pay, capture, cancel, refund or replay a create request.

A candidate must match metadata `netbud_payment_intent = cd2dbe7b-6da0-48c7-bd26-ec09aeed371e`, amount 3900 and currency AUD. Amount and time alone are not sufficient. If the dashboard does not show metadata, retain the candidate order ID for an authorised GET of its full details; do not bind it based on a guess.

The authoritative API lookup, if available through approved secure access, is GET `/api/orders` on `https://sandbox-merchant.revolut.com`, filtered with `from` and `to`, followed by GET of the candidate order ID. Search all result pages in the time window; do not assume that an empty dashboard transaction list proves no unpaid order was created. Existing API credentials remain private and are not requested in chat. No provider lookup was performed by this local patch.

References:

- https://developer.revolut.com/docs/api/merchant/operations/retrieve-order-list.md
- https://developer.revolut.com/docs/guides/api-console/api-console-vs-revolut-business

Any repair to the existing hosted intent, new deployment, or financial operation still requires separate owner approval. All 26 webhook subscriptions and production payment gates remain unchanged.
