# NetBud owner dashboard implementation checklist

The original and follow-up briefs remain the acceptance checklist. Current production serves commit `af41af1`, Pages deployment `070bcf70` at [NetBud Admin](https://www.netbud.com.au/admin/). The private notification worker remains on version `91cde613-21de-45cb-b552-995096aad144`.

## Implementation state

| Priority | Capability | Frontend | Backend | Tested | Live | Resume point |
|---|---|---|---|---|---|---|
| A | Editable transactional email templates for seven notifications | Yes | Yes | Yes | Yes | Drafts, publishing, restoring a version or defaults, and two preview widths. The latest 50 versions are shown. Extend the supported events and approved variables as additional canonical notifications become available. |
| A | Owner-controlled test emails | Yes | Yes | Mock and hosted database access | Yes | Test messages use fictional data and the verified owner address. Actual external delivery remains to be verified by an intentional test. |
| A | Automated shipment and production email notices | Yes | Yes | Yes | Yes | Covers production start, ready to dispatch, shipped, ready for pickup, collected and tracking corrections. Remaining coverage includes manual delivery confirmation, artwork/proof milestones and full project lifecycle. |
| A | Personalised order email, customer-scoped history and retry | Partial | Partial | Yes | Yes | Customers with linked orders can open the existing order composer. Customer-only, project and quote entry points remain. Safe manual retries cover composed or snapshotted milestone messages. Extend to other types only after persisting suitable retry content. |
| A | Email delivery history and failure alerts | Partial | Partial | Yes | Yes | Order-linked history, failure alerts, exact new attempted subjects and sanitised provider failure categories. Older rows can lack subjects or attempt details. |
| B | Existing staff lifecycle and activity | Yes | Yes | Yes | Yes | Owner can edit display name and base role, suspend, reactivate, revoke NetBud sessions, remove staff access and view recent audited employee actions. Removing staff access retains the linked Auth identity and business history. |
| B | Staff invitations, custom roles and individual permissions | Yes | Yes | Synthetic plus hosted access checks | Yes | The owner creates and privately shares an expiring invitation. Acceptance requires a verified matching email, the bound Auth identity where one exists, and fresh TOTP/AAL2. Custom roles and per-person checkboxes narrow existing role permissions. Permission checks also run in the database. A real staff invitation has yet to be exercised end to end. |
| B | Safe permanent staff identity deletion | No | No | No | No | Define how to handle identities also used by customers before adding any destructive operation. Preserve order and audit history. Existing staff access can already be removed and sessions revoked. |
| C | Products and services authoring and publication | Yes | Yes | Synthetic plus hosted access checks | Yes | Products & Services supports descriptions, categories, uploads and previews, prices, fixed/quoted listings, named variations, drafts, publication, disabling and archiving. Published entries use the same price and availability records as new checkout estimates and orders. The two existing NFC designs retain their separate artwork flows and cannot receive variants yet. Homepage Preview retains its dedicated A$50 workflow. Live authenticated image upload has not been exercised. |
| D | Discounts, shipping and public business settings | No | No | No | No | Change estimate, order creation and payment reservation together so totals use the same authoritative rules. Preserve existing prices, shipping and preview credit. |
| E | Manual orders | No | No | No | No | Reuse atomic order references, existing customer and address validation, authoritative basket pricing and idempotent order creation. |
| E | Full quotation builder | Partial | Partial | Existing workflow | Existing workflow | Existing order-linked quotes. Multi-item drafts, terms, customer acceptance and rejection, and review of credit behaviour remain. |
| F | Tracking, pickup, artwork, projects, customer records, enquiries and search | Partial | Partial | Partial | Partial | Manual corrections update the recorded tracking number and queue an email. Dedicated pickup scheduling, manual delivery confirmation, artwork and project workflows, full customer editing, enquiry operations, global search and attention queue remain. |
| G | Six audited CSV exports | Yes | Yes | Yes | Yes | Existing 500-row paging and filters remain. Interactive date-range analytics, product and customer statistics, AOV and preview conversion remain. |

## Resume point

Continue Group D from catalogue release `af41af1`. Keep estimate and order creation on the same server-side business rules and extend the existing payment safeguards for any discount. Continue Groups E–G from the table and retain the pending real staff onboarding check and safe identity deletion.

## Release evidence

- `d6b9bb6` / `acf60930` introduced versioned email templates, fulfilment notifications and tracking corrections.
- `8d1f3cd` / `393af92b` added staff lifecycle and immediate rejection of revoked NetBud staff sessions at the authorization gate.
- `1609d18` / `f344f384` added customer-linked email history and safe milestone retries.
- `13476e8` / `f3e49581` records email subjects and sanitised failure reasons for new non-OTP dispatch attempts.
- `44d9dc1` / `d18c9e5d` released secure staff invitations and granular permissions. Production Supabase applied `staff_custom_roles` and `staff_secure_invites`. Hosted read-only checks verified existing owner access, RLS on both new tables, restricted staff RPCs and revoked direct access to the superseded RPCs.
- `af41af1` / `070bcf70` released the catalogue editor and published storefront projection. The production catalogue fingerprint matched before and after the migration. The live public catalogue returned 18 entries, unauthenticated admin access returned 401, and a non-public media URL returned 404. The live NFC Business Card shipping estimate remained A$70.94, including A$14.95 shipping. The homepage matched the previous deployment byte for byte.
- Catalogue release passed **25 automated checks** across catalogue, staff access and checkout. Mocked Chrome tests passed at **375, 768 and 1440 px** for image selection and upload, draft preview, publication, variant selection, checkout and removal of unavailable basket items. The customer-checkout tests now use a valid fictional Australian phone fixture to exercise production contact validation.
- The staff release passed **38 targeted automated checks** across staff authentication, database permissions, sessions and admin regression coverage. Synthetic browser checks passed at **375, 768 and 1440 px**, including the invitation, role and individual-permission controls. The earlier dashboard release passed **85** consolidated checks and **27** overlapping email and notification checks.
- The live dashboard HTML and staff JavaScript matched the reviewed artifact. Anonymous requests to the admin session, staff permissions, staff invitations and staff session endpoints returned **HTTP 401** with `Cache-Control: no-store`. The homepage matched the previous release byte for byte.
- No real invitation, customer or owner test email, production test order or live payment was created. Hosted verification did not exercise authenticated staff enrolment or actual email delivery.
- If the staff interface needs rollback, restore Pages deployment `f3e49581`. Retain the additive database migrations and access restrictions. Preserve staff audit history, existing orders and queued messages.

[Synthetic template editor](screenshots/owner-dashboard/mail-templates-1440.png) · [Mobile template editor](screenshots/owner-dashboard/mail-templates-375.png) · [Synthetic staff management](screenshots/owner-dashboard/staff-management-1440.png) · [Synthetic customer history entry](screenshots/owner-dashboard/customer-email-1440.png)
