const money=new Intl.NumberFormat('en-AU',{style:'currency',currency:'AUD'});
const count=new Intl.NumberFormat('en-AU');
const dayFormat=new Intl.DateTimeFormat('en-AU',{day:'numeric',month:'short',timeZone:'UTC'});
const sydneyDate=new Intl.DateTimeFormat('en-AU',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'Australia/Sydney'});

function add(parent,tag,label,props={}){
 const node=document.createElement(tag);
 if(label)node.textContent=label;
 Object.assign(node,props);parent.append(node);return node;
}
function summary(parent,title,values){
 const panel=add(parent,'section',null,{className:'panel reporting-panel'});
 add(panel,'h2',title);
 const metrics=add(panel,'div',null,{className:'reporting-metrics'});
 for(const [label,value] of values){
  const card=add(metrics,'div',null,{className:'metric'});
  add(card,'span',label);add(card,'strong',value);
 }
 return panel;
}
function dateInSydney(now){
 const values=Object.fromEntries(sydneyDate.formatToParts(now).map(({type,value})=>[type,value]));
 return [values.year,values.month,values.day].join('-');
}
function dateOffset(date,days){
 return new Date(Date.parse(date)+days*86400000).toISOString().slice(0,10);
}

export async function showAnalytics({container,api}){
 container.replaceChildren();
 const controls=add(container,'form',null,{className:'toolbar'});
 const today=dateInSydney(new Date());
 const from=add(add(controls,'label','From'),'input',null,{type:'date',required:true,value:dateOffset(today,-29)});
 const to=add(add(controls,'label','To'),'input',null,{type:'date',required:true,value:today});
 const apply=add(controls,'button','Apply dates',{type:'submit'});
 add(container,'p','Dates use Sydney time. Payments and refunds are counted on the day they were recorded.');
 const status=add(container,'p',null,{role:'status'});
 const results=add(container,'div');
 let request=0;
 async function render(){
  const id=++request;
  status.textContent='Loading report…';apply.disabled=true;
  try{
   if(from.value>to.value)throw Error('The start date must be on or before the end date.');
   if(Date.parse(to.value)-Date.parse(from.value)>366*86400000)throw Error('Select a date range of up to one year.');
   const dates={from:from.value,to:to.value};
   const [data,projects]=await Promise.all([
    api('reporting?'+new URLSearchParams({view:'analytics',...dates})),
    api('reporting?'+new URLSearchParams({view:'projects',...dates})).catch(()=>null)
   ]);
   if(id!==request)return;
   results.replaceChildren();display(results,data,projects);status.textContent='Report updated.';
  }catch(error){if(id===request)status.textContent=error.message;}
  finally{if(id===request)apply.disabled=false;}
 }
 controls.onsubmit=event=>{event.preventDefault();render();};
 await render();
}

