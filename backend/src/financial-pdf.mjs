import { LineCapStyle, PDFDocument, PDFName, PDFString, StandardFonts, rgb } from 'pdf-lib';
import {financialLogoV1} from './financial-logo-v1.mjs';

const width = 595.28;
const height = 841.89;
const gutter = 42;
const edge = width - gutter;
const span = edge - gutter;
const [paper, ink, muted, accent, coral, peach, rule, white] =
  ['f8f7f4','22232b','65646e','a43b2c','ec614c','f7ddd3','dfdbd5','ffffff'].map(hex =>
    rgb(...((hex.match(/../g)).map(pair => parseInt(pair,16)/255))));
const headings = {
  quotation: 'Quotation', invoice: 'Invoice', deposit_invoice: 'Deposit invoice',
  balance_invoice: 'Balance invoice', receipt: 'Receipt', credit_note: 'Credit note', statement: 'Statement',
};
const methods = {card:'Card',bank_transfer:'Bank transfer',payid:'PayID'};
const money = new Intl.NumberFormat('en-AU', {style:'currency',currency:'AUD'});
const format = cents => money.format(cents / 100);
const aud = cents => 'A' + format(cents);
const date = new Intl.DateTimeFormat('en-AU', {day:'numeric',month:'short',year:'numeric',timeZone:'Australia/Sydney'});
const day = value => value ? date.format(new Date(value)) : '';

// Standard PDF fonts reliably preserve most Australian names and punctuation.
// Escape unsupported code points visibly in drafts. Issued text may never be altered silently.
function printable(value, font, draft) {
  return Array.from(String(value ?? '').replace(/\r\n?/g,'\n').replace(/\t/g,' '), character => {
    if (character === '\n') return character;
    try { font.encodeText(character); return character; }
    catch {
      if (!draft) throw new Error('Unsupported character in financial document');
      return '[U+' + character.codePointAt(0).toString(16).toUpperCase() + ']';
    }
  }).join('');
}

function logo(page, svg, x, top) {
  const paths = [...svg.matchAll(/<path d="([^"]+)"[^>]*>/g)];
  if (paths.length !== 2 || !svg.includes('data-wordmark="NetBud outlined"')) throw new Error('Unexpected NetBud logo asset');
  const s = 0.56;
  page.drawSvgPath(paths[0][1], {x:x+s,y:height-top-11*s,scale:0.4*s,color:undefined,borderColor:accent,borderWidth:12,borderLineCap:LineCapStyle.Round});
  page.drawCircle({x:x+(1+111*0.4)*s,y:height-top-(11+17*0.4)*s,size:4*s,color:rgb(1,112/255,78/255)});
  // drawSvgPath scales both axes together. Apply the wordmark's horizontal
  // transform to its absolute SVG coordinates before painting the actual path.
  const outline = paths[1][1].replace(/([MLC])([^MLCZ]+)/g, (_,command,coordinates) =>
    command+' '+coordinates.trim().split(/\s+/).map((value,index) => index%2 ? value : String(Number(value)*1.08)).join(' ')+' ');
  page.drawSvgPath(outline,{x:x+64.794*s,y:height-top-4.789*s,scale:s,color:ink});
}

export function documentPaymentLink(value, origin) {
  if (!value || !origin) return null;
  const url = new URL(value, origin);
  if (url.origin !== origin || url.protocol !== 'https:' || url.username || url.password ||
      url.pathname !== '/account/' || url.search || !/^#(?:order|document)=[a-z0-9-]{1,64}$/i.test(url.hash)) {
    throw new Error('Invalid document payment link');
  }
  return url.href;
}

