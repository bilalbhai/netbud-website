// Build-time public copy corrections. No customer records or runtime credentials.
export const pickupArea='Local Pickup — Westfield Parramatta Area, NSW 2150';
export const configured='Fully configured by NetBud — ready to use.';
export function correctPublicText(text,name=''){
 text=text.replace(/"streetAddress"\s*:\s*"Westfield Parramatta area, NSW 2150",?/g,'');
 text=text.replace(/<p[^>]*>Your name, email and phone number are all we need to start\.<\/p>/g,'').replace(/<small>We’ll use your details to respond to this request\.[\s\S]*?<\/small>/g,'').replace(/<p[^>]*>We’ll use your details to respond to this request\.[\s\S]*?<\/p>/g,'');
 text=text.replace(/<p[^>]*>Required fields are marked \*\. Please don’t include passwords,[\s\S]*?<\/p>/g,'').replace(/<div[^>]*>\s*<strong>Before you send<\/strong>[\s\S]*?<\/div>/g,'');
 if(/shop(?:\.html|\/index\.html)$/.test(name))text=text.replace(/<section class="section shop-featured">[\s\S]*?<\/section>/g,'').replace(/<p class="small muted">Australian business · Clear scope · Personal support<\/p>/g,'');
 text=text.replace(/<p class="notice">Your final quote depends[\s\S]*?No payment is taken in this shop\.<\/p>/g,'').replace(/No\. The basket collects your selections for a quote enquiry\.[^<]*/g,'No. Add items to your cart, review your order and pay securely through Stripe. Custom services receive a separate quotation.');
 text=text.replace(/NetBud is GST-registered\. /g,'').replace(/Thoughtful design and hands-on development, shaped around each business\. Explore the authorised PACES website and clearly labelled fictional design concepts\./g,'Selected client work and original website concepts, designed and developed by NetBud.').replace(/Fictional demonstration projects/g,'Website concepts');
 if(/nfc-google-review-card/.test(name))text=text.replace(/(?:A\$|\$)39(?:\.00)?/g,'A$38.99').replace(/"price"\s*:\s*"?39(?:\.00)?"?/g,'"price":"38.99"');
 if(/custom-nfc-business-card/.test(name))text=text.replace(/(?:A\$|\$)39(?:\.00)?/g,'A$55.99').replace(/"price"\s*:\s*"?39(?:\.00)?"?/g,'"price":"55.99"');
 // Remove the previous page-only trigger; the shared session bootstrap runs before paint.
 text=text.replace(/<script>\s*\(function\(\)\{[\s\S]*?window\.__netbudBootTimer[\s\S]*?<\/script>/g,'');
 return text;
}
export function correctMain(text){
 return correctPublicText(text).replace(/var workReveal = [^;\n]+;/,"var workReveal = ''; ").replace('<span class="portfolio-status">\' + escapeHtml(project.status) + \'</span>','')
  .replace("function productHref(product) { return localPath('shop/' + product.slug + '.html'); }",
    "function productHref(product) { return product.managedNew ? '/product/?id=' + product.id : localPath('shop/' + product.slug + '.html'); }")
  .replace("return (filterState.category === 'All' || p.category === filterState.category)",
    "return p.available !== false && !p.variantOf && (filterState.category === 'All' || p.category === filterState.category)")
  .replace("result.length+' of '+products.length","result.length+' of '+products.filter(function(p){return p.available!==false&&!p.variantOf;}).length")
  .replace("if(!product){container.innerHTML=", "if(!product||product.available===false){container.innerHTML=")
  .replace("updateCanonical(safeSiteUrl()+'/shop/'+product.slug+'.html');","updateCanonical(safeSiteUrl()+productHref(product));")
  .replace("'From ' + escapeHtml(formatCurrency(price))", "(product.managedFixed ? '' : 'From ') + escapeHtml(formatCurrency(price))")
  .replace("    formatCurrency: formatCurrency,",`    formatCurrency: formatCurrency,
    refreshPublishedCatalogue: function () {
      loadCart();
      updateCartCount();
      renderCart();
      var filter = document.getElementById('category-filter');
      if (filter) {
        var existing = Array.from(filter.options).map(function(option){return option.value;});
        products.filter(function(p){return p.available!==false&&!p.variantOf;}).forEach(function(p){
          if(existing.indexOf(p.category)!==-1)return;
          existing.push(p.category);
          filter.append(new Option(p.category,p.category));
        });
      }
      renderCatalogue();
      var detail=document.querySelector('[data-product-detail]');
      var detailId=document.body.dataset.productId||new URLSearchParams(location.search).get('id');
      var product=productById(detailId);
      if(detail&&product&&(product.managed||product.available===false)){
        renderProductDetail();
        setupForms(detail);
      }
      if(document.body.dataset.page!=='home')renderFeaturedProducts();
    },`);
}
export function correctProducts(products){return products.map(p=>[5,10].includes(p.id)?{...p,price:p.id===10?38.99:55.99,startingAt:false,purchasable:true,description:p.id===10?'Make it easier for customers to leave a Google review. We professionally configure your NFC card with your business’s Google review link before dispatch, so it arrives ready to use.':'Share your business and professional contact information with a simple tap. We configure your NFC business card with your selected business or contact link before dispatch, so it arrives ready to use.',features:[configured,...p.features.filter(x=>x!==configured)],note:configured}:p);}
