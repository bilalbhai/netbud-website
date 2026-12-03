# Apex redirect correction — applied, HTTPS validation pending

3 December 2026. `https://netbud.com.au/` returns 301 to www, but both HTTP and HTTPS subpages return 404 from GoDaddy's forwarding service (also reproduced in Chrome). The current GoDaddy forwarding editor has no path-preservation control. The www application is healthy. Cloudflare currently has no DNS zone for this domain.

Proposed free correction: host the existing DNS zone in the existing NetBud Cloudflare account, retain registration at GoDaddy, and replace only the GoDaddy forwarding apex A records with a proxied redirect origin. Configure a 301 redirect matching only `netbud.com.au`, targeting `https://www.netbud.com.au` plus the original path, preserving the query string. Keep www pointing at `netbud-production.pages.dev`; keep all MX, TXT and outbound-email CNAME values unchanged and unproxied. Do not enable Cloudflare Email Routing or alter Stripe's configured www webhook.

Before switching nameservers, compare every applicable record against `NETBUD_DNS_BACKUP_20261203.zone` (14 exported records, including provider-managed SOA/NS). Obtain owner approval for the DNS-hosting change. GoDaddy's old NS/SOA become Cloudflare-managed equivalents; the two apex forwarding A values are replaced; every mail record is preserved. Check DNSSEC/DS state before the switch. Verify TLS, redirects with paths and query strings, www checkout/auth, Stripe route and fresh mail delivery after activation.

Rollback: restore GoDaddy nameservers `ns41.domaincontrol.com` and `ns42.domaincontrol.com`, preserving its current exported zone and existing 301 forwarding rule. Nameserver caching can delay either cutover or rollback. Do not delete the old zone. A registrar security confirmation may require the owner.

## Executed with explicit owner approval

- Cloudflare Free zone `9a941cfff3171512b5c6c712a4a12fb9`, existing account. Imported the GoDaddy export; left all email CNAMEs, www and `_domainconnect` DNS only. Removed the imported GoDaddy NS copies from the Cloudflare zone; provider-managed NS/SOA now apply. GoDaddy DNSSEC was off.
- Kept the two original apex A values **proxied**. Automatic approval review blocked a proposed TEST-NET placeholder before it was entered; no placeholder update occurred. The exact-host edge redirect runs before any origin request, so changing the origin IP is unnecessary.
- Enabled rule `4407cafe6a4f4ce793bb80e99373973b`: `(http.host eq "netbud.com.au")`, dynamic target `concat("https://www.netbud.com.au", http.request.uri.path)`, 301, preserve query string checked.
- GoDaddy accepted the nameserver change to `keaton.ns.cloudflare.com` / `novalee.ns.cloudflare.com`. Public resolver 1.1.1.1 now returns those NS and Cloudflare apex IPs. Direct authoritative queries confirm unchanged ForwardEmail MX and catchall TXT, plus www CNAME.
- HTTP apex `/shop/?nb_check=path` returned 301 with exact destination `https://www.netbud.com.au/shop/?nb_check=path` from Cloudflare.
- HTTPS was still awaiting automatic Universal SSL issuance at the initial post-cutover check. Cloudflare explicitly states it validates on the owner's behalf; both published certificate TXT challenges were present. No TLS verification was bypassed. www stays DNS only and its existing Pages HTTPS certificate remains valid.
