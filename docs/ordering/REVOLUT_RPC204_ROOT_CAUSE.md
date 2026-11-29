# Confirmed second-attempt failure and local fix

29 November 2026. Read-only hosted investigation; no new payment, deployment, hosted SQL change or financial update was performed.

Intent `e8cd1ab2-5d91-47b6-a754-279dca86cded` remains dispatching, AUD 3900, provider_order null. There are still exactly two intents for the approved test order and no recorded provider events/transactions for this intent.

## Confirmed cause

Supabase gateway logs at 2026-11-29 09:03:51 UTC (20:03:51 Sydney) show:

1. POST `/rest/v1/rpc/netbud_revolut` returned 200 (reservation).
2. POST `/rest/v1/rpc/netbud_revolut_diagnostic` returned 204.
3. POST `/rest/v1/rpc/netbud_revolut_diagnostic` returned 204.

Private audit entries show create_started, then create_failed with backend_unavailable. The diagnostic function returns VOID, for which PostgREST correctly returns HTTP 204 with no body. The repository adapter unconditionally called response.json(), converting that successful audit write into an exception. The first exception interrupted the awaited create_started diagnostic **before the Revolut fetch invocation**. The catch attempted another diagnostic, which succeeded as a write but failed again in the adapter, skipping the uncertainty-state update. This is an application adapter/error-handler defect introduced by the diagnostic integration, not a demonstrated Merchant authentication rejection.

No Merchant request/response occurred along this code path. No provider ID/URL, payment, or successful reconciliation is recorded. Cloudflare outbound logs and a new independent Revolut account-list call were unavailable through connected tools; no claim is made to have inspected those. The confirmed stop point follows from actual gateway/audit evidence and the deployed request sequence.

## Local fix

`backend/src/repository.mjs` now accepts 204 only for the known VOID diagnostic RPC. Data-returning RPCs still reject missing/invalid JSON. `backend/src/revolut.mjs` prevents failure logging from skipping the independent uncertainty write. The proposed build identifies itself as `sandbox-rpc204-20261129`.

200 local backend tests passed, zero failures/skips. New transport-level regression tests reproduce an actual empty 204 Response through the adapter, verify one mocked provider POST after correction, reject 204 for data RPCs, and prove an existing dispatching intent is not automatically retried. The prior tests used a direct SQL fixture adapter and did not exercise the PostgREST 204 transport boundary; this gap is now covered.

## Proposed continuation — NOT applied

Deploying the parser fix alone does not resume the dispatching intent. Normal reservation correctly returns should_create=false, so repeated checkout clicks would still show awaiting reconciliation.

`backend/review/018_revolut_resume_204.sql` proposes a guarded continuation of the **same** intent through the existing owner/MFA-protected checkout path. It requires a separate private approval audit entry, unchanged dispatching/no-provider state, diagnostic evidence of the pre-provider failure, and absence of provider response/event/transaction evidence. A row-locked immutable claim allows only one continuation. No new intent or payment-status override is added; the no-third-intent trigger remains active.

018 SHA-256: `9082ee80f5e733af179f1c9d4336c933d361c9a3605f928760953905b568400c`.
`backend/review/approve-existing-intent-resume.sql` prepares the specific audit authorisation for e8cd1ab2-5d91-47b6-a754-279dca86cded. Neither file was executed on staging.

After separate owner approval: deploy/verify the new version and security responses first, apply the reviewed continuation patch, then authorise the same intent once. The existing dashboard checkout button can then continue that intent. No third intent, new API key, subscription change or production activation is required. If anything fails, stop and inspect the new diagnostics rather than reclaiming the continuation.

## Prepared artifact and rollback

190-file ZIP: `.cache/netbud-release-bdebe399-f863-4690-b22a-c3d77eeacefb/netbud-rpc204-fix.zip`.
SHA-256: `a86206e3abc4c5ddc472701f5e94c565c6267eaa7de0c351783249b8dd436381`.
Only `_worker.js` differs from the previously deployed recovery package; no frontend, routing or configuration change is included. No deployment has occurred.

Rollback: keep the continuation unauthorised until the fixed build is verified. Revert to the preceding reviewed artifact if necessary; do not delete audit/financial history, reopen the old intent, clear the one-attempt guard or create a third intent. If a continuation has already been claimed, never unclaim it; investigate its captured outcome. Production payments/public ordering and all 26 webhook subscriptions remain unchanged.
