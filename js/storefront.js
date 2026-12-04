/* Connect the public catalogue to NetBud's existing customer checkout. */
(() => {
  'use strict';
  let catalogue = [];
  const productHref = p => p.managedNew ? '/product/?id='+p.id : '/shop/'+p.slug+'/';
  function applyPublished(rows) {
    const products=window.NETBUD_PRODUCTS;
    if(!Array.isArray(products))return;
    for(const row of rows){
      const base=products.find(p=>p.id===row.id);
      if(row.available===false){if(base)base.available=false;continue;}
      const published=row.display;
      if(!published)continue;
      const data={managed:true,variantOf:row.variant_of,slug:published.slug,name:row.name,detail:'',
        description:published.description,category:published.category,image:published.image,imageSmall:null,imageAlt:row.name,
        physical:row.physical,price:row.sale_mode==='quote'?null:row.price_cents/100,managedFixed:row.sale_mode==='fixed',
        available:true,proposedOffer:null,purchasable:row.sale_mode!=='quote'};
      if(base)Object.assign(base,data);
      else products.push({id:row.id,...data,managedNew:true,startingAt:row.sale_mode==='hybrid',
        catalogueNumber:String(row.id).padStart(6,'0'),pricingType:row.sale_mode==='quote'?'quote':'fixed',
        billingLabel:'',inclusions:[],options:[],requirements:[],process:[],faqs:[]});
    }
    window.NetBud?.refreshPublishedCatalogue?.();
  }
  function showVariations(detail,product) {
    const current=(window.NETBUD_PRODUCTS||[]).find(p=>p.id===product.id);
    if(!current)return;
    const siblings=(window.NETBUD_PRODUCTS||[]).filter(p=>p.available!==false&&(p.id===(current.variantOf||current.id)||p.variantOf===(current.variantOf||current.id)));
    const info=detail.querySelector('.product-detail-info');
    if(siblings.length<2||!info||info.querySelector('.product-variations'))return;
    const label=document.createElement('label');label.className='product-variations';label.textContent='Option ';
    const select=document.createElement('select');select.setAttribute('aria-label','Product option');
    for(const p of siblings)select.append(new Option(p.name,productHref(p),false,p.id===current.id));
    select.onchange=()=>location.assign(select.value);
    label.append(select);info.querySelector('.button-row')?.before(label);
  }
  function update() {
    if (location.pathname === '/cart/' || location.pathname === '/cart.html') { location.replace('/checkout/'); return; }
    document.querySelectorAll('.header-actions').forEach(header => {
      if (!header.querySelector('[data-account-link], .account-link')) {
        const link = document.createElement('a');
        link.href = '/account/'; link.className = 'account-link'; link.dataset.accountLink = '';
        link.setAttribute('aria-label', 'My Account'); link.textContent = 'My Account';
        link.style.cssText='display:inline-flex;align-items:center;padding:8px;font-weight:600;white-space:nowrap';
        header.prepend(link);
      }
    });
    const detail = document.querySelector('[data-product-detail]');
    if (detail) {
      const requested=Number(document.body.dataset.productId||new URLSearchParams(location.search).get('id'));
      const product = catalogue.find(p => p.id===requested||location.pathname.includes('/'+(window.NETBUD_PRODUCTS||[]).find(x=>Number(x.id)===Number(p.id))?.slug+'/'));
      const link = detail.querySelector('.product-detail-info .button-primary');
      if(product)showVariations(detail,product);
      if(product&&[5,10].includes(Number(product.id))&&!detail.querySelector('.artwork-links')){const box=document.createElement('div');box.className='artwork-links';const title=document.createElement('h3');title.textContent='Send Us Your Artwork';const text=document.createElement('p');text.textContent='Send your artwork by email or WhatsApp after ordering. Include your order number so we can match your files.';box.append(title,text);for(const [label,href] of [['Send Artwork by Email','mailto:orders@netbud.com.au?subject=NetBud%20Artwork%20Submission'],['Send Artwork via WhatsApp','https://wa.me/61425714451?text=Hi%20NetBud%2C%20I%20would%20like%20to%20send%20my%20artwork.']]){const a=document.createElement('a');a.textContent=label;a.href=href;box.append(a);}detail.querySelector('.product-detail-info')?.append(box);}
      if (product && product.sale_mode !== 'quote' && link && !link.dataset.storeCart) {
        link.dataset.storeCart=String(product.id);link.href='/checkout/';link.textContent='Add to Cart';
        link.onclick=()=>window.NetBud.addToCart(product.id,1);
      }
    }
    document.querySelectorAll('.product-card[data-product-id]').forEach(card => {
      const product = catalogue.find(p => Number(p.id) === Number(card.dataset.productId));
      if (!product || product.sale_mode === 'quote') return;
      const old = card.querySelector('.product-actions .button-primary');
      if (!old || old.hasAttribute('data-store-cart')) return;
      if(catalogue.some(p=>p.variant_of===product.id)){old.href=card.querySelector('.product-visual').href;old.textContent='Choose options';old.dataset.storeCart=String(product.id);return;}
      const button = document.createElement('button'); button.type = 'button';
      button.className = old.className; button.dataset.storeCart = String(product.id); button.textContent = 'Add to Cart';
      button.onclick = () => { if (window.NetBud.addToCart(product.id, 1)) button.textContent = 'Added to Cart'; };
      old.replaceWith(button);
    });
    document.querySelectorAll('.product-image-caption, .shop-hero .small.muted').forEach(el => el.remove());
    const cart = document.querySelector('.cart-link');
    if (cart) { cart.href = '/checkout/'; cart.setAttribute('aria-label', 'Shopping cart'); }
  }
  new MutationObserver(() => update()).observe(document.body, { childList: true, subtree: true });
  fetch('/api/shop-catalogue', {credentials:'same-origin',cache:'no-store'})
    .then(r => r.ok?r.json():fetch('/api/ordering/catalogue',{credentials:'same-origin',cache:'no-store'}).then(response=>{
      if(!response.ok)throw Error('Catalogue unavailable');
      return response.json();
    }))
    .then(rows => {
      if(Array.isArray(rows)){catalogue=rows.filter(row=>row.available!==false);if(rows.some(row=>row.display||row.available===false))applyPublished(rows);}
      update();
    })
    .catch(() => update());
  fetch('/api/shop-settings',{credentials:'same-origin',cache:'no-store'})
    .then(response=>response.ok?response.json():null)
    .then(settings=>{if(settings)window.NetBud?.refreshPublicBusiness?.(settings);})
    .catch(()=>{});
  update();
})();
