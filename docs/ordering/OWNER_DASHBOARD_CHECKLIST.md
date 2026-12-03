# NetBud owner dashboard implementation checklist

The original and follow-up briefs remain the acceptance checklist. Current production serves commit `13476e8`, Pages deployment `f3e49581` at [NetBud Admin](https://www.netbud.com.au/admin/). The private notification worker runs version `91cde613-21de-45cb-b552-995096aad144`.

## Implementation state

| Priority | Capability | Frontend | Backend | Tested | Live | Resume point |
|---|---|---|---|---|---|---|
| A | Editable transactional email templates for seven notifications | Yes | Yes | Yes | Yes | Drafts, publishing, restoring a version or defaults, and two preview widths. The latest 50 versions are shown. Extend the supported events and approved variables as additional canonical notifications become available. |
| A | Owner-controlled test emails | Yes | Yes | Mock and hosted database access | Yes | Test messages use fictional data and the verified owner address. Actual external delivery remains to be verified by an intentional test. |
| A | Automated shipment and production email notices | Yes | Yes | Yes | Yes | Covers production start, ready to dispatch, shipped, ready for pickup, collected and tracking corrections. Remaining coverage includes manual delivery confirmation, artwork/proof milestones and full project lifecycle. |
| A | Personalised order email, customer-scoped history and retry | Partial | Partial | Yes | Yes | Customers with linked orders can open the existing order composer. Customer-only, project and quote entry points remain. Safe manual retries cover composed or snapshotted milestone messages. Extend to other types only after persisting suitable retry content. |
| A | Email delivery history and failure alerts | Partial | Partial | Yes | Yes | Order-linked history, failure alerts, exact new attempted subjects and sanitised provider failure categories. Older rows can lack subjects or attempt details. |
| B | Existing staff lifecycle and activity | Yes | Yes | Yes | Yes | Owner can edit display name and existing role, suspend, reactivate, revoke NetBud sessions, remove staff access and view recent audited employee actions. Roles remain the existing fixed ones. |
| B | Invitations, staff account creation/deletion, custom roles and individual permissions | No | No | No | No | Implement verified invitation onboarding, exact Auth UUID binding and AAL2 enrollment before granting app access. Build and test granular enforcement against each scoped backend action. Staff removal currently retains the Auth identity and business history. |
| C | Products and services authoring and publication | No | No | No | No | Build owner-managed entries and publication while keeping the public shop and server catalogue in sync. Cover media, options, eligibility, pricing, drafts, publication and archiving. |
| D | Discounts, shipping and public business settings | No | No | No | No | Change estimate, order creation and payment reservation together so totals use the same authoritative rules. Preserve existing prices, shipping and preview credit. |
| E | Manual orders | No | No | No | No | Reuse atomic order references, existing customer and address validation, authoritative basket pricing and idempotent order creation. |
| E | Full quotation builder | Partial | Partial | Existing workflow | Existing workflow | Existing order-linked quotes. Multi-item drafts, terms, customer acceptance and rejection, and review of credit behaviour remain. |
| F | Tracking, pickup, artwork, projects, customer records, enquiries and search | Partial | Partial | Partial | Partial | Manual corrections update the recorded tracking number and queue an email. Dedicated pickup scheduling, manual delivery confirmation, artwork and project workflows, full customer editing, enquiry operations, global search and attention queue remain. |
| G | Six audited CSV exports | Yes | Yes | Yes | Yes | Existing 500-row paging and filters remain. Interactive date-range analytics, product and customer statistics, AOV and preview conversion remain. |

## Release evidence

- `d6b9bb6` / `acf60930` introduced versioned email templates, fulfilment notifications and tracking corrections.
- `8d1f3cd` / `393af92b` added staff lifecycle and immediate rejection of revoked NetBud staff sessions at the authorization gate.
- `1609d18` / `f344f384` added customer-linked email history and safe milestone retries.
- `13476e8` / `f3e49581` records email subjects and sanitised failure reasons for new non-OTP dispatch attempts.
- The consolidated regression run passed **85** tests. The last dispatch diagnostics change separately passed **27** email and notification checks, overlapping the consolidated suite. Synthetic dashboard tests passed at **375, 768 and 1440 px** for template drafts, publishing and preview, staff activity and revocation, customer-linked history, exports and existing order tools.
- Hosted SQL verified template/staff reads for the existing verified owner, guarded staff sessions, active fulfilment trigger, private template data and restricted RPC execution. No live staff member was modified in testing.
- The live dashboard HTML and Javascript matched the final reviewed artifact and anonymous admin requests returned HTTP 401 with no-store caching. Live catalogue price and shipping checks matched the pre-release settings. The final homepage file matches the previous release byte for byte.
- No real customer email, test owner email, production test order or live payment was created. Hosted tests did not use a real authenticated browser or exercise actual email delivery.
- Rollback the Pages presentation to deployment `4e3623e7` if necessary. Keep the updated notification worker while pending test or templated messages still need to be processed. Do not remove publication history, mail rows or staff revocation records.

[Synthetic template editor](screenshots/owner-dashboard/mail-templates-1440.png) · [Mobile template editor](screenshots/owner-dashboard/mail-templates-375.png) · [Synthetic staff management](screenshots/owner-dashboard/staff-management-1440.png) · [Synthetic customer history entry](screenshots/owner-dashboard/customer-email-1440.png)
