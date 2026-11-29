# Read-only Revolut connection check — prepared, not deployed

## Why an additional read-only route is needed

The configured Merchant credential is an encrypted Cloudflare binding. It is
not available to local tools or connected APIs. The currently deployed status
handler can retrieve a provider order only after a database link exists; the
locked intent has none. Its Refresh action therefore cannot test Merchant
authentication. No authenticated Merchant HTTP response has been obtained yet.
The previous unauthenticated HTTP 401 was a reachability check, not a test of
the stored credential.

## Prepared operation

`POST /api/admin/revolut/connection` is staging-only and requires the existing
owner authentication, recent TOTP MFA, same-origin and rate-limit protections.
It accepts only `order_id`. Existing status RPC authorisation checks the order
is synthetic/test-only. Internal lookup must match the authorised intent/order.

The server uses its existing encrypted key for `GET /api/orders`, filtered from
one minute before the latest intent's creation to the lookup time. Missing list
metadata is resolved through bounded GET detail requests. No caller-supplied
provider URL, key or arbitrary lookup window is accepted. Provider redirects
are never followed. Bodies are bounded. Responses contain HTTP status, an
allowlisted error code/message, completeness, and safe matching results only.
Raw provider JSON, customer data, tokens and checkout URLs are never returned.

Reference: [Revolut's documented order-list endpoint](https://developer.revolut.com/docs/api/merchant/operations/retrieve-order-list.md).

No reserve/bind/reconcile call, financial state update, approval record or
provider POST is made. Existing auth/rate-limit checks retain their normal
security bookkeeping. All 26 webhook event subscriptions and their handler
remain unchanged. Public checkout and production payments stay disabled.

The owner dashboard gains **Check Revolut connection (read only)**. It is
separate from the checkout button. The deployed marker will be
`sandbox-connection-read-20261129`.

## Result interpretation

- HTTP 200 with a valid complete list establishes authenticated read access.
- HTTP 401/403 reports the actual provider status and sanitised error; it does
  not prove which account/key setting is wrong without further evidence.
- A matching order prevents any continuation until its canonical state is
  reviewed. The lookup never automatically binds or reconciles it.
- Missing metadata for a same-amount AUD order, pagination, malformed responses,
  timeout or incomplete detail retrieval all prevent a definitive absence claim.
- A complete negative lookup covers the returned time window only. It is not
  permission to retry, and a fresh check is required before approved recovery.

## Proposed one-time recovery — conditional, not authorised or applied

Only after a successful complete negative provider lookup: prepare a separate
reviewed approval and immutable single-use claim for existing intent
`e8cd1ab2-5d91-47b6-a754-279dca86cded`, AUD 3900, same accepted synthetic order.
Require unchanged uncertain/no-link/no-event/no-transaction state, confirmed
pre-network runtime failure, verified fixed build, and fresh negative lookup.
Preserve the consumed previous claim and all history. Retain the no-third-intent
guard. Do not reset claims, unlock automatically, insert another intent or
manually mark payment received. Exact recovery SQL remains conditional on the
real provider result and requires separate approval.

## Tests and artifact

Eight targeted mocked regressions passed: empty list, sanitised HTTP 401,
matching order, detail retrieval/unlinked candidate, incomplete/error handling,
read-only RPC usage, owner/recent MFA restrictions and order-scope denial.
The native Cloudflare runtime test also passed the new read-only route against
in-process mock services. No genuine Merchant call or payment was made.
Full local backend regression: **210 passed, zero failures or skips**. This
includes existing payment isolation, all 26 webhook categories, checkout,
tracking, owner permissions, packaging, forms/analytics integration checks.

Verified allowlisted artifact: 190 files, diagnostics off. Only `_worker.js`,
`admin/payments/index.html` and `admin/payments.js` differ from the e720799
artifact. No SQL, secret, internal document or local authentication bypass is
included. ZIP/checksum are recorded in its local artifact handoff.

ZIP: `.cache/netbud-release-cc0fa025-d2aa-45bb-ae70-e2a75f03d7ac/netbud-revolut-readonly-connection.zip`.
SHA-256: `c4e0684bd857328bf4302c0a15ce9cc0143149696d01f11c760bbb830c83f2a3`.
Every ZIP member was independently checked against the reviewed manifest hash.

Deployment requires owner approval. Rollback: redeploy the previously verified
e720799 artifact; do not modify any database state, approval claims or financial
records. The read-only route/UI have no database schema dependency.
