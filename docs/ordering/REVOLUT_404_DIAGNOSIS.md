# Staging Revolut 404 investigation — 29 November 2026

## Follow-up: immutable hostname and Direct Upload evidence

The owner supplied `https://4c43fd36.netbud-staging.pages.dev` and reports a settings PDF showing the four Text flags correctly configured. The referenced PDF was not available in this task's attached files or found under relevant Cloudflare/NetBud PDF names locally; its contents have not been independently inspected. Treat the saved values as owner-confirmed, not missing setup.

Read-only probes reproduced these actual results:

| Path | Primary staging URL | Immutable 4c43fd36 URL |
| --- | --- | --- |
| `/` | 200 | 200; identical body hash |
| `/admin/` | 200 | 200; identical body hash and Worker-added headers |
| `/api/staging/config` | 200 JSON | 404 empty body |
| `/api/admin/orders` | 401 JSON | 404 empty body |
| `/api/revolut/events` | 404 JSON not_found | 404 empty body |
| `/api/admin/revolut/status` | 404 JSON not_found | 404 empty body |

**Correction to the earlier comparison:** the integration deliberately rejects API requests whose URL origin differs from APP_ORIGIN before dispatching any API handler. With APP_ORIGIN set to `https://netbud-staging.pages.dev`, empty API 404s on the immutable hostname are expected even when the correct Worker is executing. They do not prove static-only deployment, missing Functions or an alias mismatch. The previous suggested immutable-vs-primary status comparison omitted this guard and is withdrawn.

Both hosts' `/admin/` responses carry the exact CSP string generated in backend/entry.mjs, no-store, X-Robots-Tag noindex/nofollow, Referrer-Policy no-referrer and nosniff. The verified ZIP contains no `_headers` file. These results provide evidence of NetBud-like Worker execution on both hostnames, although they are not an independently downloaded script checksum and cannot prove the latest 26-event implementation or exact deployment identity.

The actual bundled-Worker regression test now reproduces immutable-host empty 404s for config/webhook/admin APIs while serving `/admin/` with the Worker-generated headers. **1 compiled-artifact test passed** with synthetic bindings and mocked network I/O. No runtime application code or Cloudflare configuration was changed.

### Current official documentation distinction

