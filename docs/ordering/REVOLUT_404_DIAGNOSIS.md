# Staging Revolut 404 investigation — 29 November 2026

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

Once the immutable URL is known, probe it directly and compare GET callback behaviour with the primary alias. A 405 on the immutable URL and 404 on the primary alias identifies a deployment/alias mismatch. A matching reviewed Worker hash with 404 isolates effective bindings. If the hash differs, inspect the actual deployed script before changing any gates. These are conditional fixes, not a claim that one has already been proved.

## Preserved state

No account settings, subscriptions, deployment, database records, prices or live NetBud pages changed in this investigation. All 26 subscriptions remain owner-controlled. Existing approved test order **a40d46d7-c5a1-4db9-8289-2756f9dbaddb** is the only order to use; no new fixture was created.

After the mismatch is resolved, first verify GET callback=405, unauthenticated admin POST=401, invalid callback signature=401. Only then use the existing owner payment page, that UUID, balance payment and blank quote-item field for the A$39 Sandbox checkout. Genuine provider data and a signed callback must both be verified before claiming success. Never relax guards to obtain those status codes.

Official Cloudflare references: [advanced-mode Worker routing](https://developers.cloudflare.com/pages/functions/advanced-mode/), [binding environments](https://developers.cloudflare.com/pages/functions/bindings/), [routing configuration](https://developers.cloudflare.com/pages/functions/routing/).
