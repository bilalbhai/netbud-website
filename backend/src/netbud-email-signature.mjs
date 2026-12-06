const site = 'https://www.netbud.com.au';
const logo = `${site}/images/netbud-email-logo.png`;
const phone = '+61425714451';
const name = 'Bilal Zafar';
const designation = 'Founder & Developer';
const displayPhone = '0425 714 451';
const address = 'sales@netbud.com.au';
const website = 'www.netbud.com.au';
const services = 'Web Development · NFC Solutions · Digital Services';
const tagline = 'Your mate for everything digital.';
const ink = '#231f21';
const coral = '#ff765f';
const red = '#9d382b';
const colours = { ivory:'#fbf7f3', peach:'#f4e1d8', line:'#ecd9ce', dark:'#292024' };
const font = 'Arial, Helvetica, sans-serif';
const entities = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => entities[character]);

export const netbudEmailSignatureStyles = `<style>
@media only screen and (max-width:510px) {
  .netbud-signature-logo, .netbud-signature-details {display:table !important; margin:0 auto !important;}
  .netbud-signature-details td {text-align:center !important;}
}
@media (prefers-color-scheme:dark) {
  .netbud-message {background-color:#211b1d !important;}
  .netbud-message, .netbud-signature-name, .netbud-signature-link {color:#f6eeeb !important;}
  .netbud-message-copy a, .netbud-signature-role {color:#ffb5a7 !important;}
  .netbud-signature-card {background-color:#2c2427 !important; border-color:#69514b !important; border-top-color:${coral} !important;}
  .netbud-signature-logo-cell {background-color:#fbf7f3 !important;}
}
</style>`;

export function netbudEmailSignature({ logoSource = logo } = {}) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;">
  <tr><td align="center" style="text-align:center;">
  <table class="netbud-signature-card" role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" align="center" bgcolor="${colours.ivory}" style="width:100%;max-width:560px;margin:0 auto;text-align:left;border-collapse:separate;border-spacing:0;color:${ink};font-family:${font};line-height:1.45;border:1px solid ${colours.line};border-top:4px solid ${coral};border-radius:12px;background-color:${colours.ivory};">
  <tr><td align="center" style="padding:10px 14px 14px;text-align:center;font-size:0;">
    <table class="netbud-signature-logo" role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="display:inline-table;vertical-align:middle;width:100%;max-width:170px;border-collapse:separate;border-spacing:0;">
      <tr><td align="center" style="padding:10px 8px;">
        <table role="presentation" cellpadding="0" cellspacing="0" border="0" align="center" style="border-collapse:separate;border-spacing:0;">
          <tr><td class="netbud-signature-logo-cell" align="center" bgcolor="${colours.peach}" style="padding:12px;border-radius:8px;background-color:${colours.peach};background-image:linear-gradient(${colours.peach},${colours.peach});">
            <a href="${site}/" style="color:${red};font-family:${font};font-weight:bold;font-size:16px;text-decoration:none;">
              <img src="${escapeHtml(logoSource)}" width="126" alt="NetBud" style="display:block;width:126px;max-width:100%;height:auto;margin:0 auto;border:0;" />
            </a>
          </td></tr>
        </table>
      </td></tr>
    </table><table class="netbud-signature-details" role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="display:inline-table;vertical-align:middle;width:100%;max-width:300px;border-collapse:collapse;">
      <tr><td align="left" style="padding:9px 10px;text-align:left;font-family:${font};font-size:15px;line-height:1.5;overflow-wrap:anywhere;">
        <div class="netbud-signature-name" style="font-size:25px;line-height:1.2;font-weight:bold;letter-spacing:-0.6px;color:${ink};">${name}</div>
        <div class="netbud-signature-role" style="margin:3px 0 8px;font-size:14px;font-weight:bold;color:${red};">${escapeHtml(designation)}</div>
        <div><a class="netbud-signature-link" href="tel:${phone}" style="color:${ink};text-decoration:underline;">${displayPhone}</a></div>
        <div><a class="netbud-signature-link" href="mailto:${address}" style="color:${ink};text-decoration:underline;">${address}</a></div>
        <div><a class="netbud-signature-link" href="${site}/" style="color:${ink};text-decoration:underline;">${website}</a></div>
      </td></tr>
    </table>
  </td></tr>
  <tr><td bgcolor="${colours.dark}" align="center" style="padding:12px 14px;text-align:center;color:#ffffff;border-radius:0 0 10px 10px;">
    <div style="font-size:14px;line-height:1.45;color:#ffffff;">${services}</div>
    <div style="margin-top:3px;font-size:14px;line-height:1.45;font-weight:bold;color:#ffb5a7;">${tagline}</div>
  </td></tr>
  </table>
  </td></tr>
</table>`;
}

const legacyQuoteFooter = '\n\nKind regards,\nNetBud\n0425 714 451 | sales@netbud.com.au\nhttps://www.netbud.com.au';
const plainSignature = [name, designation, displayPhone, address, site, services, tagline].join('\n');
const httpsLink = /(https:\/\/[^\s<>"']+[^\s<>"'.,;:!?)}\]])/g;
const documentLink = /^https:\/\/www\.netbud\.com\.au\/account\/#document=[a-f0-9-]{36}$/i;

export function withNetbudEmailSignature(mail, orderReference) {
  let body = mail.text.replace(/\r\n/g, '\n').replace(/^[ \t]*owner,[ \t]*netbud[ \t]*(?:\n|$)/gim, '').trimEnd();
  if (body.endsWith(`\n\n${plainSignature}`)) body = body.slice(0, -plainSignature.length - 2);
  const hadQuoteFooter = body.endsWith(legacyQuoteFooter);
  if (hadQuoteFooter) body = body.slice(0, -legacyQuoteFooter.length);
  if (orderReference) body += `\n\nNetBud Order ${orderReference}`;
  if (hadQuoteFooter) body += '\n\nKind regards,';
  const html = body.split(httpsLink).map((part, index) => {
    const escaped = escapeHtml(part);
    return index % 2 ? `<a href="${escaped}" style="color:${red};text-decoration:underline;">${documentLink.test(part) ? 'Open your document in My Account' : escaped}</a>`
      : escaped.replaceAll('\n','<br>');
  }).join('');
  return {
    ...mail,
    text: `${body}\n\n${plainSignature}`,
    html: `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">${netbudEmailSignatureStyles}</head><body>
    <div class="netbud-message" style="font-family:${font};font-size:15px;line-height:1.55;color:${ink};">
      <div class="netbud-message-copy" style="margin:0 0 20px;overflow-wrap:anywhere;word-break:break-word;">${html}</div>
      ${netbudEmailSignature()}
    </div></body></html>`
  };
}
