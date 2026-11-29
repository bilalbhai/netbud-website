# A$39 Sandbox recovery — actual status

29 November 2026. NetBud staging only, project pzorzppbxgqespexuers. Production, PACES, DNS and all 26 webhook subscriptions unchanged.

## Completed hosted database actions

- Rechecked the original intent, order, amount, provider linkage and absence of recorded provider events/transactions.
- Applied the additive `revolut_sandbox_recovery_diagnostics` migration using `backend/review/017_revolut_diagnostics.sql`. The private-audit logging RPC is executable by service_role only; anonymous and authenticated roles are denied. No new table or browser grant was added.
- Executed `backend/review/close-uncertain-sandbox.sql` once. Original intent `cd2dbe7b-6da0-48c7-bd26-ec09aeed371e` is now `failed`, with its original identifiers, amount and history retained. An immutable audit entry records the previous uncertain state, owner approval, HTTP 200 empty-list evidence and administrative closure reason. This is not represented as a provider decline.
- Verified: exactly one intent still exists for order `a40d46d7-c5a1-4db9-8289-2756f9dbaddb`; no real payment rows; one closure audit entry; no build-readiness audit entry.
- The recovery trigger blocks replacement creation until a verified-build audit entry exists. Afterwards it permits at most one additional intent, including when a failed replacement might otherwise allow a third reservation.
- Security advisors returned only INFO findings for the existing private RLS tables with no browser policies; no WARNING/ERROR findings were returned. Do not add browser policies to resolve those intentional denials.

## Application prepared and tested

Before a provider create request, the server must successfully record `create_started`. Subsequent private diagnostic entries distinguish transport timeout/error, HTTP response status, JSON parse failure, response validation failure and database binding failure. A valid observed provider ID is recorded before response/URL validation, allowing recovery even if later binding fails. No raw key, request body, checkout token, contact details or provider response body is logged.

The server rejects whitespace/control characters in the Merchant API credential before reserving an intent. It does not silently trim or change credentials. No automatic create retry was introduced. Refresh only retrieves linked provider records and reports missing links honestly.

New payment response version: `X-NetBud-Payment-Version: sandbox-recovery-20261129`. This is a release identifier, not the removed temporary environment diagnostic instrumentation.

Tests: 195 local backend tests passed, zero failures/skips; 101 website checks and 428 growth checks passed. Includes closure, audit, one-attempt guard, creation diagnostics, all 26 event categories, raw signature verification, duplicate protection, financial isolation and Refresh regression tests. No genuine replacement provider call or payment has occurred.

## Reviewed deployment artifact

Directory: `.cache/netbud-release-fbdc0c2f-b8e5-4825-bc3a-ef99511fa272/public`.
ZIP: `.cache/netbud-release-fbdc0c2f-b8e5-4825-bc3a-ef99511fa272/netbud-sandbox-recovery.zip`.
ZIP SHA-256: `2a33bbd7eaf7aaaa8a17870a4a9ca11357eca12d656b52e7353629ff37deda52`.
Worker SHA-256: `7f1fa410c62dd927e9e7a93bfb13fd7bc97a9617e439d3799de91cb1e12c8e77`.
190 allowlisted files. Compared with the deployed diagnostics-off release, only `_worker.js` and `admin/payments.js` changed. No source SQL, review documents, private settings or wrangler.json are in the public artifact. Existing reviewed ZIPs were not overwritten.

## Current blocker and next execution

No authenticated Cloudflare connector/session or deployment credential is available. Prior token/key injection intentionally discarded credentials after use. Browser inventory exposes no authorised Cloudflare browser session with reliable URL metadata; the previous unsafe native-browser route is not being retried. The build has therefore NOT been deployed. A GET still shows the old handler (405 with no new payment-version header).

Deploy this new ZIP once to the existing netbud-staging Production environment, preserving all saved variables/secrets. Do not upload its parent directory or use /retry. No new API token is necessary for owner dashboard upload.

After deployment, verify the new version header, webhook GET 405, unauthenticated admin POST 401, invalid-signature POST 401, and guest ordering disabled. Only then append one `revolut_recovery_build_verified` audit entry containing the verified release hashes, with preconditions that the original is closed and there is still exactly one intent. Do not append that readiness entry before actual hosted verification.

The owner can then sign in with fresh MFA and open checkout once for the existing order. The database, not only the button, enforces the one-replacement limit. Confirm the returned strict Sandbox URL and AUD 3900 before entering official Sandbox test card details. Do not click Refresh immediately after payment: first inspect webhook-created records to distinguish automatic signed callback processing from manual reconciliation. Verify actual provider completion, Sandbox transaction references, duplicate callbacks and real-revenue/fulfilment isolation. A redirect alone is never payment evidence.

## Rollback plan

The known previous 190-file diagnostics-off ZIP remains available with SHA-256 `418342b88566e9754fb3b825e0cb01dcb6af44a823309373804a3c77cd601d58` under `.cache/netbud-release-07c2f238-7a51-4e90-98fc-bbb185b6ff86/`.

Before reverting after any activation, disable the existing Sandbox approval gate in the staging project to prevent new provider operations. Restore the known previous artifact only to netbud-staging, verify the closed 404 gate, and leave production payments/public checkout disabled. Keep the additive SQL, closure audit, recovery guard and all financial/provider history. Do not re-open the old attempt, remove the attempt limit, recreate orders, delete records or reset migrations. Gate-off behavior and old/new artifact integrity are locally verified; a hosted rollback has not been executed.

Current outcome: old uncertain attempt closed safely; diagnostics/guard installed; replacement count ZERO; deployment and genuine payment/callback verification still pending.

## Hosted verification after owner deployment

The owner uploaded the recovery package. Actual hosted results: webhook GET 405, unauthenticated status/checkout POST 401, invalid-signature webhook POST 401, cross-origin POST 403, configuration GET 200 with guests=false, and public ordering POST 404. All payment API checks returned `X-NetBud-Payment-Version: sandbox-recovery-20261129`; prior diagnostic headers/body were absent. The hosted payment script matches the reviewed package byte-for-byte (SHA-256 `77053c378558e42e504f15dc0ce56817cd40a71984d62597fd5647249188234b`). These verify release marker and script identity, not an independently downloaded Worker checksum; Cloudflare deployment ID/checksum metadata is unavailable.

Rechecked the actual trigger definition, original failed intent, one closure audit, no provider linkage/events and zero real payments. After these checks, appended exactly one `revolut_recovery_build_verified` audit entry with release hashes and hosted results. This unlocks at most one replacement intent. No provider request or replacement intent was created by this verification. Owner password/MFA and Sandbox checkout completion are the next user-controlled steps. Genuine payment and signed callback verification remain pending.
