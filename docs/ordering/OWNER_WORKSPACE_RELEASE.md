# NetBud owner workspace release

The redesigned workspace is available at [NetBud Admin](https://www.netbud.com.au/admin/). The production commit is `26ec8fc` and the Cloudflare Pages deployment is `351636bd`. The private notification worker deployed version `63fe4b38-279c-4648-a338-8d8e083165f0`.

| Feature | Implemented | Tested | Live | Coverage |
|---|---|---|---|---|
| Responsive workspace, grouped navigation and section persistence | YES | YES | YES | Existing permitted sections, using the URL hash. |
| Order search, responsive order list and detail shortcuts | YES | YES | YES | Existing scoped search and actions. Unified cross-record search and expanded filters are outstanding. |
| Overview, recent orders and 24-hour review reminders | YES | YES | YES | Figures use the existing overview query. Review reminders cover received orders returned by the list query. This is not a full milestone queue. |
| Customers, staff, enquiries and reports navigation | YES | YES | YES | Existing records and controls. The expanded CRM, role editor and staff lifecycle are outstanding. |
| Owner role display and permission boundaries | YES | YES | YES | Super Administrator is the display name for the existing server-authorised owner role. Live anonymous denial verified. An authenticated production MFA session was not exercised in this release. |
| Customer order-received and order-accepted wording | YES | YES | YES | Existing outbox and scheduler. The initial notice states the 24-hour review commitment. Rendering and notification protections tested in isolation. Real delivery not exercised. |
| Notification status counts | YES | YES | YES | Uses recorded outbox counts. Per-message history, retries and template publication are outstanding. |
| Complete milestones, task and artwork workflow | NO | NO | NO | Expanded workflows are outstanding. Existing order, proof and homepage preview actions are retained. |
| New custom roles and secure staff invitations | NO | NO | NO | The existing role/status actions and invitation drafts remain available. |

## Fifteen business capabilities

The checklist identifies delivery against the requested full capability. Existing operations are identified separately from new work.

| Capability | Implemented | Tested | Live | Limitation |
|---|---|---|---|---|
| 1. Add products and services | NO | NO | NO | Product editor and catalogue publication are outstanding. |
| 2. Edit product descriptions and images | NO | NO | NO | Media and description editing are outstanding. |
| 3. Change product prices | NO | NO | NO | The production price-management interface is outstanding. |
| 4. Enable or disable products | NO | NO | NO | Catalogue publication controls are outstanding. |
| 5. Create discount codes | NO | NO | NO | Checkout redemption and discount administration are outstanding. |
| 6. Manage shipping prices | NO | NO | NO | Configuration and checkout integration are outstanding. |
| 7. Manage free-shipping thresholds | NO | NO | NO | Configuration and checkout integration are outstanding. |
| 8. Create custom quotations | YES | YES | YES | Existing order-linked quote drafting is available through a new detail shortcut. The expanded quotation builder is outstanding. |
| 9. Create manual orders | NO | NO | NO | The manual order builder and idempotent creation flow are outstanding. |
| 10. Manage business contact information | NO | NO | NO | Settings editor and publication are outstanding. |
| 11. Edit customer email templates | NO | NO | NO | Updated production copy is deployed. The template editor is outstanding. |
| 12. Manage pickup instructions | YES | YES | YES | Existing private order messaging is accessible from order detail. A dedicated pickup scheduling flow is outstanding. |
| 13. Export customer and order data | NO | NO | NO | Existing owner-only financial page CSV retained. Separate customer and order exports are outstanding. |
| 14. View sales and revenue analytics | YES | YES | YES | Existing verified totals and reports have a dedicated section. Expanded date-period metrics are outstanding. |
| 15. View email delivery history and failures | NO | NO | NO | Owner-only status totals are live. Per-message history and safe retry remain outstanding. |

## Verification

- 44 targeted backend tests passed, including permissions, financial safeguards, customer record isolation, quote and fulfilment guards, order numbering, notification retries and signature checks. Provider responses were isolated or mocked.
- Synthetic owner and staff browser flows passed at 375, 768 and 1440 pixels. They exercised review reminders, detail shortcuts, section persistence, permissions-aware navigation and notification counts.
- Production admin HTML, JavaScript and CSS matched the reviewed build byte for byte. Anonymous requests to session, operations, orders, customers, staff, reports and export returned HTTP 401 with no-store caching.
- Homepage hero markup matched the previous deployed package. No database migration, production test order, live payment, refund, staff invitation or customer delivery test ran. Existing price, shipping, payment configuration, data and MFA protections were preserved.
- Rollback uses the preceding Pages deployment `8c18fc7f` and notification worker version `4caa92b5-e195-486f-9193-6c649fc19483`.

The layouts use searchable order lists, clear record views and task-focused order actions, informed by [Shopify order filters](https://help.shopify.com/en/manual/fulfillment/managing-orders/viewing-orders) and [WooCommerce order management](https://woocommerce.com/document/managing-orders/view-edit-or-add-an-order/).

[Screenshot before](screenshots/owner-dashboard/before-1440.png) · [New overview](screenshots/owner-dashboard/after-overview-1440.png) · [New orders list](screenshots/owner-dashboard/after-orders-1440.png) · [Order detail](screenshots/owner-dashboard/after-order-detail-1440.png) · [Mobile overview](screenshots/owner-dashboard/after-overview-375.png)
