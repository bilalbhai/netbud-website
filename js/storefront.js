/* Connect the public catalogue to NetBud's existing customer checkout. */
(() => {
  'use strict';
  let catalogue = [];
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
      const product = catalogue.find(p => location.pathname.includes('/'+(window.NETBUD_PRODUCTS||[]).find(x=>Number(x.id)===Number(p.id))?.slug+'/'));
      const link = detail.querySelector('.product-detail-info .button-primary');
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
  fetch('/api/ordering/catalogue', {credentials:'same-origin',cache:'no-store'})
    .then(r => { if (!r.ok) throw Error('Catalogue unavailable'); return r.json(); })
    .then(rows => { if (Array.isArray(rows)) catalogue = rows; update(); })
    .catch(() => update());
  update();
})();
