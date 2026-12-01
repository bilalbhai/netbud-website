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