The [Direct Upload documentation, Functions section](https://developers.cloudflare.com/pages/get-started/direct-upload/#functions) says dashboard drag-and-drop cannot compile a `functions` folder, then explicitly says prebuilt `_worker.js` is supported by both Wrangler and dashboard drag-and-drop. The [advanced-mode page](https://developers.cloudflare.com/pages/functions/advanced-mode/) presents Git integration in its deployment instructions. This is not sufficient evidence that dashboard upload dropped this prebuilt Worker. No switch to Git integration, new project or replacement deployment is recommended based on that hypothesis alone.

### Remaining account-side verification — read only

No authorised Cloudflare API/CLI management session is available; no browser safety stop was bypassed. The actual deployment object, Functions inventory, Worker download and binding snapshot cannot be read with the available tools. The primary JSON gate 404 remains unresolved; no payment or provider callback success is claimed.

Required next evidence is **Workers & Pages → netbud-staging → Deployments → deployment 4c43fd36 → View details → Functions**. Capture whether Functions are listed, the deployment environment/status/primary assignment and the live request outcome. Start its log stream, then open the primary and immutable webhook URLs in another tab. Provide only deployment ID, requested hostname/path, method, outcome/status and exceptions; omit request headers, secrets and personal data. If no Functions tab is present, capture the deployment details/tabs instead. [Cloudflare's documented Functions-log screen](https://developers.cloudflare.com/pages/functions/debugging-and-logging/#view-logs-in-the-cloudflare-dashboard).

The owner may attach the referenced settings PDF or provide its local path if it includes deployment-specific evidence; no repeated variable changes are requested. Any actual project/deployment change requires the owner's new approval. Existing test order and all 26 webhook subscriptions remain unchanged.

## Finding and confidence

The verified ZIP's Worker routes correctly. No code, ZIP-layout or `_routes.json` defect was reproduced. The live response fingerprint specifically matches the Revolut disabled-gate branch, rather than the generic admin handler or a Pages static-file 404. The remaining account-side root cause—effective binding value/scope, active deployment selection, or a different deployed Worker—cannot be conclusively established without deployment metadata/account read access. Do not ask the owner to resave settings or redeploy the same ZIP again until that distinction is resolved.

The owner supplied the correct observation: **GET returns 405 when Sandbox is enabled, even if REVOLUT_WEBHOOK_APPROVED is false**. `createRevolut` checks ENVIRONMENT and REVOLUT_SANDBOX_APPROVED, then validates the method, and only later checks the webhook approval flag. Therefore a false webhook-only approval flag cannot explain the observed GET 404.

## Actual live evidence

Credential-free HTTPS probes against `https://netbud-staging.pages.dev` returned:

| Request | Status and fingerprint |
| --- | --- |
| GET `/api/staging/config` | 200; correct Supabase origin; guests=false; no secret value recorded |
| GET `/api/admin/revolut` (no final slash) | 401 authentication_required; general API request_id body/header present |
| GET `/api/admin/revolut/unknown` | 404 `{error:not_found}`; no request_id |
| GET `/api/admin/revolut/status` | 404 `{error:not_found}`; no request_id |
| GET `/api/revolut/events` | 404 `{error:not_found}`; no request_id |
| GET `/api/revolut/unknown` | 404 empty body; general integration fallback |
| POST both payment admin routes | 404 `{error:not_found}` |
| POST webhook with intentionally invalid signature | 404 `{error:not_found}`; verifier not reached |

The distinction between `/api/admin/revolut` and `/api/admin/revolut/…` corresponds to the integration's exact prefix dispatch. This is stronger evidence of a Revolut dispatcher being present than public HTML matching. It still does **not** establish the exact deployed script checksum or the latest 26-event implementation. No valid callback, provider connectivity or payment success has been verified.

Under the reviewed code, staging config returning 200 requires ENVIRONMENT to equal the string staging and the admin gate to equal the string true. If that reviewed Worker serves these responses, REVOLUT_SANDBOX_APPROVED is not evaluating to the exact string true on the active deployment. A missing value, false, whitespace or a non-string value produces this 404. This is an inference from behaviour, not a claim to have read the Cloudflare variable. The owner reports the saved setting is true; deployment-specific evidence is required to explain the disagreement.

## Exact ZIP and compiled-Worker inspection

Reviewed artifact: `.cache/netbud-release-12f3c647-cf32-4a71-a658-27c55a3ef3d4/netbud-staging-upload.zip`.

- 190 files; root-level `_worker.js` and `_routes.json` exist.
- Root Worker SHA-256: **7c685505d316d926e7c0be400bdb4fd89c7b50f7ffb438d36cb5f9781abc8bf0**. ZIP entry bytes match the reviewed Worker file/hash.
- `_routes.json` includes `/api/*`, with an empty exclude list. No API-specific exclusion was found.
- ZIP paths use forward slashes, with no Windows backslash-path defect.
- The generated inert `wrangler.json` is **outside the ZIP**. Its false defaults are not uploaded by the documented dashboard ZIP workflow and cannot by themselves override dashboard bindings. A separate CLI deployment using that file would be a different operation; no such authenticated CLI session is available here.
- The Worker bundles the integration and 26-event handler. No environment values are baked into its source; flags are read from the request-time env object.

Executed the exact reviewed bundled Worker locally with synthetic bindings and no real network calls:

| Synthetic runtime | Actual bundled result |
| --- | --- |
| Sandbox=true, webhook=true, GET callback | 405 method_not_allowed |
| Sandbox=true, webhook=false, GET callback | 405 method_not_allowed |
| Sandbox=false, missing, boolean true or string `true ` | 404 not_found |
| Enabled unauthenticated admin POST | 401 authentication_required |
| Enabled invalid-signature webhook POST | 401 invalid_webhook |
| Enabled correctly test-signed payout/future event | 200 received/ignored; no financial provider requests |

The new regression test `backend/test/revolut-artifact.test.mjs` builds an allowlisted package, imports its actual bundled Worker and asserts these behaviours. **1 test passed**. The existing 155-test backend suite passed in the preceding task; it was not rerun or represented as a new full-suite execution here. No runtime application files changed, so no corrected replacement artifact is justified by current evidence.

## Exact non-secret evidence required

No authorised Cloudflare connector, Wrangler OAuth session or Cloudflare API credential is available. The stopped account-browser automation was not retried. Reading `/_worker.js` from the public website intentionally returns 404 and is not a deployed-code download mechanism.

Please provide these screens or the equivalent non-secret details, without changing settings:

1. **Workers & Pages → netbud-staging → Deployments → the current Production deployment serving netbud-staging.pages.dev → deployment details.** Include deployment ID, unique immutable `https://<deployment>.netbud-staging.pages.dev` URL, creation time/status, environment label and primary-domain assignment. This lets us compare the immutable deployment with the primary alias and identify an old/wrong primary deployment.
2. **The same project → Settings → Variables and Secrets**, including the environment selector and the displayed Text values/types for only ENVIRONMENT, STAGING_ADMIN_APPROVED, REVOLUT_SANDBOX_APPROVED and REVOLUT_WEBHOOK_APPROVED. Crop all unrelated values and do not reveal any encrypted secret. If the deployment details has a bindings snapshot, include those same four non-secret bindings there: a project setting is not proof of the active deployment's snapshot.
3. If the current deployment's **Functions/Worker** screen offers source viewing/downloading, provide the deployed bundled `_worker.js` or its locally computed SHA-256. Do not send an entire environment export or API token. If no source download is available, send that screen's runtime/function/deployment metadata; the checksum comparison remains explicitly blocked rather than inferred from HTML.

Do not infer alias/deployment identity from different API statuses across hostnames: the follow-up above documents the APP_ORIGIN guard. Compare deployment metadata and, where available, downloaded script hashes. A reviewed script hash combined with the primary-origin JSON gate 404 would isolate the effective binding check; a different hash requires inspecting that actual script before any deployment change.

## Preserved state

No account settings, subscriptions, deployment, database records, prices or live NetBud pages changed in this investigation. All 26 subscriptions remain owner-controlled. Existing approved test order **a40d46d7-c5a1-4db9-8289-2756f9dbaddb** is the only order to use; no new fixture was created.

After the mismatch is resolved, first verify GET callback=405, unauthenticated admin POST=401, invalid callback signature=401. Only then use the existing owner payment page, that UUID, balance payment and blank quote-item field for the A$39 Sandbox checkout. Genuine provider data and a signed callback must both be verified before claiming success. Never relax guards to obtain those status codes.

Official Cloudflare references: [advanced-mode Worker routing](https://developers.cloudflare.com/pages/functions/advanced-mode/), [binding environments](https://developers.cloudflare.com/pages/functions/bindings/), [routing configuration](https://developers.cloudflare.com/pages/functions/routing/).