export async function downloadFinancialPdf(snapshot, options) {
  const reference = snapshot.draft ? 'quotation-draft' : snapshot.reference.toLowerCase();
  if (!/^[a-z0-9-]{1,64}$/.test(reference)) throw new Error('Invalid financial document reference');
  const bytes = await renderFinancialPdf(snapshot,options);
  return new Response(bytes,{headers:{'Content-Type':'application/pdf','Content-Disposition':`attachment; filename="netbud-${reference}.pdf"`,
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer'}});
}

export async function renderFinancialPdf(document, {logoSvg=financialLogoV1,origin} = {}) {
  const name = headings[document.kind];
  if (!name || document.template_version !== 1 || !document.reference) throw new Error('Unsupported financial document');
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${name} ${document.reference}`);
  pdf.setAuthor('NetBud');
  if (document.issued_at) {
    pdf.setCreationDate(new Date(document.issued_at));
    pdf.setModificationDate(new Date(document.issued_at));
  }
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const paymentLink = document.draft ? null : documentPaymentLink(document.payment_url,origin);
  const paymentMethods = (document.payment_methods || []).map(method => methods[method]).filter(Boolean);
  const allowedPayment = Boolean(paymentLink && paymentMethods.length && document.payable_cents > 0);
  const quotation = document.kind === 'quotation';
  let page, y;

  const t = (value,x,top,{size=10,weight=false,color=ink,right=false} = {}) => {
    const font = weight ? bold : regular;
    const clean = printable(value,font,document.draft).replaceAll('\n',' ');
    const length = font.widthOfTextAtSize(clean,size);
    page.drawText(clean,{x:right?x-length:x,y:height-top-size,font,size,color});
  };
  const rect = (x,top,w,h,color) => page.drawRectangle({x,y:height-top-h,width:w,height:h,color});
  const round = (x,top,w,h,r,color) => {
    page.drawSvgPath(`M${r} 0H${w-r}Q${w} 0 ${w} ${r}V${h-r}Q${w} ${h} ${w-r} ${h}H${r}Q0 ${h} 0 ${h-r}V${r}Q0 0 ${r} 0Z`,{x,y:height-top,color});
  };
  const line = top => rect(gutter,top,span,0.6,rule);
  const label = (value,x,top,color=accent) => t(value.toUpperCase(),x,top,{size:8,weight:true,color});

  function wrap(value,max,size,font=regular) {
    const output=[];
    const fits = text => font.widthOfTextAtSize(text,size) <= max;
    for (const paragraph of printable(value,font,document.draft).split('\n')) {
      let row='';
      for (const token of paragraph.trim().split(/\s+/)) {
        const joined=row?row+' '+token:token;
        if (fits(joined)) { row=joined; continue; }
        if (row) { output.push(row); row=''; }
        for (const char of token) {
          if (row && !fits(row+char)) {output.push(row);row='';}
          row+=char;
        }
      }
      output.push(row);
    }
    return output;
  }

  function newPage() {
    page=pdf.addPage([width,height]);
    rect(0,0,width,height,paper);
    rect(0,0,width,5,coral);
    logo(page,logoSvg,gutter,34);
    t(name.toUpperCase(),edge,34,{size:8,weight:true,color:accent,right:true});
    t(document.reference,edge,46,{size:13,weight:true,right:true});
    t([day(document.issued_at),'AUD'].filter(Boolean).join('  /  '),edge,64,{size:8,color:muted,right:true});
    line(85); y=103;
  }

  const room = needed => { if (y+needed>786) newPage(); };
  function paragraph(value,{size=10,width:limit=span,weight=false,color=muted}={}) {
    for (const row of wrap(value,limit,size,weight?bold:regular)) {
      room(size+4);t(row,gutter,y,{size,color,weight});y+=size+4;
    }
  }

  newPage();
  label(document.draft?'Draft for review':quotation?'Project proposal':'NetBud documents',gutter,y);
  const title=quotation?(document.title || 'Your project proposal'):name+'.';
  let headlineY=y+17;
  for (const [index,row] of wrap(title,270,28,bold).entries()) {
    t(row,gutter,headlineY,{size:28,weight:true,color:quotation&&index>0?accent:ink});headlineY+=34;
  }
  const summaryX=gutter+290;
  round(summaryX,y+8,edge-summaryX,96,9,peach);
  label(quotation?'Your project at a glance':document.kind==='receipt'?'Payment received':'Document total',summaryX+16,y+22);
  t(aud(document.total_cents),summaryX+16,y+40,{size:27,weight:true,color:accent});
  if (document.payable_cents > 0) t(`${document.draft?'Proposed payment':'Amount due'} ${aud(document.payable_cents)}`,summaryX+16,y+78,{size:10,color:accent});
  if(document.payment_due_date)t('Due '+day(document.payment_due_date+'T12:00:00+11:00'),summaryX+16,y+91,{size:8,color:accent});
  y=Math.max(y+124,headlineY+11);
  line(y);y+=12;
  const columns=[[quotation?'Prepared for':'Bill to',document.customer?.name,document.customer?.email],
    [quotation?'Prepared by':'From',document.seller?.name || 'NetBud',document.seller?.email],
    [quotation&&document.expires_at?'Valid until':'Order',quotation&&document.expires_at?day(document.expires_at):document.order_reference,
      quotation&&document.expires_at?document.order_reference:document.payment_recorded_at?'Payment recorded '+day(document.payment_recorded_at):document.related_reference]];
  let detailsBottom=y;
  columns.forEach(([key,value,detail],index) => {
    if (!value) return;
    const column=span/3;
    const x=gutter+column*index;
    label(key,x,y,muted);
    let top=y+13;
    for (const row of wrap(value,column-12,11,bold)) {t(row,x,top,{size:11,weight:true});top+=14;}
    if (detail) for (const row of wrap(detail,column-12,8.5)) {t(row,x,top,{size:8.5,color:muted});top+=11;}
    detailsBottom=Math.max(detailsBottom,top);
  });
  y=detailsBottom+16;

  const tableHead=() => {
    round(gutter,y,span,24,4,ink);
    label(quotation?'Service / Deliverable':'Description',gutter+10,y+7,white);
    t('QTY',gutter+320,y+7,{size:8,color:white,right:true});
    t('RATE',gutter+393,y+7,{size:8,color:white,right:true});
    t('AMOUNT',edge-12,y+7,{size:8,color:white,right:true});
    y+=24;
  };
  room(74);t(quotation?'Your project investment':'Payment details',gutter,y,{size:15,weight:true});y+=25;
  tableHead();
  for (const [index,item] of (document.items || []).entries()) {
    const names=wrap(item.name,286,10,bold);
    const details=item.description?wrap(item.description,286,9):[];
    // Long descriptions can continue on a new page without losing invoice data.
    const rows=[...names.map(value=>({value,weight:true})),...details.map(value=>({value,weight:false}))];
    let rowNumber=0;
    while (rowNumber<rows.length) {
      if (y+40>786) {newPage();tableHead();}
      const rowsNow=Math.min(rows.length-rowNumber,Math.floor((786-y-14)/13));
      const rowHeight=Math.max(34,rowsNow*13+14);
      if (index%2===0) rect(gutter,y,span,rowHeight,white);
      if (rowNumber===0) {
        t(item.quantity ?? '',gutter+320,y+10,{size:9,right:true});
        if (item.unit_cents!==undefined) t(format(item.unit_cents),gutter+393,y+10,{size:9,right:true});
        t(format(item.amount_cents),edge-12,y+10,{size:10,weight:true,right:true});
      }
      for (let j=0;j<rowsNow;j++) {
        const row=rows[rowNumber+j];
        t(row.value,gutter+10,y+7+13*j,{size:row.weight?10:9,weight:row.weight,color:row.weight?ink:muted});
      }
      y+=rowHeight;line(y);rowNumber+=rowsNow;
    }
  }
  const totals=[['Subtotal',document.subtotal_cents],['Discount',document.discount_cents ? -document.discount_cents : null],
    ['Shipping',document.shipping_cents || null],['GST included',document.gst_cents || null],
    ['Confirmed payments',document.confirmed_cents]] .filter(([,value])=>Number.isSafeInteger(value));
  y+=13;room(totals.length*16+31);
  for (const [key,value] of totals) {
    t(key,edge-123,y,{size:9,color:muted,right:true});t(format(value),edge-12,y,{size:10,right:true});y+=16;
  }
  t('TOTAL (AUD)',edge-123,y+5,{size:9,weight:true,color:accent,right:true});
  t(aud(document.total_cents),edge-12,y,{size:18,weight:true,color:accent,right:true});y+=30;

  if (document.project_total_cents!==undefined && document.project_total_cents!==document.total_cents) {
    room(53);round(gutter,y,span,41,7,peach);
    label('Project payment summary',gutter+12,y+7);
    t('Total project value  '+aud(document.project_total_cents),gutter+12,y+22,{size:9});
    if (Number.isSafeInteger(document.later_balance_cents)) t('Later balance  '+aud(document.later_balance_cents),edge-12,y+22,{size:9,right:true});
    y+=53;
  }
  if (allowedPayment || (document.draft && document.payable_cents>0)) {
    room(107);round(gutter,y,span,94,9,ink);
    label(document.draft?'Proposed payment':'Amount currently payable',gutter+15,y+13,peach);
    t(aud(document.payable_cents),gutter+15,y+26,{size:27,weight:true,color:white});
    if (Number.isSafeInteger(document.balance_cents)) t(`Remaining balance ${aud(document.balance_cents)}`,gutter+15,y+68,{size:9,color:white});
    if (allowedPayment || document.draft&&paymentMethods.length) {
      const buttonX=gutter+285, buttonY=y+16, buttonW=edge-buttonX-15;
      round(buttonX,buttonY,buttonW,38,6,coral);t('Make a payment',buttonX+12,buttonY+11,{size:12,weight:true});
      t(paymentMethods.join('  /  '),buttonX,y+61,{size:9,color:white});
      if (allowedPayment) {
        const annotation=pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[buttonX,height-buttonY-38,buttonX+buttonW,height-buttonY],Border:[0,0,0],A:{S:'URI',URI:PDFString.of(paymentLink)}});
        page.node.set(PDFName.of('Annots'),pdf.context.obj([pdf.context.register(annotation)]));
      }
    } else {
      t('Draft only',edge-15,y+39,{size:10,weight:true,color:white,right:true});
    }
    y+=107;
  }

  const plan=document.payment_schedule;
  const schedule=plan?[
    plan.deposit_cents?`Upfront payment ${aud(plan.deposit_cents)}`:plan.mode==='completion'?'Payment on completion':'No upfront payment',
    ...(plan.stages||[]).map(stage=>`${stage.label} · ${aud(stage.amount_cents)} · ${day(stage.due_date+'T12:00:00+11:00')}`),
    plan.balance_cents?`Final balance ${aud(plan.balance_cents)}${plan.due_date?' · '+day(plan.due_date+'T12:00:00+11:00'):''}`:null,
  ].filter(Boolean).join('\n'):document.schedule;
  for (const [labelText,value] of [['Scope of work',document.scope],['Payment schedule',schedule],['Terms',document.terms]]) {
    if (!value) continue;
    room(34);t(labelText,gutter,y,{size:13,weight:true});y+=19;
    paragraph(value);y+=12;
  }
  const pages=pdf.getPages();
  for (const [index,current] of pages.entries()) {
    page=current;line(797);
    t([document.seller?.name||'NetBud',document.seller?.email].filter(Boolean).join('  /  '),gutter,806,{size:8,color:muted});
    t(`${name.toUpperCase()}  /  ${index+1} of ${pages.length}`,edge,806,{size:8,color:muted,right:true});
    if (document.draft) t('DRAFT · NOT FOR ISSUE',edge,819,{size:8,weight:true,color:accent,right:true});
  }
  return pdf.save({useObjectStreams:true,addDefaultPage:false});
}
