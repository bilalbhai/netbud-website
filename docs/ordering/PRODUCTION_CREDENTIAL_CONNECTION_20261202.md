# Production credential connection — 2 December 2026

The owner explicitly approved a Stripe key with Checkout Sessions read/write plus read-only account, Payment Intent, charge/refund and dispute access, encrypted in Cloudflare netbud-production, and database access for the private notification worker.

## Stripe

The authenticated NetBud LIVE dashboard confirmed the prepared five-permission scope: Accounts Read, Charges and Refunds Read, Checkout Sessions Write, Payment Disputes Read, Payment Intents Read. Creation was submitted once under **NetBud production hosted checkout**, but Stripe requires an owner email verification link before completing issuance. No issued key or successful connection is claimed. No Checkout Session, charge or refund was requested.

## Database credential handling

Opening an existing legacy Supabase key tab unexpectedly included its service credential in tool accessibility output. The value was not copied into source or repeated in this report/chat, but it must be treated as exposed in the tool record. The legacy key has **not yet been disabled**: deactivation waits for verified deployment with its replacement. Do not revisit or print that legacy screen.

The existing modern Supabase server key was captured privately from its masked reveal control and saved encrypted as SUPABASE_SERVICE_ROLE_KEY in Pages netbud-production and the private netbud-production-operations Worker. No new Supabase account, password or signing key was created; no owner role/MFA setting changed. The temporary variable and clipboard were cleared. Pages needs a deployment to receive the replacement binding; the Worker secret/config save deploys its version immediately. No raw value belongs in reports, code, logs or chat.

The Worker also has a unique encrypted rate-limit secret and exact production project/origin bindings. Controlled operations are approved, but TRANSACTIONAL_EMAIL_ENABLED=false and public notifications remain unapproved. Only the owner's address is allowlisted for eventual controlled delivery testing. No cron trigger has been added and real notification delivery has not been verified.

## Confirmed code defect and correction

The shared repository transport allowlist omitted netbud_stripe_live, netbud_stripe_live_history and netbud_stripe_dispute_review. Their handlers and SQL existed, but real transport would reject those names as Unknown operation. Added exactly these reviewed RPCs; arbitrary/alias/path-injected names remain denied. This was found before payment activation and affected no real financial records.

Modern opaque sb_secret credentials now use the apikey header without pretending to be a JWT. Legacy JWT bearer handling remains compatible during transition. Regression tests exercise the real repository transport with a mocked HTTP boundary, rather than injecting a repository that hides the allowlist.

## Safe continuation

Deploy the corrected allowlisted artifact with ordering/payments disabled. Verify production readiness and customer-session access against the modern key. Verify the private cron-only Worker has no public URLs and test its database access before scheduling. Then retire the exposed legacy API credential without rotating JWT signing keys or changing owner authentication. If any replacement connection fails, do not disable the currently working key or open public ordering.

Finish the provider-required Stripe owner verification before key issuance; no key/token is requested in chat. Genuine LIVE webhook and payment acceptance, recovery, tax configuration, artwork handling and protected owner operations remain separate launch gates.

## Actual deployment and verification

- Corrected source `95135a3` deployed to Pages netbud-production as **f2bda0c2-902c-40f9-9f56-226a0104b544**. Dashboard success and refreshed primary deployment identity were verified.
- ZIP: `.cache/netbud-production-95135a3.zip`, 198 allowlisted files, all entry hashes matched the reviewed manifest. SHA-256: **efc7c5f2cab4e918b61c4d7944e8d354a322d7e333b6f6802026090a7c4fe602**. Main marketing tree remains origin/main; no private sources or credentials are included.
- **338/338 backend tests passed**, zero failures/skips, with mocked/synthetic providers. Focused real-repository transport/handler/operations checks also passed 16/16.
- **15 actual hosted boundary/source checks passed** after deployment. `/api/production/readiness` returned **HTTP 200 / ready=true** against the real production database using the replacement modern key. Ordering, payment and protected admin gates remain closed. No order, payment or email was created.
- The private operations Worker has the modern server key, unique encrypted rate-limit secret, exact project/origin configuration and owner-only eventual recipient allowlist. Configuration deployment **a6ac8777** is active with **No URLs enabled**. The **Every 5 minutes** cron schedule was saved and verified. `TRANSACTIONAL_EMAIL_ENABLED=false`; no notification-send claim is made. A successful actual scheduled invocation has not yet been verified.
- The existing private Worker code was not changed by the attempted editor preparation: source comparison remained the original 13,008 characters and Deploy was disabled. The new 13,129-character local bundle is prepared, SHA-256 `5e556be07589900f9556ddf31b6f2caa0bcaf9e94568254a36b98f4c0d8fbf80`. Do not claim that bundle was deployed.
- Legacy API-key deactivation was **not executed**. Automatic approval review stopped the confirmation because Supabase warns of compatibility effects on other integrations; explicit approval was requested. The exposed legacy credential therefore remains a security blocker until retired. No signing-key, password, MFA, role or financial-history change was made.

Rollback: disable new ordering/payment flags (already off) and use a reviewed prior application artifact if needed, but retain the modern encrypted database credential rather than reintroducing the exposed legacy key. Do not reverse immutable database history. Stop private scheduling by removing its cron or setting SCHEDULER_APPROVED=false. No DNS, email-routing, PACES or live marketing change occurred.

Reference: [Supabase API keys and migration guidance](https://supabase.com/docs/guides/getting-started/api-keys). Modern and legacy API credentials can coexist; retiring the API keys is distinct from rotating JWT signing keys. Other legacy consumers must be checked, as the dashboard warning states.

## Approved retirement completed — supersedes pending status above

The owner separately approved disabling legacy API keys and then revoking the previously used HS256 signing key after the confirmation disclosed that disabled API keys can remain valid as JWTs. Both actions completed on **netbud-production only**:

- Legacy anon/service_role API keys: disabled; the dashboard offers **Re-enable JWT-based API keys**.
- Previously used HS256 key `0578622d-5adf-4749-bec4-1e409a0e2a7c`: **Revoked**; dashboard states it is no longer used to verify/sign JWTs.
- Current ECC/P-256 key `da2c3cfd-e899-4114-b90d-6bb44560922f`: unchanged and still Current. No new signing key, password, owner account, role or MFA factor was created or modified.
- Real production database readiness returned **HTTP 200 / ready=true** after API-key disablement and again after previous-key revocation.
- The existing customer session restored and showed its private empty order history without requesting another code.
- Fresh hosted database counts remain **0 orders, 0 payments, 0 LIVE attempts, 0 LIVE receipts**. Supabase read-only connector access continues working.

Do not re-enable the exposed legacy credential as a rollback. Restore application code only with the modern encrypted key. Current ECC sessions are the supported authentication path; any old HS256 token is intentionally no longer trusted. No unknown external integration was exercised, so no claim is made about such a consumer.

Stripe's **Send verification** action completed once and the dashboard now says **Check your email**, with its account-email Gmail link. The owner must open Stripe's verification link on the same browser/device before key issuance can finish. No code, password or key is requested in chat. Do not create a second key request or resend unnecessarily.

The latest refreshed private Worker observability view still shows **0 success / 0 errors / No events found**. Scheduling is configured but actual execution/database connectivity from that worker is not yet independently verified. It must not be reported as a working notification service; email sending remains off.
