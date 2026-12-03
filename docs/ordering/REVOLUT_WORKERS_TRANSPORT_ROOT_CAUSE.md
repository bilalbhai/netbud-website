# Revolut Sandbox: native Workers transport failure

29 November 2026. Development fix only; no deployment or hosted writes performed.

## Hosted evidence

Read-only checks of `netbud-staging` (`pzorzppbxgqespexuers`) show intent
`e8cd1ab2-5d91-47b6-a754-279dca86cded` remains uncertain for AUD 3900 minor units.
It has no provider order ID, checkout URL, recorded event or Sandbox transaction.
Its previous one-time continuation claim remains consumed and untouched.

At 09:22:09.507685 UTC, the audit recorded `create_started`; at
09:22:10.018706 UTC, it recorded `create_failed / transport_error`.
The final diagnostic was `provider_outcome_uncertain`. There is no
`provider_response` or `provider_order_observed` diagnostic for this dispatch.
No HTTP status or Revolut error body was received/recorded on this failing path.

## Confirmed implementation defects

The SDK saved native `fetch` as `this.fetcher` and invoked it as an instance
method. Cloudflare's native implementation rejects that receiver with
`TypeError: Illegal invocation: function called with incorrect this reference`.
This is thrown before an outbound request. See
[Cloudflare's official error documentation](https://developers.cloudflare.com/workers/observability/errors/#illegal-invocation-errors).

After fixing the receiver, the full native-runtime test exposed another
pre-network exception: Workers rejects `redirect: 'error'` with
`Invalid redirect value, must be one of "follow" or "manual"`.
Node fetch mocks had accepted both patterns and did not detect either issue.
The hosted audit contains only the sanitised transport category, not the raw
stack; the exact exceptions were reproduced locally in Cloudflare's runtime.

## Local correction

- Bind the injected/native fetch function to `globalThis`.
- Use `redirect: 'manual'`; do not follow redirects or forward the Merchant key.
- Reject 3xx as an uncertain result; never infer success or blindly retry.
- Change the payment build header to `sandbox-fetch-binding-20261129`.
- Preserve strict Sandbox URL checks, authentication, MFA, all 26 event
  classifications, rate limits and payment/fulfilment isolation.

## Tests actually executed

- **202 backend tests passed**, zero failures/skips. Includes checkout, refresh,
  idempotency, financial isolation, signed webhook categories, authentication,
  analytics and packaging regressions.
- **Native Cloudflare workerd 2026-11-29 test passed**, compatibility date
  2026-11-20: reproduced both old exceptions before HTTP; patched complete
  checkout returned 201 after handling RPC 204, making exactly one mocked
  provider POST for AUD 3900, validating the strict Sandbox URL, recording
  diagnostics and binding the provider ID. All database/provider traffic was
  routed into an in-process mock service. No external requests or hosted writes.
- New receiver-sensitive Node regression and redirect rejection regression pass.
- Real unauthenticated GET to Sandbox `/api/orders?limit=1` returned HTTP 401,
  `code: unauthenticated`, `message: Authentication failed`. This proves network
  reachability only; no credential was supplied and no order was created.
- Authenticated Revolut order listing, real Merchant credentials, genuine payment
  completion and signed provider callbacks **not verified in this run**. The key
  remains in Cloudflare. No private Cloudflare logs were available.

Native regression command (explicit locally installed official workerd binary):

```
node backend/review/test-revolut-workerd.mjs <absolute-path-to-workerd.exe>
```

The runtime binary was downloaded from the official npm workerd Windows package
and its package SHA-512 was verified against the registry integrity value.

## Remaining approval / safe recovery

Do not click checkout again: the intent remains locked and uncertain. This fix
does not reset its existing claim, retry provider creation, insert a new intent,
or change payment status. Deployment requires separate owner approval. Any
subsequent continuation of this same intent requires a separately reviewed,
explicitly approved one-time recovery; do not reuse the consumed 018 approval.
No third intent is authorised.

Rollback: restore the previous reviewed Worker artifact without changing
database records or claims. Older transport code remains unable to create
checkout, so rollback must not be treated as permission to retry.

Changed files in this fix: `backend/src/revolut.mjs`,
`backend/test/revolut.test.mjs`, `backend/test/revolut-fetch-receiver.test.mjs`,
`backend/review/test-revolut-workerd.mjs`, and this report.
