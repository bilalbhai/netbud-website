import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {PDFDocument,PDFName} from 'pdf-lib';
import {documentPaymentLink,renderFinancialPdf} from '../src/financial-pdf.mjs';
import {createAdmin} from '../src/admin.mjs';
import {financialLogoV1} from '../src/financial-logo-v1.mjs';

const logoSvg=await readFile(new URL('../../images/logo.svg',import.meta.url),'utf8');
const origin='https://www.netbud.com.au';
const quote={kind:'quotation',template_version:1,reference:'NB-Q-123',order_reference:'620000123',
 customer:{name:'Synthetic Customer',email:'buyer@example.test'},seller:{name:'NetBud'},
 items:[{name:'Business website',quantity:1,unit_cents:59000,amount_cents:59000}],
 subtotal_cents:59000,total_cents:59000,payable_cents:14750,balance_cents:44250,
 issued_at:'2026-12-06T01:00:00Z',payment_methods:['card'],payment_url:'/account/#order=620000123'};

test('payable PDFs have an authenticated NetBud account link; drafts and paid documents have no clickable payment button',async()=>{
 assert.equal(financialLogoV1,logoSvg.trim());
 for(const changes of [{},{draft:true},{payable_cents:0},{payment_methods:[]}]){
  const pdf=await PDFDocument.load(await renderFinancialPdf({...quote,...changes},{logoSvg,origin}));
  assert.equal(pdf.getTitle(),'Quotation NB-Q-123');
  const page=pdf.getPages()[0];
  const links=page.node.Annots();
  assert.equal(links?.size()||0,Object.keys(changes).length?0:1);
  if(links?.size()){
   const annotation=pdf.context.lookup(links.get(0));
   assert.match(String(annotation.get(PDFName.of('A'))),/https:\/\/www\.netbud\.com\.au\/account\/#order=620000123/);
  }
 }
});

test('issuer-controlled links reject external domains, switched routes and credential-bearing URLs',()=>{
 for(const link of ['https://stripe.com/','//fake.test/account/#order=1','/admin/#order=1',
  '/account/?redirect=https://fake.test/#order=1','https://NetBud:www@www.netbud.com.au/account/#order=1']) {
  assert.throws(()=>documentPaymentLink(link,origin),/Invalid document payment link/);
 }
});

test('large quotes paginate and can preview customer names outside the standard PDF character set',async()=>{
 const long={...quote,draft:true,customer:{name:'测试 Customer'},items:Array.from({length:20},(_,index)=>
  ({name:`Deliverable ${index}`,description:'Long agreed scope and custom terms. '.repeat(20),amount_cents:1000}))};
 const pdf=await PDFDocument.load(await renderFinancialPdf(long,{logoSvg,origin}));
 assert.ok(pdf.getPageCount()>2&&pdf.getPageCount()<15);
});

test('draft downloads enforce AAL2, owner role, rate limits and order/draft pairing before returning a private PDF',async()=>{
 const id='97fd4f88-6faa-43a6-8d4e-c4ada2396396';
 const order='54399599-e370-4b60-a738-8f1c4c9a0c16';
 const item='934d6073-1443-4644-ad7e-90d746285a90';
 const request=new Request(`${origin}/api/admin/quote-draft-pdf?id=${id}&order_id=${order}`);
 const run=({aal='aal2',role='owner',allowed=true,status='draft',draftId=id}={})=>{
  const repo={rpc:async(name,args)=>{
   switch(name){
    case 'netbud_staff': return role;
    case 'netbud_rate': return allowed;
    case 'netbud_owner_proposal':
     assert.deepEqual(args.p_data,{order_id:order});
     return [{id:draftId,version:1,status,contents:{scope:'One website',terms:'Due on approval',validity_days:14,
      items:[{id:item,unit_cents:59000,discount_cents:1000}]}}];
    case 'netbud_admin_read': return {reference:quote.order_reference,customer:quote.customer,items:[{id:item,name:'Business website',quantity:1}]};
    case 'netbud_public_business': return {contact_email:'sales@netbud.com.au'};
    default: throw Error('Unexpected operation '+name);
   }
  }};
  return createAdmin({repo,origin,authenticate:async()=>({id:'owner',aal}),media:{}})({request});
 };
 await assert.rejects(run({aal:'aal1'}),{status:403,code:'mfa_required'});
 await assert.rejects(run({role:'support'}),{status:403,code:'access_denied'});
 await assert.rejects(run({allowed:false}),{status:429});
 await assert.rejects(run({status:'accepted'}),{status:404});
 await assert.rejects(run({draftId:order}),{status:404});
 const response=await run();
 assert.equal(response.headers.get('Content-Type'),'application/pdf');
 assert.equal(response.headers.get('Cache-Control'),'private, no-store');
 assert.match(response.headers.get('Content-Disposition'),/^attachment/);
 assert.equal((await PDFDocument.load(await response.arrayBuffer())).getTitle(),'Quotation Draft v1');
});