function display(results,{sales,payments,customers,products,days,previews},projects){
 const aud=cents=>money.format(cents/100);
 summary(results,'Orders and payments',[
  ['Orders',count.format(sales.orders)],['Completed',count.format(sales.completed)],['Booked sales',aud(sales.booked_cents)],
  ['Average priced order',aud(sales.average_cents)],['Outstanding on these orders',aud(sales.outstanding_cents)],
  ['Payments received',aud(payments.received_cents)],['Confirmed refunds',aud(payments.refund_cents)],
  ['Net received',aud(payments.received_cents-payments.refund_cents)]
 ]);
 summary(results,'Customers',[
  ['Customers who ordered',count.format(customers.buyers)],['Returning from before this period',count.format(customers.repeat_buyers)],
  ['New accounts',count.format(customers.new_accounts)]
 ]);
 summary(results,'Homepage Preview conversion',[
  ['Paid previews',count.format(previews.paid)],['Website quote started',count.format(previews.website_quotes_started)],
  ['Website quote accepted',count.format(previews.website_quotes_accepted)],['Website payment recorded',count.format(previews.website_payments_recorded)],
  ['Conversion to accepted quote',previews.paid?new Intl.NumberFormat('en-AU',{style:'percent',maximumFractionDigits:1}).format(previews.website_quotes_accepted/previews.paid):'—']
 ]);
 if(projects){
  const stages={brief:'Brief and requirements',design:'Design',build:'Build',client_review:'Client review',revisions:'Revisions',launched:'Launched',completed:'Completed'};
  const panel=summary(results,'Website projects',[['Website projects ordered',count.format(projects.total)],
   ...Object.entries(stages).map(([stage,label])=>[label,count.format(projects.stages[stage]||0)])]);
  add(panel,'p','Current stages of website projects ordered in the selected dates. Homepage previews are counted separately.');
 }else add(results,'p','Website project totals are temporarily unavailable.');
 const trend=add(results,'section',null,{className:'panel reporting-panel'});
 add(trend,'h2','Activity by day');
 const control=add(add(trend,'label','Measure'),'select',null,{ariaLabel:'Measure'});
 const measures={orders:['Orders',count.format],booked_cents:['Booked sales',aud],received_cents:['Payments received',aud],refund_cents:['Confirmed refunds',aud]};
 control.append(...Object.keys(measures).map(key=>new Option(measures[key][0],key)));
 const series=add(trend,'div',null,{className:'reporting-series'});
 function draw(){
  series.replaceChildren();
  const type=control.value,[title,format]=measures[type];
  const active=days.filter(d=>d[type]>0),max=Math.max(1,...active.map(d=>d[type]));
  if(!active.length){add(series,'p','No activity for this measure in the selected period.');return;}
  for(const row of active){
   const label=dayFormat.format(new Date(row.day));
   const point=add(series,'div',null,{className:'reporting-bar'});
   add(point,'time',label,{dateTime:row.day});
   add(point,'progress',null,{max,value:row[type],ariaLabel:title+' on '+label});
   add(point,'strong',format(row[type]));
  }
 }
 control.onchange=draw;draw();
 const salesBlock=add(results,'section',null,{className:'panel reporting-panel'});
 add(salesBlock,'h2','Product performance');
 if(!products.length){add(salesBlock,'p','No products were ordered in this period.');return;}
 const table=add(salesBlock,'table');
 const head=add(add(table,'thead'),'tr');
 const columns=['Product','Units','Orders','Booked sales'];
 for(const title of columns)add(head,'th',title,{scope:'col'});
 const body=add(table,'tbody');
 for(const row of products){
  const tr=add(body,'tr');
  [row.name,count.format(row.units),count.format(row.orders),aud(row.booked_cents)].forEach((value,index)=>{
   add(tr,'td',value).dataset.label=columns[index];
  });
 }
}

const categories={review:'Orders awaiting acceptance',artwork:'Orders needing artwork follow-up',feedback:'New website project feedback',
 dispatch:'Orders ready to dispatch',pickup:'Orders ready for pickup',enquiry:'New enquiries',email:'Order emails needing review'};
const destinations={artwork:'Open artwork job',feedback:'Review project feedback',pickup:'Open pickup appointments',enquiry:'Open enquiry',email:'Review order email'};
export function showAttention(container,{counts,rows},activate,date){
 container.replaceChildren();
 if(!rows.length){add(container,'p','Nothing is awaiting review.');return;}
 for(const [reason,title] of Object.entries(categories)){
  if(!counts[reason])continue;
  const group=add(container,'div',null,{className:'attention-group'});
  add(group,'h3',title+' · '+count.format(counts[reason]));
  for(const row of rows.filter(item=>item.reason===reason)){
   const entry=add(group,'div',null,{className:'attention-row'});
   const copy=add(entry,'div');
   add(copy,'strong',row.reference?'Order #'+row.reference:title);
   if(reason==='review'&&Date.now()-Date.parse(row.changed_at)>86400000)add(copy,'span','Review overdue');
   add(copy,'time',date(row.changed_at),{dateTime:row.changed_at});
   add(entry,'button',destinations[reason]||'Open order',{type:'button'}).onclick=()=>activate(row);
  }
 }
}
