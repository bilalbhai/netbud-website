# NetBud production release — actual outcome

29 November 2026, Australia/Sydney.

## Verdict

**PUBLIC MARKETING WEBSITE — LIVE. FULL ORDERING/PAYMENT LAUNCH — BLOCKED.**

The owner approved production release of verified website changes while unverified integrations remain disabled. Released only the public marketing/enquiry candidate from current main. Did not merge the unfinished backend or PR #8.

- Production: https://netbud.com.au (www also verified).
- Release PR: https://github.com/bilalbhai/netbud-website/pull/9 — merged.
- Tested candidate: `568a153299092e6750a976486c40f54da9cb325b`.
- Deployed merge: `2dcb001b8529e4844d4ae79b44d2e64314df7256`.
- Successful deployment: https://github.com/bilalbhai/netbud-website/actions/runs/46257982906.
- Previous production baseline: `a5eb696fde648c59cc31389d5b8c9157c81acae7`.

## What shipped

Consistent generated assets and cache fingerprints, Windows/Linux generated-file line-ending rules, corrected public build/test boundaries, and an explicit privacy hold on unverified Google analytics. Both analytics flags are false; the existing GTM and GA4 IDs remain unchanged. Privacy copy accurately describes the hold. Analytics was not represented as live or silently left enabled.

The existing marketing pages, shop catalogue, advertised prices, quote basket, contact details, FormSubmit enquiries and original animation controllers are preserved. No redesign, price change, Sandbox credential, backend, SQL, admin, guest checkout or payment implementation was included. PACES content and assets remain unchanged.

Production uses the existing GitHub Pages deployment. No Cloudflare production project, DNS, nameserver, domain, MX or email-routing change was made. No paid service was added.

## Tests executed

Before release: 68 form checks, 18 hero checks, 15 motion checks (**101 existing checks**); **428 growth checks**; **486 browser checks** at 375, 430, 768, 1024 and 1440 px. All passed. Google/FormSubmit calls in automated journey tests were intercepted.

After deployment:

- GitHub Pages deployment completed successfully for the exact merge commit.
- **31 live public page/sitemap routes and 47 referenced assets returned HTTP 200**.
- Five released files matched the candidate exactly after line-ending normalisation: configuration, generated main JS, homepage, contact page and privacy page.
- HTTPS apex and www worked; www resolves to the apex website.
- Eight private/ordering/payment paths returned **404**, including admin, checkout, tracking, payment, Worker source, private SQL and payment APIs.
- Live browser checks passed at all five widths: real website pages, responsive layout, visible phone/email and one intercepted contact submission at each width.
- Live browser test: **5 mocked enquiries, 0 actual enquiries sent, 0 analytics requests**. Actual mailbox delivery was not retested; the owner's earlier activation/receipt confirmation is retained.

Evidence remains in ignored local workspace files: `.cache/netbud-production-browser-tests.txt`, `.cache/netbud-production-live-browser.json`, `.cache/netbud-production-live-http.json`. The tested source is on PR #9.

## Sandbox and remaining blockers

The last verified authenticated Revolut Sandbox lookup returned HTTP 200 with a complete empty list in the checked window. A NEW fresh authenticated lookup remains required by the owner's continuation conditions. Browser automation stopped because it could not confidently verify the current Windows browser URL. That stop was not bypassed and no stale result was substituted for the required fresh lookup.

Read-only Supabase checks after this release confirm existing intent `e8cd1ab2-5d91-47b6-a754-279dca86cded` remains uncertain, AUD 3900, with no provider ID, checkout link, recorded event or transaction, exactly two existing intents, and the proposed transport continuation not applied. No third intent, provider creation, financial update or subscription change occurred.

**Payments, guest ordering, transactional emails, OTP, uploads and the unfinished production backend remain disabled/absent.** Genuine Sandbox checkout completion, signed callback and reconciliation are not yet verified. Production payment activation additionally needs independently verified Merchant access, production authentication/OTP/recovery, operational and legal/tax gates and explicit activation approval. All 26 existing webhook subscriptions remain untouched.

Analytics remains off until the Google account/container privacy settings and consented real traffic are independently verified. No Google tag was published. Public legal/tax copy was retained; seller/trading-name relationship, offer-specific tax classifications and legal review remain outstanding. Existing hosting-provider suitability restrictions also remain for owner/provider resolution; a code deployment does not settle hosting terms or constitute legal/tax certification.

## Rollback and next action

If a public regression is confirmed, prepare a targeted revert of PR #9 against the recorded prior baseline and deploy through the same Pages pipeline. **Keep the analytics privacy hold false** while reverting public assets; do not inadvertently restore unreviewed tracking. Rebuild fingerprints and rerun affected checks. No database rollback, reset, outbox replay or payment-state edit is involved.

No upload or production setup action is needed: the marketing website release is complete. To continue the Sandbox test, obtain the required fresh read-only provider result, recheck the existing intent and apply only the previously approved exact continuation SQL if every condition still passes. Do not ask the customer to pay until that guarded continuation is confirmed ready.
