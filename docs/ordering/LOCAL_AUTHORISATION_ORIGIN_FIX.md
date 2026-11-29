# Local Cloudflare authorisation form: origin fix

The local credential page set Referrer-Policy to no-referrer while requiring an exact Origin on its ordinary HTML form POST. Under the Fetch Standard, a non-CORS form/navigation POST with this policy can serialize Origin as null, which our server correctly refused. The policy on this credential form was a mistake; accepting null would be the wrong fix. [Fetch Standard Origin algorithm](https://fetch.spec.whatwg.org/#append-a-request-origin-header).

Local fix:

- Use Referrer-Policy same-origin, preserving same-origin form provenance without sending cross-site referrers.
- Accept only the exact localhost or 127.0.0.1 Host names on the server's actual listening port.
- Require POST Origin to match that specific request Host, not either alias indiscriminately.
- Continue denying missing/null/foreign/cross-alias origins, cross-site requests, spoofed Host headers and invalid CSRF values.
- Keep the socket bound to 127.0.0.1, masked input, no-store, CSP form-action self, frame restrictions, bounded body and single-use authorisation.

The local server was restarted on port 52902. Actual HTTP GETs using localhost and 127.0.0.1 both returned 200, same-origin policy and masked input. Six local HTTP/metadata tests passed with synthetic credentials; no Cloudflare calls were made by those tests. Those checks exercise successful form POSTs on both aliases and all the denial cases above.

An isolated headless Chrome test was rejected by automatic approval review under the earlier browser-automation stop. No alternate browser automation was attempted. Browser behaviour is supported by the standards-based diagnosis and direct HTTP tests, not a claimed automated Chrome success.

The owner must open a fresh form page after restart, because a previously loaded page contains the old policy and CSRF token. No terminal command, Cloudflare settings edit or ZIP upload is required. Token entry remains in the masked local form only. After successful authorisation, the reviewed two-GET Cloudflare checker runs automatically and saves only its sanitised comparison for agent inspection. No credential is requested in chat or persisted.

No deployed NetBud application, Supabase record, webhook subscription, payment gate or existing A$39 order was changed by this local fix.

Full local backend regression after this fix: **165 tests passed, zero failures/skips**. The live local credential server is awaiting owner authorisation; no real Cloudflare comparison is claimed before the reviewed checker completes.
