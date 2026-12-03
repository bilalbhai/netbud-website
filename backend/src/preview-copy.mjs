export function paidPreviewCopy(text){
 return text
  .replace(/free homepage preview/gi,'A$50 Personalised Homepage Preview')
  .replace(/((?:main|products)\.min\.js\?v=[a-z0-9]+)/g,'$1-preview50-v1')
  .replace(/Get Your A\$50 Personalised Homepage Preview/gi,'Get My Homepage Preview — $50')
  .replace(/(?:limited )?free homepage concept/gi,'A$50 personalised homepage preview')
  .replace(/eligible A\$50/gi,'A$50')
  .replace(/(?:request|get)(?: your| my)? free preview/gi,'Get My Homepage Preview — $50')
  .replace(/free preview/gi,'A$50 homepage preview')
  .replace(/A first look, free\./gi,'A personalised first look — A$50.')
  .replace(/first look, free/gi,'first look — A$50')
  .replace(/One limited homepage concept after discovery, for eligible businesses\./gi,'A personalised desktop and mobile homepage design, including one round of minor revisions and A$50 credit towards your full website.')
  .replace(/One limited homepage concept for eligible businesses after discovery\./gi,'A personalised desktop and mobile homepage design with one round of minor revisions.')
  .replace(/(?:\/)?free-preview(?:\.html)?\/?/g,'/homepage-preview/');
}
