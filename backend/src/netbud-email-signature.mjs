const site = 'https://www.netbud.com.au';
const logo = `${site}/images/netbud-email-logo.png`;
const phone = '+61425714451';
const ink = '#231f21';
const coral = '#ff765f';
const red = '#9d382b';
const colours = { ivory:'#fbf7f3', peach:'#f4e1d8', line:'#ecd9ce', dark:'#292024' };
const font = 'Arial, Helvetica, sans-serif';
const entities = {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'};
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => entities[character]);

export function netbudEmailSignature({ mailbox = 'sales', logoSource = logo } = {}) {
  if (!['sales','orders'].includes(mailbox)) throw new Error('Unsupported NetBud signature address');
  const address = `${mailbox}@netbud.com.au`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;">
  <tr><td align="center" style="text-align:center;">
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="430" align="center" style="width:100%;max-width:430px;margin:0 auto;text-align:left;border-collapse:separate;border-spacing:0;color:${ink};font-family:${font};line-height:1.35;border:1px solid ${colours.line};border-top:4px solid ${coral};border-radius:12px;background:${colours.ivory};">
  <tr>
    <td bgcolor="${colours.peach}" width="29%" align="center" valign="middle" style="width:29%;padding:14px 9px;border-right:1px solid ${colours.line};border-radius:7px 0 0 0;">
      <a href="${site}/" style="color:${red};font-weight:bold;font-size:16px;text-decoration:none;">
        <img src="${escapeHtml(logoSource)}" width="100" height="24" alt="NetBud" style="display:block;width:100px;max-width:100%;height:auto;margin:0 auto;border:0;" />
      </a>
    </td>
    <td valign="middle" bgcolor="${colours.ivory}" style="padding:15px 16px 16px;border-radius:0 7px 0 0;">
      <div style="font-size:25px;line-height:1.14;font-weight:bold;letter-spacing:-0.8px;color:${ink};">Bilal Zafar</div>
      <div style="margin:4px 0 10px;font-size:11px;line-height:1.4;letter-spacing:1.45px;font-weight:bold;color:${red};">OWNER, NETBUD</div>
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;color:${ink};font-family:${font};font-size:13px;line-height:1.45;">
        <tr><td style="padding:0 8px 3px 0;font-size:10px;color:${red};font-weight:bold;">P</td><td style="padding:0 0 3px;"><a href="tel:${phone}" style="color:${ink};text-decoration:none;">0425 714 451</a></td></tr>
        <tr><td style="padding:0 8px 3px 0;font-size:10px;color:${red};font-weight:bold;">E</td><td style="padding:0 0 3px;"><a href="mailto:${address}" style="color:${ink};text-decoration:none;">${address}</a></td></tr>
        <tr><td style="padding:0 8px 0 0;font-size:10px;color:${red};font-weight:bold;">W</td><td><a href="${site}/" style="color:${ink};text-decoration:none;">netbud.com.au</a></td></tr>
      </table>
    </td>
  </tr>
  <tr><td colspan="2" bgcolor="${colours.dark}" style="padding:12px 14px;color:white;border-radius:0 0 10px 10px;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border-collapse:collapse;color:white;font-family:${font};">
      <tr><td style="font-size:12px;line-height:1.4;padding-right:7px;">Websites &amp; NFC cards</td>
        <td align="right" style="white-space:nowrap;"><a href="${site}/shop/" style="color:#ffb5a7;font-size:12px;font-weight:bold;text-decoration:none;">Explore NetBud&nbsp; &#8599;</a></td></tr>
    </table>
  </td></tr>
  </table>
  </td></tr>
</table>`;
}

const defaultFooter = '\n\nKind regards,\nNetBud\n0425 714 451 | sales@netbud.com.au\nhttps://www.netbud.com.au';
const quoteSubject = /^Your NetBud quotation · Order (?:[0-9]{9}|NB-[A-F0-9-]{36})$/i;
const quoteDocumentSubject = /^Your NetBud document NB-Q-[0-9]+$/;
const accountLink = /https:\/\/www\.netbud\.com\.au\/account\/(?:#document=[a-f0-9-]{36})?(?=\s|$)/gi;

// The existing database footer identifies NetBud's generated quote messages.
// Keep that plain-text part and produce the matching HTML without repeating it.
export function quotationEmailHtml(authored, orderReference) {
  if (!authored.body.endsWith(defaultFooter) ||
      !(quoteSubject.test(authored.subject) || quoteDocumentSubject.test(authored.subject))) return undefined;

  const body = escapeHtml(authored.body.slice(0,-defaultFooter.length)).replace(accountLink, href =>
    `<a href="${href}" style="color:${red};font-weight:bold;text-decoration:underline;">Open your quotation in My Account</a>`);

  return `<div style="font-family:${font};font-size:15px;line-height:1.55;color:${ink};">
    <p style="margin:0 0 14px;">${body.replaceAll('\n','<br>')}</p>
    <p style="margin:0 0 20px;color:#5c5357;font-size:13px;">NetBud Order ${escapeHtml(orderReference)}</p>
    <p style="margin:0 0 8px;">Kind regards,</p>
    ${netbudEmailSignature()}
  </div>`;
}
