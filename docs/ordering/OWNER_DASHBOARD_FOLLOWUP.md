# NetBud owner dashboard follow-up

The communications and export release is live at [NetBud Admin](https://www.netbud.com.au/admin/). Pages deployment `4e3623e7` serves commit `605d707`. The private notification worker runs version `b2ad798c-c3f2-4c0a-9cff-dacb211de083`.

| Capability | Frontend | Backend | Tested | Deployed | Remaining limitation |
|---|---|---|---|---|---|
| Add products and services | No | No | No | No | Catalogue editor and publication |
| Edit descriptions and images | No | No | No | No | Media and catalogue editing |
| Change product prices | No | No | No | No | Owner price editor |
| Enable or disable products | No | No | No | No | Owner publication controls |
| Create discount codes | No | No | No | No | Discount administration and checkout enforcement |
| Manage shipping prices | No | No | No | No | Owner settings and server price calculations |
| Manage free-shipping thresholds | No | No | No | No | Owner settings and server threshold calculations |
| Create custom quotations | Partial | Partial | Existing workflow | Partial | Existing order-linked draft and approval. Expanded multi-item builder remains. |
| Create manual orders | No | No | No | No | Draft and commit workflow |
| Manage business contact information | No | No | No | No | Settings and public publication |
| Edit customer email templates | No | No | No | No | Versioning, publishing, preview and owner test-email controls |
| Manage pickup instructions | Partial | Partial | Existing workflow | Partial | Existing private order update. Dedicated collection scheduling remains. |
| Export customer and order data | Yes | Yes | Yes | Yes | Six datasets, up to 500 records per CSV page. Fresh MFA required. |
| View sales and revenue analytics | Partial | Partial | Existing workflow | Partial | Existing reports and new confirmed payment/refund CSV. Expanded interactive figures and conversion analysis remain. |
| View email delivery history and failed notifications | Partial | Partial | Yes | Yes | Order-linked emails only. Historical subject and timestamp appear only where recorded, and retries apply to eligible composed messages. |

## Communications

- The owner can compose an individual email from order detail. Confirmation displays the intended recipient, which the server checks against the order. The message queues through the existing notification worker with a stable idempotency key and an audit record.
- The owner can filter delivery history by status and open history for an individual order. The history distinguishes a provider acceptance from a delivery event. The overview links to failed order emails.
- A retry is available only for eligible composed messages within the existing bounded attempt and deduplication windows. Bounces, ambiguous outcomes and messages with recorded provider acceptance are excluded from automatic resending. [Resend idempotency documentation](https://resend.com/docs/dashboard/emails/idempotency-keys)
- Customer-profile, project and quote entry points, editable templates and the full automatic milestone catalogue are outstanding.

## Verification and rollback

- 45 targeted backend tests passed. Synthetic desktop, tablet and mobile browser tests covered order composition, confirmation, delivery history, CSV download and restricted staff views.
- The hosted production database confirmed the existing verified owner could query delivery history and that all six exports executed. The export verification transaction was rolled back and disclosed no rows. Browser roles cannot call either RPC directly.
- Live HTML and JavaScript matched the reviewed build. Anonymous live requests received HTTP 401 with no-store caching. The shop, checkout and homepage preview routes responded, and the three protected catalogue prices matched.
- Genuine delivery of a newly composed email, authenticated production browser use and live payments were not exercised. Tests sent no external customer email and created no charge.
- If rollback is required, restore the last working pre-follow-up Pages deployment `351636bd`. Keep the upgraded private worker while any composed message is queued. The migrations are additive and preserve business records.
- Staff invitations and custom permissions, expanded order/customer/project workflows, and business settings remain outstanding. The production website hero, PACES and provider configuration were outside the changes.

[Synthetic email composer](screenshots/owner-dashboard/communications-order-detail-1440.png) · [Synthetic delivery history](screenshots/owner-dashboard/email-history-1440.png) · [Business exports](screenshots/owner-dashboard/business-exports-1440.png) · [Mobile email history](screenshots/owner-dashboard/email-history-375.png)
