# NetBud owner dashboard implementation checklist

Production baseline is commit 605d707, deployment 4e3623e7. Keep one checklist here as work continues. The original acceptance list remains authoritative.

| Priority | Capability | Status and resume point |
|---|---|---|
| A | Owner order email composer, order history, safe retries and failed email reminders | Live from 605d707. Order context only. Preserve the worker and history. |
| A | Template editor and safe template tests | In progress. Versioned, owner-only templates over existing factual email content. |
| A | Full notification milestone catalogue, context-based composition and all eligible retries | Pending. Inspect actual transition writers and preserve same-transaction deduplication. |
| B | Invitations, account lifecycle, revocation, granular roles and audit | Pending. Existing owner MFA and fixed role checks remain authoritative. |
| C | Products and services authoring, publishing and checkout parity | Pending. Live public catalogue currently combines static merchandising with the server catalogue. |
| D | Discounts, shipping and public business settings | Pending. Preserve prices, checkout totals and quote credit. |
| E | Manual orders and full quote builder | Pending. Reuse atomic order references, current pricing and immutable quote revisions. |
| F | Tracking, pickup, artwork, projects, customer records and scoped search | Pending beyond existing workflows documented in the two release reports. |
| G | Filtered analytics and six audited exports | CSV exports live from 605d707. Interactive analytics remain. |

Protected systems include PACES, the homepage hero, Stripe configuration, MFA, persistent authentication, customer records, historic order data and financial records. Verify with isolated records and controlled provider responses.
