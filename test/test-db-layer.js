const assert=require('assert');
const {validateListing, publicListing, hashToken}=require('../api/_lib');
// valid
let v=validateListing({title:'هاتف تجريبي',category:'phones',wilaya:'وهران',phone:'0550000000',price:1000,photos:[],sellerPledge:true});
assert.deepStrictEqual(v.errs,[]);
// invalid: short title, bad phone, no price, oversized photo
v=validateListing({title:'x',category:'',wilaya:'',phone:'12',price:0,photos:['data:image/jpeg;base64,'+'A'.repeat(500000)]});
assert.ok(v.errs.includes('title')&&v.errs.includes('phone')&&v.errs.includes('price')&&v.errs.includes('photo_too_large'));
// public mapping hides seller id, keeps country
const pub=publicListing({id:'u1',title:'t',description:'d',category:'c',price_dzd:'500',price_pi:null,negotiable:true,condition:'مستعمل',country_code:'DZ',wilaya:'وهران',city:null,phone:'0550',photos:[],pi_username:null,created_at:'x',expires_at:'y'});
assert.strictEqual(pub.price,500); assert.strictEqual(pub.country,'DZ'); assert.strictEqual(pub.seller,null);
// token hashing stable, not raw
assert.strictEqual(hashToken('abc'),hashToken('abc')); assert.notStrictEqual(hashToken('abc'),'abc');
// handler without DATABASE_URL -> 503 database_not_configured (honest, no fake success)
delete process.env.DATABASE_URL;
const handler=require('../api/listings');
let status,body;
handler({method:'GET',query:{},headers:{}},{status(c){status=c;return this;},json(b){body=b;}}).then(()=>{
  assert.strictEqual(status,503); assert.strictEqual(body.error,'database_not_configured');
  console.log('ALL TESTS PASS');
});
// stores: handler without DB must answer 503 honestly
const stores=require('../api/stores');
let code=0; stores({method:'GET',query:{}},{status(c){code=c;return this;},json(){}}).then(()=>console.log('stores no-db status',code));

// --- Pi stores directory: verified vs unverified sections ---
const fs=require('fs'), path=require('path');
const html=['index.html','app.js','i18n-fr.js','i18n-en.js','stores.js','extras.js','app.css','theme-init.js'].map(f=>fs.readFileSync(path.join(__dirname,'..',f),'utf8')).join('\n');
const schema=fs.readFileSync(path.join(__dirname,'..','db','schema.sql'),'utf8');
// 17 verified seeds (stores only, no games), each with verified:true
for(const n of ['خدماتي Khadamati','Map of Pi','PyNook','GPM GlobalPiMarket','Piketplace (Pi Marketplace)','Daabia Mall','Watugot','Starmax','Topup Pi','Servers Pi Hosting','Zynmart','KaPioneeR','boostr.','BSMonPi','1pi Mall','MyFestMap','Indo Digitalpi Indonesia'])
  assert.ok(html.includes(n)&&schema.includes(n),'verified seed missing: '+n);
// 24 unverified names present in UI seed + schema, with warnings
for(const n of ['PiChain Mall','PiBarter Mall','Workforce Pool','YouPi','Pailot','PiGoods','SEVN','Salla Shop','AfriPiMall','Zypto','Pitogo Travel','IPM Marketplace','FCN Mart','168pi Shopping Mall','EasyGoods','City for Pi','Jara Mart','GEEKSAN','GCV SHOPPING MALL','BenzConnet','E-marketpi','CTF marketplace','local store','تطبيقات علامات مقلّدة (Testnet)']){
  assert.ok(html.includes(n),'unverified missing in UI: '+n);
  assert.ok(schema.includes(n),'unverified missing in schema: '+n);
}
assert.strictEqual((html.match(/verified:false,warning:/g)||[]).length,24,'exactly 24 unverified seeds with warnings');
assert.strictEqual((html.match(/verified:true/g)||[]).length,17,'exactly 17 verified seeds');
// high-risk PiBarter site must never be linked anywhere in the codebase
for(const f of ['index.html','db/schema.sql','api/stores.js'])
  assert.ok(!fs.readFileSync(path.join(__dirname,'..',f),'utf8').includes('lgkm'),'lgkm link leaked in '+f);
// unverified seeds carry no url
assert.ok(!/verified:false,warning:[^}]*url:"https/.test(html),'unverified seed must not carry a link');
// schema supports the section; API exposes section param + warning, strips unverified links
assert.ok(schema.includes("'unverified'")&&schema.includes('warning_reason'),'schema unverified support');
const storesApi=fs.readFileSync(path.join(__dirname,'..','api','stores.js'),'utf8');
assert.ok(storesApi.includes("section")&&storesApi.includes('warning_reason'),'api section/warning support');
// stores handler without DB: 503 for both sections
for(const query of [{},{section:'unverified'}]){
  let c=0; stores({method:'GET',query},{status(x){c=x;return this;},json(){}})
    .then(()=>assert.strictEqual(c,503,'stores 503 for '+JSON.stringify(query)));
}
console.log('STORES SECTION TESTS PASS');

// --- Optional directory rating ---
const {validateDirectoryStars, directoryRatingSummary}=require('../api/_lib');
assert.strictEqual(validateDirectoryStars(1),1);
assert.strictEqual(validateDirectoryStars(5),5);
assert.strictEqual(validateDirectoryStars(0),null);
assert.strictEqual(validateDirectoryStars(6),null);
assert.strictEqual(validateDirectoryStars(3.5),null);
assert.strictEqual(validateDirectoryStars('x'),null);
// honest summary: zero ratings -> no average (nothing fake shown)
assert.deepStrictEqual(directoryRatingSummary(0,null),{count:0,average:null});
assert.deepStrictEqual(directoryRatingSummary(3,4.333),{count:3,average:4.3});
assert.ok(schema.includes('directory_ratings')&&schema.includes('stars between 1 and 5'),'directory_ratings schema');
assert.ok(html.includes('هل أفادك دليل المتاجر؟ قيّمنا')&&html.includes('اختياري تمامًا'),'rating prompt Arabic + optional');
assert.ok(html.includes('dir-rating-dismiss'),'rating dismissible');
const ratingApi=fs.readFileSync(path.join(__dirname,'..','api','directory-rating.js'),'utf8');
assert.ok(ratingApi.includes('on conflict (user_id)'),'one rating per device, updatable');
const ratingHandler=require('../api/directory-rating');
for(const req of [{method:'GET',headers:{}},{method:'POST',headers:{},body:{stars:5}}]){
  let c=0; ratingHandler(req,{status(x){c=x;return this;},json(){}})
    .then(()=>assert.strictEqual(c,503,'directory-rating 503 without DB'));
}
console.log('DIRECTORY RATING TESTS PASS');

// --- Map of Pi button + own world map ---
assert.ok(html.includes('ابحث عن متجر قريب منك على Map of Pi')&&html.includes('https://mapofpi.pinet.com'),'Map of Pi prominent button');
assert.ok(html.includes('stores-map-toggle')&&html.includes('leaflet@1.9.4')&&html.includes('tile.openstreetmap.org'),'lazy Leaflet/OSM map');
assert.ok(!/<script[^>]+leaflet/.test(html),'Leaflet not loaded upfront (lazy only)');
assert.strictEqual((html.match(/lat:-?[0-9.]+,lng:-?[0-9.]+,geoLevel:/g)||[]).length,6,'exactly 6 pinned verified stores (known coords only)');
assert.ok(html.includes('متاجر عالمية بلا موقع محدد (لا دبوس)'),'global stores listed honestly, no invented pins');
assert.ok(schema.includes('geo_level')&&schema.includes('lat numeric'),'schema lat/lng/geo_level');
assert.ok(storesApi.includes('geoLevel')&&storesApi.includes('Number(r.lat)'),'api exposes coords');
// Regression 2027-01-01: stores/map block was nested inside the category click handler,
// so the map toggle listener never registered on load (button did nothing, card stayed collapsed).
assert.ok(html.indexOf('catsEl.appendChild(b);')<html.indexOf('var SEED_STORES='),'stores block is top-level, not inside category click handler');
assert.strictEqual((html.match(/\$\("stores-map-toggle"\)\.addEventListener/g)||[]).length,1,'map toggle listener registered exactly once');
assert.ok(html.includes('cdn.jsdelivr.net/npm/leaflet@1.9.4'),'Leaflet CDN fallback if unpkg blocked');
console.log('STORES MAP TESTS PASS');

// --- Review fixes 2027-01-01 (all 11) ---
const {maskPhone, clampPagination, validateStoreSuggestion}=require('../api/_lib');
// 1 no false session-only / DB-not-activated claims
assert.ok(!html.includes('يبقى في هذي الجلسة برك')&&!html.includes('قاعدة البيانات ماشي مفعّلة'),'false session/DB banner removed');
assert.ok(html.includes('يُحفظ في قاعدة البيانات'),'honest DB persistence note');
// 2 stores API unverified section + UI loads both sections
assert.ok(html.includes("/api/stores?section=verified")&&html.includes("/api/stores?section=unverified"),'UI loads both store sections');
assert.ok(storesApi.includes("'unverified'"),'api unverified section');
// 3 Daabia canonical, PiChain no link anywhere
assert.ok(html.includes('https://daabiamall.com/')&&!html.includes('www.daabiamall'),'Daabia canonical link');
assert.ok(schema.includes("url=null")&&schema.includes("name='PiChain Mall'"),'PiChain link nulled in schema');
assert.ok(!/PiChain Mall[^}]*url:"https/.test(html),'PiChain seed has no link');
// 4 verified no-link instruction + copy name
assert.ok(html.includes('data-copy-name')&&html.includes('انسخ اسم المتجر')&&html.includes('Pi Browser ← Pi Apps ← ابحث عن'),'no-link instruction + copy name');
// 5 map incomplete warning
assert.ok(html.includes('خريطة غير مكتملة')&&html.includes('6 من 17'),'map incomplete warning');
// 6 delete -> my listings + title toast + highlight
assert.ok(html.includes('حُذف الإعلان: ')&&html.includes('mineTab = "mine"; showView("mine")')&&html.includes('classList.add("flash")'),'delete returns to mine with title');
// 7 country filter from data
assert.ok(html.includes('buildStoreCountries')&&html.includes('country:"GH"')&&html.includes('country:"ID"'),'country filter built from data');
// 8 report reason + confirm + not own (UI + API)
const reportsApi=fs.readFileSync(path.join(__dirname,'..','api','reports.js'),'utf8');
assert.ok(html.includes('report-reason')&&html.includes('تأكيد التبليغ')&&html.includes('لا يمكنك التبليغ عنه'),'report UI reason/confirm/not-own');
assert.ok(reportsApi.includes('cannot_report_own_listing')&&reportsApi.includes('reason_required'),'report API guards');
// 9 suggest duplicate/Pi validation, toast after server
assert.ok(html.includes('s-accepts-pi')&&html.includes('موجود في الدليل أصلًا'),'suggest UI duplicate/Pi');
assert.ok(storesApi.includes('duplicate_store')&&storesApi.includes('validateStoreSuggestion'),'suggest API duplicate/Pi');
assert.deepStrictEqual(validateStoreSuggestion({name:'Shop',url:'https://shop.example.com',desc:'يبيع سلعًا ويقبل Pi فعلًا',acceptsPi:true}).errs,[]);
assert.ok(validateStoreSuggestion({name:'Shop',url:'https://shop.example.com',desc:'يبيع سلعًا كثيرة جدًا هنا'}).errs.includes('acceptsPi'),'Pi affirmation required');
// 10 phone masked in list, full in detail; pagination clamped
assert.strictEqual(maskPhone('0550000000'),'05••••••00');
const pubList=publicListing({id:'u2',title:'t',description:'d',category:'c',price_dzd:'1',negotiable:false,condition:'مستعمل',country_code:'DZ',wilaya:'وهران',phone:'0550000000',photos:[],mine:true});
assert.strictEqual(pubList.phone,null); assert.strictEqual(pubList.phoneMasked,'05••••••00'); assert.strictEqual(pubList.mine,true);
assert.strictEqual(publicListing({phone:'0550000000'},{detail:true}).phone,'0550000000');
assert.deepStrictEqual(clampPagination({limit:999,offset:-3}),{limit:50,offset:0});
assert.deepStrictEqual(clampPagination({}),{limit:24,offset:0});
assert.ok(html.includes('load-more')&&html.includes('phoneMasked'),'pagination UI + masked phone');
// 11 reset filters, toast grammar/position, default category أخرى
assert.ok(html.includes('reset-filters')&&html.includes('reset-store-filters'),'reset filters buttons');
assert.ok(html.includes('أُضيف إلى المفضلة')&&html.includes('نُشر إعلانك')&&!html.includes('تزاد للمفضلة'),'toast grammar');
assert.ok(/\.toast\{[^}]*top:/.test(html),'toast at top, not over bottom nav');
assert.ok(html.includes('$("f-category").value = "other"'),'default category أخرى');
// PiNet warn + copy link
assert.ok(html.includes('isPinet')&&html.includes('data-copy-url')&&html.includes('انسخ الرابط')&&html.includes('يُفتح داخل Pi Browser'),'PiNet warning + copy link');
console.log('REVIEW FIXES TESTS PASS');

// --- Piketplace-inspired original features: cards/account/i18n/Boost ---
assert.ok(html.includes('lang-select')&&html.includes("SoukDZI18n('fr',")&&html.includes("SoukDZI18n('en',")&&html.includes("ensureLang")&&html.includes('soukdz_lang'),'AR/FR/EN language selector persisted');
assert.ok(html.includes("document.documentElement.dir = (lang === 'ar') ? 'rtl' : 'ltr'"),'dir flips for FR/EN');
assert.ok(html.includes('account-card')&&html.includes('stat-mine')&&html.includes('stat-favs')&&html.includes('stat-rating'),'account page stats');
assert.ok(html.includes('stock-badge')&&html.includes('f-stock')&&html.includes('f-price-pi'),'stock badge + Pi price form');
assert.ok(html.includes('boost-badge')&&html.includes('data-boost')&&html.includes('boostSoon'),'Boost badge + placeholder');
const vStock=validateListing({title:'منتج تجريبي',category:'other',wilaya:'وهران',phone:'0550000000',price:100,pricePi:2.5,stock:3,photos:[],sellerPledge:true});
assert.deepStrictEqual(vStock.errs,[]); assert.strictEqual(vStock.pricePi,2.5); assert.strictEqual(vStock.stock,3);
assert.ok(validateListing({title:'منتج تجريبي',category:'other',wilaya:'وهران',phone:'0550000000',price:100,pricePi:-1,stock:-2,photos:[]}).errs.includes('stock'));
const pubStock=publicListing({price_dzd:'100',price_pi:'2.5',stock_quantity:0,featured_until:new Date(Date.now()+86400000).toISOString(),phone:'0550000000',photos:[]});
assert.strictEqual(pubStock.pricePi,2.5); assert.strictEqual(pubStock.stock,0); assert.strictEqual(pubStock.featured,true);
assert.strictEqual(publicListing({phone:'0550000000',photos:[]}).stock,1,'legacy rows default stock 1');
assert.ok(schema.includes('stock_quantity'),'schema stock_quantity');
console.log('PRODUCT CARDS / ACCOUNT / I18N / BOOST TESTS PASS');

// --- Second pack: urgency / seller badge+stars / suggestions / similar / share / price-drop ---
assert.ok(html.includes('stockBadgeHtml')&&html.includes('بقي')&&html.includes('stock <= 5'),'stock urgency بقي X for low stock');
assert.ok(html.includes('sellerHtml')&&html.includes('بائع موثّق بـ Pi')&&html.includes('لا تقييم بعد'),'verified seller badge + honest no-rating placeholder');
assert.ok(!html.includes('★ 5.0')&&!html.includes('sellerRating:5'),'no fake seller stars');
const pubSeller=publicListing({phone:'0550000000',photos:[],pi_username:'riad'});
assert.strictEqual(pubSeller.sellerVerified,true); assert.strictEqual(pubSeller.sellerRating,null); assert.strictEqual(pubSeller.sellerRatingCount,0);
assert.strictEqual(publicListing({phone:'0550000000',photos:[]}).sellerVerified,false);
assert.ok(html.includes('data-suggest-title')&&html.includes('normAr')&&html.includes('اقتراحات فورية'),'instant title suggestions, Arabic-normalized');
assert.ok(html.includes('similarHtml')&&html.includes('data-similar')&&html.includes('منتجات مشابهة'),'similar products in detail');
assert.ok(html.includes('listingUrl')&&html.includes('#listing=')&&html.includes('sheet-copy-link')&&html.includes('openFromHash'),'share/copy listing link + deep link');
assert.ok(html.includes('soukdz_fav_prices')&&html.includes('priceDropHtml')&&html.includes('checkPriceDrops')&&html.includes('انخفض السعر'),'local price-drop note for favorites');
console.log('SECOND PACK TESTS PASS');

// --- Complete FR/EN: categories, wilaya/sort/price filters, empty states, toasts ---
(function(){
  // every I18N key present in all three languages (parse the three dicts)
  const i18nSrc = 'var I18N = {' + html.slice(html.indexOf('ar:{'), html.indexOf('var lang =')).replace(/}\s*;\s*$/, '')
    + "fr:" + html.slice(html.indexOf("SoukDZI18n('fr',") + 16, html.indexOf(");", html.indexOf("SoukDZI18n('fr',"))) + ","
    + "en:" + html.slice(html.indexOf("SoukDZI18n('en',") + 16, html.indexOf(");", html.indexOf("SoukDZI18n('en',"))) + "};";
  const dicts = {};
  for (const L of ['ar','fr','en']){
    const start = i18nSrc.indexOf(L+':{');
    assert.ok(start >= 0, 'I18N dict '+L);
    // dict ends at the next "},\n    xx:{" or final "}\n  };"
    const rest = i18nSrc.slice(start);
    const end = rest.search(/\},\s*\n\s*(?:fr|en):\{|\}\s*\n\s*\};/);
    const body = rest.slice(0, end);
    dicts[L] = new Set([...body.matchAll(/(?:^|[,{])([A-Za-z][A-Za-z0-9]*):"/g)].map(m=>m[1]));
  }
  for (const k of dicts.ar){
    assert.ok(dicts.fr.has(k), 'FR missing I18N key: '+k);
    assert.ok(dicts.en.has(k), 'EN missing I18N key: '+k);
  }
  assert.strictEqual(dicts.fr.size, dicts.ar.size, 'FR/AR key parity');
  assert.strictEqual(dicts.en.size, dicts.ar.size, 'EN/AR key parity');
  // scope keys explicitly
  for (const k of ['wilaya','sort','sortNew','sortCheap','sortExpensive','priceFrom','priceTo','noLimit','resetFilters','allWilayas','loadMore','emptyNoMatchTitle','emptyNoListingsTitle','emptyFavsTitle','emptyMineTitle','emptyStoresTitle','toastFavAdded','toastDeleted','toastPostedSaved','toastResetFilters'])
    for (const L of ['ar','fr','en']) assert.ok(dicts[L].has(k), L+' missing '+k);
  // categories trilingual + dynamic relabel
  for (const n of ['Voitures','Téléphones','Immobilier','Vêtements','Meubles','Électronique','Cars','Phones','Property','Clothes','Furniture','Electronics'])
    assert.ok(html.includes(n), 'category translation missing: '+n);
  assert.ok(html.includes('function catName') && html.includes('refreshI18nDynamic') && html.includes('cat-name'), 'categories relabel on language switch');
  assert.ok(html.includes('catName(c)') && html.includes('catName(catById(o.value))'), 'tiles + post-form category options translated');
  // wilaya latin names parallel to 58 Arabic, values stay canonical
  const latin = html.match(/var WILAYAS_LATIN = \[([\s\S]*?)\];/)[1];
  assert.strictEqual((latin.match(/"/g)||[]).length/2, 58, '58 latin wilaya names');
  for (const n of ['Oran','Alger','Constantine','Tizi Ouzou','Bordj Bou Arréridj','El Meniaa'])
    assert.ok(latin.includes('"'+n+'"'), 'wilaya latin missing: '+n);
  assert.ok(html.includes('function wilayaName') && html.includes("o.value === \"all\""), 'wilaya display translated, value canonical');
  // sort/price filter static hooks
  for (const hook of ['data-i18n="wilaya"','data-i18n="sort"','data-i18n="sortNew"','data-i18n="sortCheap"','data-i18n="sortExpensive"','data-i18n="priceFrom"','data-i18n="priceTo"','data-i18n-placeholder="noLimit"','data-i18n="resetFilters"','data-i18n="loadMore"'])
    assert.ok(html.includes(hook), 'filter i18n hook missing: '+hook);
  // empty states via t(), no hard-coded Arabic emptyHtml calls
  assert.ok(!/emptyHtml\("[^"]*[\u0600-\u06FF]/.test(html), 'no hard-coded Arabic empty state');
  for (const k of ['emptyNoMatchTitle','emptyNoListingsTitle','emptyFavsTitle','emptyMineTitle','emptyStoresTitle','postYourListing'])
    assert.ok(html.includes("t('"+k+"')"), 'empty state uses t(): '+k);
  // all toasts via t(): no Arabic string literal passed to toast()/copyText()
  assert.ok(!/toast\("[^"]*[\u0600-\u06FF]/.test(html), 'no hard-coded Arabic toast');
  assert.ok(!/copyText\([^)]*"[^"]*[\u0600-\u06FF]/.test(html), 'no hard-coded Arabic copy toast');
  const toastKeys = [...html.matchAll(/toast\(t\('([A-Za-z]+)'\)\)/g)].map(m=>m[1]);
  assert.ok(toastKeys.length >= 12, 'toasts routed through t(): '+toastKeys.length);
  for (const k of toastKeys) for (const L of ['ar','fr','en']) assert.ok(dicts[L].has(k), L+' missing toast key '+k);
  console.log('COMPLETE I18N TESTS PASS');
})();

// --- Now+later roadmap: illustrated cats / offers / Pi chips / points / ambassador / later ---
(function(){
  for (const em of ['🚗','📱','🏠','👕','🛋️','📺','🛠️','🧺'])
    assert.ok(html.includes('emoji:"'+em+'"'), 'category emoji missing: '+em);
  assert.ok(html.includes('class="emoji"') && html.includes('c.emoji'), 'illustrated category tiles render emoji');
  // offers: old price validated strictly above current, discount computed, no fake badge
  const vOffer=validateListing({title:'منتج بعرض',category:'other',wilaya:'وهران',phone:'0550000000',price:800,oldPrice:1000,photos:[],sellerPledge:true});
  assert.deepStrictEqual(vOffer.errs,[]); assert.strictEqual(vOffer.oldPrice,1000);
  assert.ok(validateListing({title:'منتج بعرض',category:'other',wilaya:'وهران',phone:'0550000000',price:800,oldPrice:800,photos:[]}).errs.includes('oldPrice'),'oldPrice must exceed price');
  assert.ok(validateListing({title:'منتج بعرض',category:'other',wilaya:'وهران',phone:'0550000000',price:800,oldPrice:500,photos:[]}).errs.includes('oldPrice'));
  assert.strictEqual(validateListing({title:'منتج عادي',category:'other',wilaya:'وهران',phone:'0550000000',price:800,photos:[],sellerPledge:true}).oldPrice,null);
  assert.strictEqual(publicListing({price_dzd:'800',old_price_dzd:'1000',phone:'0550000000',photos:[]}).oldPrice,1000);
  assert.strictEqual(publicListing({price_dzd:'800',old_price_dzd:'700',phone:'0550000000',photos:[]}).oldPrice,null,'stale/invalid old price hidden');
  assert.ok(html.includes('discountBadgeHtml') && html.includes('f-old-price') && html.includes("t('offer')"),'discount badge + old price form');
  assert.ok(schema.includes('old_price_dzd') && schema.includes('add column if not exists old_price_dzd'),'schema old_price_dzd + migration');
  const listingsApi=fs.readFileSync(path.join(__dirname,'..','api','listings.js'),'utf8');
  assert.ok(listingsApi.includes('old_price_dzd') && listingsApi.includes('${v.oldPrice}'),'api persists old price');
  // under-X-Pi chips
  assert.ok(html.includes('PI_CHIPS = [1, 5, 10, 50, 100]') && html.includes('data-pi-max') && html.includes('≤ '),'Pi chips rendered');
  assert.ok(html.includes('Number(l.pricePi) <= activePiMax'),'chip filter requires pricePi <= chip');
  assert.ok(html.includes('activePiMax = null; renderPiChips();'),'reset clears Pi chip');
  // daily points local, no money
  assert.ok(html.includes('soukdz_points') && html.includes('claim-points') && html.includes('lastClaim === S.todayKey()'),'daily points once/day local');
  assert.ok(html.includes('بلا قيمة مالية') && html.includes('لا تُستبدل بـ Pi'),'points honestly no monetary value');
  assert.ok(!html.includes('pointsToPi') && !html.includes('redeemPoints'),'no points redemption fake');
  // ambassador placeholder honest
  assert.ok(html.includes('ambassador-wilaya') && html.includes('soukdz_ambassador_interest'),'ambassador interest local');
  assert.ok(html.includes('لا سفراء معيّنين بعد') && html.includes('ليس طلبًا مرسلًا'),'ambassador honest placeholder');
  // later section disabled honest
  for (const k of ['laterAuctions','laterProtection','laterEscrow','laterDisabled'])
    assert.ok(html.includes('data-i18n="'+k+'"'),'later card: '+k);
  assert.strictEqual((html.match(/class="btn" disabled aria-disabled="true" data-i18n="laterDisabled"/g)||[]).length,3,'3 later actions disabled');
  assert.ok(html.includes('لا مزايدات ولا ودائع') && html.includes('لا ترسل Pi اعتمادًا عليها'),'later honest no-deposit warning');
  assert.ok(!html.includes('data-auction-bid') && !html.includes('escrowDeposit'),'no fake auction/escrow actions');
  console.log('NOW+LATER ROADMAP TESTS PASS');
})();

// --- أبحث عن reverse demand + store trust + converter + dark mode + PWA ---
(function(){
  const {validateWanted, publicWanted, validateStoreReport, STORE_REPORT_REASONS, WANTED_CATEGORIES}=require('../api/_lib');
  // wanted validation
  assert.deepStrictEqual(validateWanted({title:'أبحث عن هاتف',category:'phones',wilaya:'وهران',phone:'0550000000',budgetDzd:30000,budgetPi:5}).errs,[]);
  assert.deepStrictEqual(validateWanted({title:'أبحث عن هاتف',category:'phones',wilaya:'وهران',phone:'0550000000'}).budgetDzd,null,'budget optional');
  const badW=validateWanted({title:'x',category:'games',wilaya:'',phone:'12',budgetDzd:-1,budgetPi:0});
  for(const f of ['title','category','wilaya','phone','budgetDzd','budgetPi']) assert.ok(badW.errs.includes(f),'wanted invalid '+f);
  assert.ok(!WANTED_CATEGORIES.includes('games'),'no games category');
  // phone masked in list, full in detail
  const pubW=publicWanted({id:'w1',title:'t',description:'d',category:'phones',budget_dzd:'30000',budget_pi:'5',country_code:'DZ',wilaya:'وهران',phone:'0550000000',mine:true});
  assert.strictEqual(pubW.phone,null); assert.strictEqual(pubW.phoneMasked,'05••••••00');
  assert.strictEqual(pubW.budgetDzd,30000); assert.strictEqual(pubW.budgetPi,5); assert.strictEqual(pubW.mine,true);
  assert.strictEqual(publicWanted({phone:'0550000000'},{detail:true}).phone,'0550000000');
  // schema + api
  assert.ok(schema.includes('create table if not exists wanted_posts')&&schema.includes("status in ('active','fulfilled','removed','expired')"),'wanted_posts schema');
  const wantedApi=fs.readFileSync(path.join(__dirname,'..','api','wanted.js'),'utf8');
  assert.ok(wantedApi.includes('too_many_wanted')&&wantedApi.includes('publicWanted'),'wanted api anti-spam + masking');
  assert.ok(wantedApi.includes("buyer_id = ${user.id}"),'wanted delete owner-only');
  const wantedHandler=require('../api/wanted');
  for(const req of [{method:'GET',query:{},headers:{}},{method:'POST',headers:{},body:{}},{method:'DELETE',query:{id:'x'},headers:{}}]){
    let c=0; wantedHandler(req,{status(x){c=x;return this;},json(){}})
      .then(()=>assert.strictEqual(c,503,'wanted 503 without DB'));
  }
  // UI: form, list, local fallback honest, contact reveal, delete
  for(const hook of ['wanted-form','wanted-list','w-title','w-category','w-wilaya','w-budget-dzd','w-budget-pi','w-phone','data-wanted-contact','data-wanted-del','soukdz_wanted_local','toastWantedLocal','/api/wanted'])
    assert.ok(html.includes(hook),'wanted UI hook: '+hook);
  assert.ok(html.includes('محفوظ على جهازك فقط — لم يُنشر بعد'),'local wanted honestly labeled unpublished');
  // store last-verified: 17 seeds dated 2027-01-01, schema named update, api field, stale warning
  assert.strictEqual((html.match(/lastVerified:"2027-01-01"/g)||[]).length,17,'17 verified seeds last-verified 2027-01-01');
  assert.ok(schema.includes('last_verified_at')&&schema.includes("last_verified_at = '2027-01-01T00:00:00Z'"),'schema last_verified_at migration');
  assert.ok(schema.includes("name in ('خدماتي Khadamati'"),'last-verified update names stores, no blanket future dating');
  assert.ok(storesApi.includes('lastVerified')&&storesApi.includes('last_verified_at'),'api exposes lastVerified');
  assert.ok(html.includes('lastVerifiedHtml')&&html.includes('days > 90')&&html.includes('lastVerifiedStale'),'stale verification warning >90d');
  assert.ok(html.includes('lastVerifiedNone'),'missing date shown honestly');
  // report store
  assert.deepStrictEqual(validateStoreReport({storeName:'Map of Pi',reason:'scam'}).errs,[]);
  assert.ok(validateStoreReport({storeName:'x',reason:'nope'}).errs.includes('reason'));
  assert.deepStrictEqual(STORE_REPORT_REASONS,['not_accepting_pi','scam','closed','wrong_link','other']);
  assert.ok(schema.includes('create table if not exists store_reports')&&schema.includes('unique (reporter_id, store_name)'),'store_reports schema one per user/store');
  const srApi=fs.readFileSync(path.join(__dirname,'..','api','store-reports.js'),'utf8');
  assert.ok(srApi.includes('already_reported')&&srApi.includes('validateStoreReport'),'store-reports api');
  const srHandler=require('../api/store-reports');
  let sc=0; srHandler({method:'POST',headers:{},body:{storeName:'Map of Pi',reason:'scam'}},{status(x){sc=x;return this;},json(){}})
    .then(()=>assert.strictEqual(sc,503,'store-reports 503 without DB'));
  for(const hook of ['data-store-report','data-store-report-reason','storeReportHtml','soukdz_store_reports','/api/store-reports','reportStoreConfirm'])
    assert.ok(html.includes(hook),'store report UI hook: '+hook);
  // converter: manual rate only, no default value, GCV warning, saved on device
  for(const hook of ['conv-rate','conv-pi','conv-dzd','soukdz_pi_rate','converterNoRate','piApproxHtml'])
    assert.ok(html.includes(hook),'converter hook: '+hook);
  assert.ok(!/id="conv-rate"[^>]*value=/.test(html),'no invented default Pi rate');
  assert.ok(html.includes('ليس سعرًا رسميًا ولا حيًا')&&html.includes('GCV غير رسمي'),'converter honest: not official/live, GCV unofficial');
  assert.ok(html.includes('pi * r.rate')&&html.includes('dzd / r.rate'),'converter both directions');
  // dark mode optional, LIGHT forced on every load (user: dark background
  // does not support the app psychologically). Old saved dark is migrated
  // to light once; dark only by explicit toggle in the current session.
  assert.ok(html.includes('theme-toggle')&&html.includes('soukdz_theme'),'dark toggle present');
  assert.ok(html.includes('html[data-theme="dark"]'),'dark CSS variables');
  assert.ok(html.includes('if(localStorage.getItem("soukdz_theme")==="dark")localStorage.setItem("soukdz_theme","light")'),'old saved dark migrated to light');
  assert.ok(html.includes('soukdz_theme_light_migrated_v1'),'one-time light migration flag');
  assert.ok(html.includes('document.documentElement.dataset.theme="light"'),'light forced on load, saved dark ignored');
  assert.ok(!html.includes('dataset.theme="dark"'),'head script never applies saved dark');
  assert.ok(html.includes("sessionStorage.setItem('soukdz_theme_session'"),'dark toggle is session-only');
  assert.ok(html.includes("localStorage.setItem('soukdz_theme', 'light')"),'dark never persisted to localStorage');
  assert.ok(!html.includes("localStorage.setItem('soukdz_theme', dark"),'no persisting dark choice to localStorage');
  assert.ok(!html.includes('prefers-color-scheme: dark'),'no auto-dark: default stays light');
  assert.ok(html.includes('<meta name="color-scheme" content="light"'),'light color-scheme default');
  assert.ok(html.includes('<meta name="theme-color" content="#fff8ec"'),'light theme-color default');
  assert.ok(html.includes('html{scroll-behavior:smooth;background:#fff8ec;color-scheme:light}'),'html cream background');
  assert.ok(html.includes('background-color:#fff8ec'),'body cream background-color');
  // PWA manifest + sw + icons + install prompt
  const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,'..','manifest.webmanifest'),'utf8'));
  assert.strictEqual(manifest.short_name,'SoukDZ'); assert.strictEqual(manifest.display,'standalone');
  assert.strictEqual(manifest.start_url,'/'); assert.ok(manifest.icons.some(i=>i.sizes==='512x512'),'manifest 512 icon');
  for(const icon of ['icon-192.png','icon-512.png']){
    const buf=fs.readFileSync(path.join(__dirname,'..',icon));
    assert.deepStrictEqual([...buf.slice(0,4)],[0x89,0x50,0x4e,0x47],icon+' is a real PNG');
  }
  const sw=fs.readFileSync(path.join(__dirname,'..','sw.js'),'utf8');
  assert.ok(sw.includes("startsWith('/api/')")&&sw.includes('never cache API'),'sw never caches API');
  assert.ok(sw.includes('soukdz-shell-v4')&&sw.includes("req.mode === 'navigate'"),'sw shell cache + network-first navigation');
  for(const hook of ['rel="manifest"','beforeinstallprompt','appinstalled','install-btn','serviceWorker','register(\'/sw.js\')','apple-touch-icon'])
    assert.ok(html.includes(hook),'PWA hook: '+hook);
  assert.ok(html.includes('قد لا يدعمه Pi Browser'),'install honest about Pi Browser');
  console.log('WANTED / STORE TRUST / CONVERTER / DARK / PWA TESTS PASS');
})();

// --- Salla-inspired original: big cards / seller coupons local / order tracking disabled ---
(function(){
  // big product cards polish
  assert.ok(html.includes('.card .photo{aspect-ratio:1/1') && html.includes('@media(max-width:560px)') && html.includes('.grid{grid-template-columns:1fr;gap:18px}'),'big cards: square photo, 1-column mobile');
  assert.ok(html.includes('.card .price{font-size:25px}') && html.includes('-webkit-line-clamp:2'),'big price + 2-line title clamp');
  assert.ok(html.includes('photo-count') && html.includes('totalPhotos > 1') && html.includes('l.photoCount'),'photo count badge only when >1 photo');
  assert.ok(html.includes('@media(hover:hover){.card:hover'),'hover lift only on hover devices');
  // coupons: seller-created, local placeholder, honest
  for (const hook of ['coupons-box','coupon-form','coupon-code','coupon-discount','coupon-note','coupon-expiry','coupon-list','soukdz_coupons','renderCoupons','validCoupon','data-coupon-copy','data-coupon-del'])
    assert.ok(html.includes(hook),'coupon hook: '+hook);
  assert.ok(html.includes('محفوظة على هذا الجهاز فقط ولم تُنشر بعد') && html.includes('الخصم لا يُطبق تلقائيًا'),'coupons honestly local/unpublished, no auto discount');
  assert.ok(html.includes('لا رصيد داخلي ولا عملة خاصة'),'no internal balance / private token');
  assert.ok(html.includes('/^[A-Z0-9_-]{3,24}$/') && html.includes('discount >= 1 && discount <= 90'),'coupon code/discount validation');
  assert.ok(html.includes('expiry < S.todayKey()') && html.includes('x.code === code'),'coupon expiry + duplicate guard');
  assert.ok(!html.includes('/api/coupons') && !html.includes('applyCoupon') && !html.includes('sallaWallet') && !html.includes('rewardsWheel'),'no fake coupon API/redemption/wallet/wheel');
  // order tracking + delivery code: disabled coming-with-Pi UI
  for (const hook of ['orders-box','order-steps','order-number','delivery-code','track-order','orderStepPlaced','orderStepCode','ordersWarning'])
    assert.ok(html.includes(hook),'orders hook: '+hook);
  assert.ok(html.includes('id="order-number" type="text" disabled') && html.includes('id="delivery-code" type="text" disabled'),'order/delivery inputs disabled');
  assert.ok(html.includes('id="track-order" disabled aria-disabled="true"'),'track button disabled');
  assert.strictEqual((html.match(/class="order-step pending"/g)||[]).length,5,'5 pending order steps');
  assert.ok(html.includes('لا طلبات حقيقية ولا تتبع ولا أكواد استلام مفعّلة اليوم') && html.includes('لا تعطِ كود الاستلام'),'orders honest + delivery-code safety warning');
  assert.ok(!html.includes('/api/orders') && !html.includes('confirmDelivery') && !html.includes('generateDeliveryCode'),'no fake orders API/delivery confirmation');
  console.log('BIG CARDS / COUPONS / ORDER TRACKING TESTS PASS');
})();

// --- Seller shop pages / Khadamati link / notifications+dispute coming UI ---
(function(){
  const { publicListing } = require('../api/_lib');
  const a=publicListing({seller_id:'seller-uuid-1',phone:'0550000000',price_dzd:100});
  const b=publicListing({seller_id:'seller-uuid-1',phone:'0550000000',price_dzd:200});
  const c=publicListing({seller_id:'seller-uuid-2',phone:'0550000000',price_dzd:100});
  assert.ok(/^s-[0-9a-f]{16}$/.test(a.sellerKey),'opaque sellerKey format');
  assert.strictEqual(a.sellerKey,b.sellerKey,'same seller -> same shop key');
  assert.notStrictEqual(a.sellerKey,c.sellerKey,'different seller -> different shop key');
  assert.ok(!JSON.stringify(a).includes('seller-uuid-1'),'raw seller_id never exposed');
  assert.strictEqual(publicListing({phone:'0550000000',price_dzd:1}).sellerKey,null,'no seller -> null key');
  for (const hook of ['view-seller','seller-shop','seller-back','data-seller-shop','openSellerShop','renderSellerShop','sellerListings','sellerKeyOf','seller-search','shopSearchPh','#seller='])
    assert.ok(html.includes(hook),'seller shop hook: '+hook);
  assert.ok(html.includes("if (l.mine) return 'me'") && html.includes("'pi:' + l.seller"),'local seller fallback keys');
  assert.ok(html.includes('normAr(l.title') && html.includes('sellerQuery'),'search within seller shop, Arabic-normalized');
  assert.ok(html.includes('shopEmptyTitle') && html.includes('shopNote'),'honest shop empty state + note');
  assert.ok(html.includes('التواصل والدفع خارج SoukDZ اليوم'),'shop honest: contact/payment outside today');
  // Khadamati external link with PiNet warning + copy
  for (const hook of ['khadamati-box','khadamatiTitle','khadamatiOpen','khadamatiCopy','khadamatiWarn'])
    assert.ok(html.includes(hook),'khadamati hook: '+hook);
  assert.ok((html.match(/https:\/\/khadamati9428\.pinet\.com/g)||[]).length>=3,'khadamati pinet link + copy + seed');
  assert.ok(html.includes('رابط خارجي إلى تطبيق خدماتي') && html.includes('الطلب والدفع يتمّان هناك، لا هنا'),'khadamati honest external, orders/payment there');
  assert.ok(html.includes('لا تدفع لأي رابط آخر يدّعي أنه خدماتي'),'khadamati impersonation warning');
  // notifications + dispute: disabled honest coming UI, no fake APIs/permissions
  for (const hook of ['notifications-box','notifTitle','notif-enable','dispute-box','disputeTitle','dispute-open','disputeBtn'])
    assert.ok(html.includes(hook),'coming hook: '+hook);
  assert.ok(html.includes('id="notif-enable" disabled aria-disabled="true"'),'notifications button disabled');
  assert.ok(html.includes('id="dispute-open" disabled aria-disabled="true"'),'dispute button disabled');
  assert.ok(html.includes('لا إشعارات مفعّلة اليوم ولا إذن إشعارات يُطلب'),'notifications honest, no permission ask');
  assert.ok(html.includes('اليوم لا نزاع ولا استرداد داخل SoukDZ'),'dispute honest: none today');
  assert.ok(!html.includes('/api/notifications') && !html.includes('/api/disputes') && !html.includes('Notification.requestPermission') && !html.includes('openDispute('),'no fake notification/dispute APIs or permission prompt');
  console.log('SELLER SHOP / KHADAMATI / NOTIF+DISPUTE TESTS PASS');
})();

// --- Piket-inspired original: reference price/manual Pi, delivery, digital, pledge, cart, sell+, wilaya card ---
(function(){
  const base={title:'منتج تجريبي',category:'other',wilaya:'وهران',phone:'0550000000',price:10000,photos:[],sellerPledge:true};
  // seller pledge required and recorded
  assert.deepStrictEqual(validateListing(base).errs,[]);
  assert.strictEqual(validateListing(base).sellerPledge,true);
  assert.ok(validateListing({...base,sellerPledge:false}).errs.includes('sellerPledge'),'pledge checkbox required');
  assert.ok(validateListing({title:base.title,category:'other',wilaya:'وهران',phone:base.phone,price:1,photos:[]}).errs.includes('sellerPledge'),'missing pledge rejected');
  // delivery zones from array or comma/Arabic-comma string, deduped/capped; fee >=0, 0=free
  const vd=validateListing({...base,deliveryZones:'وهران، مستغانم, وهران',deliveryFee:500});
  assert.deepStrictEqual(vd.errs,[]); assert.deepStrictEqual(vd.deliveryZones,['وهران','مستغانم']); assert.strictEqual(vd.deliveryFee,500);
  assert.strictEqual(validateListing({...base,deliveryFee:0}).deliveryFee,0,'free delivery');
  assert.strictEqual(validateListing(base).deliveryFee,null,'fee optional/not set');
  assert.ok(validateListing({...base,deliveryFee:-1}).errs.includes('deliveryFee'));
  assert.strictEqual(validateListing({...base,deliveryZones:Array.from({length:15},(_,i)=>'zone'+i)}).deliveryZones.length,10,'zones capped at 10');
  // digital flag clears delivery zones/fee
  const vdig=validateListing({...base,isDigital:true,deliveryZones:['وهران'],deliveryFee:500});
  assert.strictEqual(vdig.isDigital,true); assert.deepStrictEqual(vdig.deliveryZones,[]); assert.strictEqual(vdig.deliveryFee,null);
  // public mapping
  const pubD=publicListing({price_dzd:'10000',phone:'0550000000',photos:[],is_digital:true,delivery_zones:[],delivery_fee_dzd:null,seller_pledge:true,wilaya:'وهران'});
  assert.strictEqual(pubD.isDigital,true); assert.strictEqual(pubD.sellerPledge,true); assert.strictEqual(pubD.wilaya,'وهران');
  const pubP=publicListing({price_dzd:'10000',phone:'0550000000',photos:[],is_digital:false,delivery_zones:['وهران'],delivery_fee_dzd:'500',seller_pledge:false});
  assert.deepStrictEqual(pubP.deliveryZones,['وهران']); assert.strictEqual(pubP.deliveryFee,500); assert.strictEqual(pubP.sellerPledge,false);
  assert.deepStrictEqual(publicListing({phone:'0550000000',photos:[]}).deliveryZones,[],'legacy rows safe defaults');
  // schema + migrations + API persistence/filter
  for(const col of ['is_digital boolean','delivery_zones text[]','delivery_fee_dzd numeric','seller_pledge boolean',
    'add column if not exists is_digital','add column if not exists delivery_zones','add column if not exists delivery_fee_dzd','add column if not exists seller_pledge','listings_digital_idx'])
    assert.ok(schema.includes(col),'schema/migration: '+col);
  const listingsApi=fs.readFileSync(path.join(__dirname,'..','api','listings.js'),'utf8');
  assert.ok(listingsApi.includes('is_digital,delivery_zones,delivery_fee_dzd,seller_pledge'),'api inserts new fields');
  assert.ok(listingsApi.includes("type === 'digital'")&&listingsApi.includes('l.is_digital = true')&&listingsApi.includes('l.is_digital = false'),'api digital/physical filter');
  // reference price -> approx Pi at MANUAL rate only, honest labels, no default/official rate
  for(const hook of ['referencePrice','f-manual-rate','f-pi-approx','updatePiApprox','refPiApprox','approxPiFromRef','noManualRate','soukdz_pi_rate'])
    assert.ok(html.includes(hook),'reference/manual hook: '+hook);
  assert.ok(html.includes('price / r.rate')&&html.includes('Number(l.price) / r.rate'),'DZD reference converts to Pi via manual rate');
  assert.ok(html.includes('ليس سعرًا رسميًا ولا حيًا')&&html.includes('لا سعر رسمي عندنا'),'manual rate honestly not official/live');
  assert.ok(!/id="f-manual-rate"[^>]*value=/.test(html),'no invented default manual rate in post form');
  // post form fields + pledge gate + digital disables delivery
  for(const hook of ['f-digital','f-delivery-zones','f-delivery-fee','f-pledge','sellerPledgeText','pledgeRequired','filter-type','data-i18n="digital"','data-i18n="physical"'])
    assert.ok(html.includes(hook),'form/filter hook: '+hook);
  assert.ok(html.includes('if (!$("f-pledge").checked) problems.push(t(\'pledgeRequired\'))'),'UI blocks posting without pledge');
  assert.ok(html.includes('$("f-delivery-zones").disabled = this.checked'),'digital disables delivery fields');
  assert.ok(html.includes('typeF === "digital" && !l.isDigital')&&html.includes('typeF === "physical" && l.isDigital'),'client digital/physical filter');
  assert.ok(html.includes('$("filter-type").value = "all"'),'reset clears type filter');
  // wilaya prominent on card + detail, digital/pledge/delivery shown
  assert.ok((html.match(/wilaya-badge/g)||[]).length>=4,'wilaya badge CSS+card+detail+cart');
  assert.ok(html.includes('📍 '+String.fromCharCode(39)+'+esc(wilayaName(l.wilaya))')||html.includes('wilaya-badge">📍'),'wilaya on card');
  for(const hook of ['digital-badge','pledge-badge','deliveryHtml','deliversTo','deliveryFree','deliveryNotSet','digitalDelivery'])
    assert.ok(html.includes(hook),'card/detail hook: '+hook);
  assert.ok(html.includes('ليس ضمانًا من SoukDZ'),'pledge honestly not a platform guarantee');
  // local cart: add/qty/remove/clear/totals, honest no checkout, stock guard
  for(const hook of ['view-cart','cart-fab','cart-count','cart-list','cart-totals','soukdz_cart','loadCart','addToCart','renderCart','data-add-cart','sheet-add-cart','data-cart-inc','data-cart-dec','data-cart-del','cart-clear','cartCheckoutNote','toastCartOut'])
    assert.ok(html.includes(hook),'cart hook: '+hook);
  assert.ok(html.includes('لا إتمام شراء ولا دفع داخل SoukDZ اليوم'),'cart honest: no checkout/payment today');
  assert.ok(!html.includes('/api/cart')&&!html.includes('/api/checkout')&&!html.includes('placeOrder'),'no fake cart/checkout API');
  assert.ok(html.includes('subtotal + delivery')&&html.includes('total / r.rate'),'cart totals + manual-rate Pi approx');
  // prominent sell + button
  assert.ok(html.includes('data-nav="post" class="post"')&&html.includes('بيع +')&&html.includes('Vendre +')&&html.includes('Sell +'),'prominent sell + in bottom nav, 3 languages');
  assert.ok(html.includes('nav.bottom button.post .plus{width:58px'),'sell + enlarged');
  console.log('PIKET-INSPIRED / DELIVERY / DIGITAL / PLEDGE / CART TESTS PASS');
})();

// --- Remaining Arabic in FR/EN (footer/title/aria/sections/video) + trust page ---
(() => {
  const i18nSrc = 'var I18N = {' + html.slice(html.indexOf('ar:{'), html.indexOf('var lang =')).replace(/}\s*;\s*$/, '')
    + "fr:" + html.slice(html.indexOf("SoukDZI18n('fr',") + 16, html.indexOf(");", html.indexOf("SoukDZI18n('fr',"))) + ","
    + "en:" + html.slice(html.indexOf("SoukDZI18n('en',") + 16, html.indexOf(");", html.indexOf("SoukDZI18n('en',"))) + "};";
  const I18N = eval('(' + i18nSrc.replace(/^var I18N = /, '').replace(/;\s*$/, '') + ')');
  // exact key parity + no Arabic inside FR/EN UI strings
  assert.deepStrictEqual(Object.keys(I18N.fr).sort(), Object.keys(I18N.ar).sort(), 'FR/AR I18N key parity');
  assert.deepStrictEqual(Object.keys(I18N.en).sort(), Object.keys(I18N.ar).sort(), 'EN/AR I18N key parity');
  for (const L of ['fr','en']) for (const [k,v] of Object.entries(I18N[L]))
    assert.ok(!/[\u0600-\u06FF]/.test(v), L+' I18N value must not contain Arabic: '+k+' = '+v);
  // title + meta + footer + aria are dynamic
  for (const hook of ["document.title = t('pageTitle')", "md.setAttribute('content', t('metaDesc'))",
    'data-i18n="footerText"','data-i18n="footerPi"','data-i18n-aria="mainNavAria"','data-i18n-aria="sheetAria"',
    'data-i18n-aria="searchAria"','data-i18n-aria="storesMapAria"','data-i18n-aria="dirRatingAria"',
    'data-i18n-aria="addPhotosAria"','data-i18n-aria="mineFavsAria"','data-i18n-aria="verifiedUnverifiedAria"'])
    assert.ok(html.includes(hook), 'dynamic title/footer/aria hook: '+hook);
  assert.ok(I18N.fr.pageTitle.includes('marché de confiance') && I18N.en.pageTitle.includes('trust market'), 'translated document title');
  // sections seen in video / previously hard-coded static sections
  for (const hook of ['data-i18n="postTitle"','data-i18n="listingTitle"','data-i18n="publishListing"',
    'data-i18n="storesTitle"','data-i18n="storesIntro"','data-i18n="mapOfPiBtn"','data-i18n="storesMapWarn"',
    'data-i18n="verifiedTab"','data-i18n="unverifiedTab"','data-i18n="storesWarnBanner"','data-i18n="dirRatingTitle"',
    'data-i18n="suggestStore"','data-i18n="acceptsPiConfirm"','data-i18n="sendReview"','data-i18n="svcElectricity"'])
    assert.ok(html.includes(hook), 'translated static section: '+hook);
  // dynamic strings routed through t()
  for (const hook of ["t('verifiedAcceptsPi')","t('openStore')","t('pinetStoreNote')","t('copyStoreName')",
    "t('unverifiedStopped')","t('dirRealRatings')","t('storeErrName')","t('mapLoadFail')","t('favAria')",
    "t('callSeller')","t('reportListing')","t('safetyTips')","t('postErrTitle')","t('waListingMsg')","t('waWantedMsg')"])
    assert.ok(html.includes(hook), 'dynamic i18n hook: '+hook);
  assert.ok(!/(toast|fail)\("[^"]*[\u0600-\u06FF]/.test(html), 'no hard-coded Arabic toast/error');
  assert.ok(!/problems\.push\("[^"]*[\u0600-\u06FF]/.test(html), 'no hard-coded Arabic validation');
  assert.ok(!/textContent\s*=\s*"[^"]*[\u0600-\u06FF]/.test(html), 'no hard-coded Arabic textContent');
  assert.ok(!/aria-label="[^"]*[\u0600-\u06FF][^"]*"(?![^>]*data-i18n-aria)/.test(
    html.split('<script>')[0].replace(/<[^>]*data-i18n-aria[^>]*>/g,'')), 'static Arabic aria only as i18n default');
  // store directory content translated for every known seed store (41), warnings for unverified
  const storeI18nSrc = html.slice(html.indexOf('var STORE_I18N = '), html.indexOf('var STORE_CAT_KEYS'));
  const STORE_I18N = eval('(' + storeI18nSrc.replace(/^var STORE_I18N = /, '').replace(/;\s*$/, '') + ')');
  const seedSrc = html.slice(html.indexOf('var SEED_STORES=['), html.indexOf('var stores=SEED_STORES'));
  const seedNames = [...seedSrc.matchAll(/\{name:"([^"]+)"/g)].map(m=>m[1]);
  assert.strictEqual(seedNames.length, 41, '41 seed stores');
  for (const n of seedNames) {
    assert.ok(STORE_I18N[n] && STORE_I18N[n].desc.fr && STORE_I18N[n].desc.en, 'store desc FR/EN: '+n);
    assert.ok(!/[\u0600-\u06FF]/.test(STORE_I18N[n].desc.fr + STORE_I18N[n].desc.en), 'store desc no Arabic FR/EN: '+n);
  }
  const unverifiedNames = [...seedSrc.matchAll(/\{name:"([^"]+)"[^\n]*verified:false/g)].map(m=>m[1]);
  assert.strictEqual(unverifiedNames.length, 24, '24 unverified seed stores');
  for (const n of unverifiedNames)
    assert.ok(STORE_I18N[n].warning && STORE_I18N[n].warning.fr && STORE_I18N[n].warning.en, 'store warning FR/EN: '+n);
  for (const hook of ['storeName(x)','storeDesc(x)','storeWarning(x)','storeCatName(x.category)','storeCountryName(x)','geoLevelName(x.geoLevel)','buildStoreCountries();'])
    assert.ok(html.includes(hook), 'store i18n render hook: '+hook);
  // canonical Arabic store-category values preserved for API/filtering, labels translated
  assert.ok(html.includes('<option value="خدمات" data-i18n="storeCatServices">'), 'store category canonical value + translated label');
  assert.ok(html.includes('id="store-cat"') && html.includes('id="s-cat"'), 'store category selects present');
  // trust page: about/rules/reports in 3 languages, reachable, honest not-yet-active claims
  for (const hook of ['id="view-trust"','data-open-trust','data-open-trust-back','"trust"',
    'data-i18n="trustTitle"','data-i18n="trustAboutTitle"','data-i18n="trustRulesTitle"','data-i18n="trustReportsTitle"',
    'data-i18n="trustRule1"','data-i18n="trustRule6"','data-i18n="trustReport1"','data-i18n="trustReport4"','data-i18n="trustUpdated"'])
    assert.ok(html.includes(hook), 'trust page hook: '+hook);
  for (const L of ['ar','fr','en']) {
    assert.ok(I18N[L].trustAbout2.length > 80 && I18N[L].trustReport4.length > 80, L+' trust honest text present');
  }
  assert.ok(I18N.ar.trustAbout2.includes('ليست مفعّلة اليوم'), 'trust AR: Pi features not active today');
  assert.ok(I18N.fr.trustAbout2.includes('pas actifs aujourd'), 'trust FR: Pi features not active today');
  assert.ok(I18N.en.trustAbout2.includes('not active today'), 'trust EN: Pi features not active today');
  assert.ok(I18N.ar.trustReport4.includes('لا نزاع ولا استرداد'), 'trust AR: no dispute/refund today');
  assert.ok(I18N.en.trustReport4.includes('no dispute or refund'), 'trust EN: no dispute/refund today');
  console.log('REMAINING I18N + TRUST PAGE TESTS PASS');
})();

// --- China car shipping section: 5 warning/unverified, no payment links, checklist + rules ---
(() => {
  const i18nSrc = 'var I18N = {' + html.slice(html.indexOf('ar:{'), html.indexOf('var lang =')).replace(/}\s*;\s*$/, '')
    + "fr:" + html.slice(html.indexOf("SoukDZI18n('fr',") + 16, html.indexOf(");", html.indexOf("SoukDZI18n('fr',"))) + ","
    + "en:" + html.slice(html.indexOf("SoukDZI18n('en',") + 16, html.indexOf(");", html.indexOf("SoukDZI18n('en',"))) + "};";
  const I18N = eval('(' + i18nSrc.replace(/^var I18N = /, '').replace(/;\s*$/, '') + ')');
  assert.deepStrictEqual(Object.keys(I18N.fr).sort(), Object.keys(I18N.ar).sort(), 'FR/AR parity after china section');
  assert.deepStrictEqual(Object.keys(I18N.en).sort(), Object.keys(I18N.ar).sort(), 'EN/AR parity after china section');
  const chinaKeys = Object.keys(I18N.ar).filter(k => k.startsWith('china'));
  assert.strictEqual(chinaKeys.length, 28, '28 china i18n keys');
  for (const L of ['ar','fr','en']) for (const k of chinaKeys)
    assert.ok(I18N[L][k] && I18N[L][k].length > 10, L+' china text present: '+k);
  for (const L of ['fr','en']) for (const k of chinaKeys)
    assert.ok(!/[\u0600-\u06FF]/.test(I18N[L][k]), L+' china value no Arabic: '+k);
  // section + 5 companies, all warning/unverified badges
  for (const hook of ['id="china-shipping"','china-box','china-grid','china-card','china-badge','china-warn-banner',
    'data-i18n="chinaShipTitle"','data-i18n="chinaShipSub"','data-i18n="chinaShipBanner"','data-i18n="chinaShipNote"',
    'data-i18n="chinaCheckTitle"','data-i18n="chinaRulesTitle"'])
    assert.ok(html.includes(hook), 'china section hook: '+hook);
  const chinaHtml = html.slice(html.indexOf('id="china-shipping"'), html.indexOf('class="coupons-box"'));
  for (const name of ['SINO Automobile','QANSUN','Cargration','Palmier Auto','SeawayX Logistics'])
    assert.ok(chinaHtml.includes(name), 'china company card: '+name);
  assert.strictEqual((chinaHtml.match(/china-card/g)||[]).length, 5, 'exactly 5 china company cards');
  assert.strictEqual((chinaHtml.match(/chinaShipWarnBadge/g)||[]).length, 4, '4 warning badges');
  assert.strictEqual((chinaHtml.match(/chinaShipUnverifiedBadge/g)||[]).length, 1, '1 unverified badge (QANSUN)');
  for (const hook of ['chinaSinoReason','chinaQansunReason','chinaCargrationReason','chinaPalmierReason','chinaSeawayReason'])
    assert.ok(chinaHtml.includes('data-i18n="'+hook+'"'), 'china reason hook: '+hook);
  // no direct/payment links to the companies anywhere in the page
  assert.ok(!/<a[^>]+href="[^"]*(sinoautohub|qcautoev|cargration|seawayx|palmier)/i.test(html), 'no direct links to china shipping companies');
  assert.ok(!chinaHtml.includes('<a '), 'china section has no links at all');
  assert.ok(!/sinoautohub\.com|qcautoev\.com|cargration\.com|seawayxlogistic\.com/.test(html), 'company domains not embedded');
  // research reasons carried honestly (dates/claims), unverified != scam, no archive proof
  assert.ok(I18N.ar.chinaSinoReason.includes('2026-10-15') && I18N.ar.chinaSinoReason.includes('USCC'), 'SINO reason: domain date + no USCC');
  assert.ok(I18N.ar.chinaQansunReason.includes('2026-08-29') && I18N.ar.chinaQansunReason.includes('FOB'), 'QANSUN reason: domain date + FOB only');
  assert.ok(I18N.ar.chinaCargrationReason.includes('2025-05-21') && I18N.ar.chinaCargrationReason.includes('30%'), 'Cargration reason: entity date + 30/70');
  assert.ok(I18N.ar.chinaPalmierReason.includes('RC') && I18N.ar.chinaPalmierReason.includes('لم نجد شكوى احتيال موثقة'), 'Palmier reason: no RC/NIF, no documented fraud');
  assert.ok(I18N.ar.chinaSeawayReason.includes('2026-11-16'), 'SeawayX reason: domain date');
  assert.ok(I18N.ar.chinaShipBanner.includes('لا تعني نصابة') && I18N.ar.chinaShipBanner.includes('أرشيف شحنات'), 'banner: unverified is not scam, no shipment archive');
  assert.ok(I18N.en.chinaShipBanner.includes('does not mean scammer'), 'banner EN: unverified is not scammer');
  assert.ok(I18N.ar.chinaShipSub.includes('بلا روابط دفع'), 'sub: no payment links');
  // checklist 8 + rules 6 hooks and key content
  for (let i=1;i<=8;i++) assert.ok(chinaHtml.includes('data-i18n="chinaCheck'+i+'"'), 'checklist item '+i);
  for (let i=1;i<=6;i++) assert.ok(chinaHtml.includes('data-i18n="chinaRule'+i+'"'), 'rules item '+i);
  assert.ok(I18N.ar.chinaCheck4.includes('تحويل بنكي') && I18N.ar.chinaCheck4.includes('لا بعملة رقمية'), 'checklist: bank transfer only, no crypto');
  assert.ok(I18N.ar.chinaCheck6.includes('B/L'), 'checklist: bill of lading before final payment');
  assert.ok(I18N.ar.chinaRule1.includes('أقل من 3 سنوات') && I18N.ar.chinaRule1.includes('لا ديزل'), 'rules: under 3 years, no diesel');
  assert.ok(I18N.ar.chinaRule3.includes('36 شهرًا') && I18N.ar.chinaRule3.includes('66%'), 'rules: 36-month resale repayment');
  assert.ok(I18N.ar.chinaRule4.includes('80%') && I18N.ar.chinaRule4.includes('50%'), 'rules: tax reductions');
  assert.ok(I18N.ar.chinaRule6.includes('ليس استشارة قانونية'), 'rules: not legal advice');
  assert.ok(I18N.ar.chinaShipNote.includes('2027-01-01'), 'note: checked date');
  // per-company ask: export licence, contract, CIF Oran, insurance, compare — on all 5 cards
  assert.strictEqual((chinaHtml.match(/data-i18n="chinaAskEach"/g)||[]).length, 5, 'ask block on each of 5 company cards');
  for (const term of ['رخصة التصدير','عقدًا مكتوبًا','CIF','وهران','التأمين البحري','قارن'])
    assert.ok(I18N.ar.chinaAskEach.includes(term), 'ask AR: '+term);
  for (const term of ['licence','contrat','cif','oran','assurance','comparez'])
    assert.ok(I18N.fr.chinaAskEach.toLowerCase().includes(term), 'ask FR: '+term);
  for (const term of ['export licence','contract','cif','oran','insurance','compare'])
    assert.ok(I18N.en.chinaAskEach.toLowerCase().includes(term), 'ask EN: '+term);
  console.log('CHINA CAR SHIPPING TESTS PASS');
})();

// --- Daily missions: local points only, once/day, no Pi/money value ---
(() => {
  const i18nSrc = 'var I18N = {' + html.slice(html.indexOf('ar:{'), html.indexOf('var lang =')).replace(/}\s*;\s*$/, '')
    + "fr:" + html.slice(html.indexOf("SoukDZI18n('fr',") + 16, html.indexOf(");", html.indexOf("SoukDZI18n('fr',"))) + ","
    + "en:" + html.slice(html.indexOf("SoukDZI18n('en',") + 16, html.indexOf(");", html.indexOf("SoukDZI18n('en',"))) + "};";
  const I18N = eval('(' + i18nSrc.replace(/^var I18N = /, '').replace(/;\s*$/, '') + ')');
  assert.deepStrictEqual(Object.keys(I18N.fr).sort(), Object.keys(I18N.ar).sort(), 'FR/AR parity after missions');
  assert.deepStrictEqual(Object.keys(I18N.en).sort(), Object.keys(I18N.ar).sort(), 'EN/AR parity after missions');
  const keys = ['missionsTitle','missionsSub','missionBrowse','missionSearch','missionFavorite','missionWanted','missionSuggest','missionDone','missionTodo','missionsProgress','toastMissionDone'];
  for (const L of ['ar','fr','en']) for (const k of keys)
    assert.ok(I18N[L][k] && I18N[L][k].length > 3, L+' mission text present: '+k);
  for (const L of ['fr','en']) for (const k of keys)
    assert.ok(!/[\u0600-\u06FF]/.test(I18N[L][k]), L+' mission value no Arabic: '+k);
  // explicit no-value wording in all languages
  assert.ok(I18N.ar.missionsSub.includes('بلا قيمة مالية') && I18N.ar.missionsSub.includes('لا تُستبدل بـ Pi') && I18N.ar.missionsSub.includes('محلية'), 'missions AR: local, no value, not Pi');
  assert.ok(I18N.fr.missionsSub.includes('sans valeur monétaire') && I18N.fr.missionsSub.includes('non échangeables contre Pi'), 'missions FR: no value, not Pi');
  assert.ok(I18N.en.missionsSub.includes('no monetary value') && I18N.en.missionsSub.includes('not exchangeable for Pi'), 'missions EN: no value, not Pi');
  // UI hooks inside account points box
  for (const hook of ['id="daily-missions"','id="missions-list"','id="missions-progress"','data-i18n="missionsTitle"','data-i18n="missionsSub"','missions-list','mission-state'])
    assert.ok(html.includes(hook), 'missions hook: '+hook);
  // exactly the 5 missions with points, rendered dynamically
  for (const id of ['browse','search','favorite','wanted','suggest'])
    assert.ok(html.includes("id:'"+id+"'"), 'mission defined: '+id);
  assert.strictEqual((html.match(/\{ id:'(browse|search|favorite|wanted|suggest)', icon:/g)||[]).length, 5, 'exactly 5 daily missions');
  assert.ok(html.includes('function renderMissions()') && html.includes('function completeMission(id)'), 'mission render/complete functions');
  assert.ok(html.includes("count + '/' + DAILY_MISSIONS.length"), 'missions progress x/5');
  // once per day, no farming: dated done-map, early return, reset on new day
  assert.ok(html.includes('p.missions.date === S.todayKey()'), 'missions reset on a new day');
  assert.ok(html.includes('if (p.missions.done[id]) return;'), 'mission awarded once per day only');
  assert.ok(html.includes('p.total += m.points') && html.includes("localStorage.setItem('soukdz_points'"), 'mission points added to local total only');
  // triggers wired to real actions
  assert.ok(html.includes('if (name === "stores"){ openStores(); completeMission(\'browse\'); }'), 'browse directory trigger');
  assert.strictEqual((html.match(/completeMission\('search'\)/g)||[]).length, 2, 'search trigger (submit + typing)');
  assert.ok(html.includes("if (adding) completeMission('favorite')"), 'favorite trigger only when adding');
  assert.strictEqual((html.match(/completeMission\('wanted'\)/g)||[]).length, 2, 'wanted trigger (API + local success)');
  assert.strictEqual((html.match(/completeMission\('suggest'\)/g)||[]).length, 1, 'suggest trigger on server success only');
  assert.ok(html.includes("S.toast(S.t('toastStoreSuggested')); S.completeMission('suggest')"), 'suggest points only after server success toast');
  // no purchase/payment tied to missions
  const missionsCode = html.slice(html.indexOf('var DAILY_MISSIONS'), html.indexOf('var DAILY_MISSIONS') + 3500);
  assert.ok(!/api\(|fetch\(|Pi\.|payment/i.test(missionsCode), 'missions make no API/payment/Pi call');
  console.log('DAILY MISSIONS TESTS PASS');
})();

// --- App-test fixes 2027-01-01 ---
(() => {
  assert.ok(html.includes('.load-more[hidden]{display:none!important}'), 'show-more truly hidden');
  assert.ok(html.includes('$("load-more").hidden = !(listingsHasMore && items.length)'), 'show-more hidden at 0 listings');
  assert.ok(html.includes('<span dir="ltr">-\' + S.esc(c.discount) + \'%</span>'), 'coupon % isolated LTR in RTL');
  for (const id of ['conv-rate','conv-pi','conv-dzd'])
    assert.ok(new RegExp('id="'+id+'" type="text" inputmode="decimal" dir="ltr"').test(html), 'converter text/decimal input '+id);
  assert.ok(html.includes('function parseDecimal(v)') && html.includes('.replace(",",".")'), 'converter accepts comma decimal');
  assert.ok(html.includes('parseDecimal($("conv-pi").value)') && html.includes('parseDecimal(this.value)'), 'converter uses parseDecimal');
  assert.ok(html.includes('class="store-name" dir="auto"') && html.includes('.store-name{unicode-bidi:isolate'), 'store name label isolated (Zynmart)');
  assert.ok(html.includes('dirRatingUses<2') && html.includes('},1200);'), 'rating delayed until meaningful use');
  assert.ok(!html.includes('th2.hidden=false;maybeShowDirRating()'), 'rating not shown on load');
  assert.ok(html.includes('@media(max-width:640px){.cart-fab{'), 'cart compact on mobile');
  assert.ok(html.includes('body[data-view="cart"] .cart-fab,body.sheet-open .cart-fab,body.typing .cart-fab{display:none}'), 'cart hidden when overlapping');
  assert.ok(html.includes('function fmtVerifiedDate(v)') && html.includes("year:'numeric'"), 'verified date localized with year');
  assert.ok(storesApi.includes('toISOString().slice(0,10)'), 'api verified date ISO, not Fri Jan 01');
  console.log('APP TEST FIXES PASS');
})();


// --- Security bundle 2027-01-02: XSS photos, validation, rate limits, CSP ---
(async () => {
  const lib = require('../api/_lib');
  const base = {title:'هاتف تجريبي',category:'phones',wilaya:'وهران',phone:'0550000000',price:1000,photos:[],sellerPledge:true};
  // Stored-XSS photo payloads rejected server-side; real raster accepted.
  const xss = 'data:image/jpeg;base64,x" onerror="alert(1)';
  assert.strictEqual(lib.isValidPhoto(xss), false, 'XSS photo rejected');
  assert.strictEqual(lib.isValidPhoto('data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='), false, 'SVG rejected');
  assert.strictEqual(lib.isValidPhoto('data:image/jpeg;base64,/9j/'), true, 'jpeg magic accepted');
  assert.strictEqual(lib.isValidPhoto('data:image/png;base64,iVBORw0KGgo='), true, 'png magic accepted');
  assert.strictEqual(lib.isValidPhoto('data:image/jpeg;base64,iVBORw0KGgo='), false, 'type/magic mismatch rejected');
  assert.ok(lib.validateListing({...base, photos:[xss]}).errs.includes('photo_too_large'), 'listing XSS photo invalid');
  assert.ok(lib.validateListing({...base, photos:Array(6).fill('data:image/jpeg;base64,/9j/')}).errs.includes('photo_too_large'), '>5 photos rejected');
  // Finite numbers + whitelists + length caps.
  for (const [patch, field] of [
    [{price:'1e999'},'price'], [{pricePi:Infinity},'pricePi'], [{oldPrice:Infinity},'oldPrice'],
    [{deliveryFee:NaN},'deliveryFee'], [{category:'games'},'category'], [{category:'x'.repeat(100000)},'category'],
    [{wilaya:'Nowhere'},'wilaya'], [{wilaya:'و'.repeat(100000)},'wilaya'],
    [{phone:'0'.repeat(100000)},'phone'], [{condition:'broken'},'condition'],
    [{country:'DZA'},'country'], [{desc:'x'.repeat(2001)},'desc'], [{city:'x'.repeat(61)},'city'],
    [{stock:1.5},'stock'],
  ]) assert.ok(lib.validateListing({...base, ...patch}).errs.includes(field), 'invalid '+field);
  assert.deepStrictEqual(lib.validateListing(base).errs, [], 'valid listing still passes');
  assert.ok(lib.validateWanted({title:'أبحث عن هاتف',category:'phones',wilaya:'وهران',phone:'0550000000',budgetDzd:'1e999'}).errs.includes('budgetDzd'), 'wanted Infinity budget rejected');
  assert.ok(lib.validateWanted({title:'أبحث عن هاتف',category:'phones',wilaya:'Nowhere',phone:'0550000000'}).errs.includes('wilaya'), 'wanted wilaya whitelist');
  // UUID + device token validation.
  assert.strictEqual(lib.isUuid('123e4567-e89b-12d3-a456-426614174000'), true);
  assert.strictEqual(lib.isUuid('not-a-uuid'), false);
  assert.strictEqual(lib.isUuid('123e4567-e89b-12d3-a456-42661417400'), false);
  assert.strictEqual(lib.isValidDeviceToken('dev2-' + 'a'.repeat(64)), true);
  assert.strictEqual(lib.isValidDeviceToken('x'.repeat(500)), false);
  // List payload: thumbnail only + count; detail: all photos; unsafe filtered.
  const jpg = 'data:image/jpeg;base64,/9j/';
  const row = {phone:'0550000000', price_dzd:100, photos:[jpg, jpg, jpg], photo_count:3};
  const listPub = lib.publicListing(row);
  assert.strictEqual(listPub.photos.length, 1, 'list thumbnail only');
  assert.strictEqual(listPub.photoCount, 3, 'list photoCount preserved');
  assert.strictEqual(lib.publicListing(row, {detail:true}).photos.length, 3, 'detail all photos');
  assert.strictEqual(lib.publicListing({phone:'0550000000', photos:[xss]}).photos.length, 0, 'unsafe stored photo filtered');
  // Pagination offset capped; LIKE wildcards escaped.
  assert.strictEqual(lib.clampPagination({limit:24, offset:999999}).offset, 10000, 'offset capped');
  assert.strictEqual(lib.escapeLike('100%_\\'), '100\\%\\_\\\\', 'LIKE escaped');
  // Frontend: crypto token, rotation, safePhoto + esc on every img src.
  assert.ok(html.includes('crypto.getRandomValues') && !html.includes('Math.random()'), 'crypto device token, no Math.random');
  assert.ok(html.includes('/api/device-token') && html.includes('legacyDeviceToken'), 'legacy token rotation');
  assert.ok(html.includes('function safePhoto(p)') && html.includes('esc(cardPhotos[0])') && html.includes('esc(photos[0])'), 'safePhoto + esc img src');
  assert.ok(!html.includes("'<img src=\"'+l.photos[0]"), 'no raw photo src');
  assert.ok(html.includes('found.photoCount') && html.includes('Object.assign(found, d.listing)'), 'detail merges full photos');
  // CSP + security headers.
  const vercel = JSON.parse(fs.readFileSync(path.join(__dirname,'..','vercel.json'),'utf8'));
  const headers = Object.fromEntries(vercel.headers[0].headers.map(h => [h.key, h.value]));
  for (const k of ['Content-Security-Policy','X-Content-Type-Options','Referrer-Policy','Permissions-Policy'])
    assert.ok(headers[k], 'header '+k);
  assert.ok(headers['Content-Security-Policy'].includes("object-src 'none'"), 'CSP object-src none');
  assert.ok(headers['Content-Security-Policy'].includes('img-src') && headers['Content-Security-Policy'].includes('data:'), 'CSP allows data photos');
  assert.ok(headers['Content-Security-Policy'].includes('tile.openstreetmap.org'), 'CSP allows map tiles');
  // Rate limits wired into handlers + schema table.
  const read = f => fs.readFileSync(path.join(__dirname,'..',f),'utf8');
  assert.ok(read('api/listings.js').includes("checkRateLimit(sql, req, user, 'listing_create', 5, 3600)"), 'listing rate limit');
  assert.ok(read('api/listings.js').includes("l.photos[1:1]") && read('api/listings.js').includes('photo_count'), 'list SQL thumbnail only');
  assert.ok(read('api/listings/[id].js').includes("'phone_reveal', 20, 3600"), 'listing phone reveal limit');
  assert.ok(read('api/wanted.js').includes("'phone_reveal', 20, 3600"), 'wanted phone reveal limit');
  assert.ok(read('api/stores.js').includes("'store_suggest',3,86400"), 'store suggest limit');
  assert.ok(read('api/reports.js').includes("'listing_report',10,3600"), 'listing report limit');
  assert.ok(read('api/store-reports.js').includes("'store_report', 10, 3600"), 'store report limit');
  for (const f of ['api/listings/[id].js','api/wanted.js','api/reports.js','api/favorites.js'])
    assert.ok(read(f).includes('isUuid'), 'UUID check '+f);
  assert.ok(schema.includes('create table if not exists rate_limit_events'), 'schema rate_limit_events');
  // Rate limiter logic against a mock Neon tagged-template sql.
  const eventsByBucket = {};
  const mockSql = async (strings, ...vals) => {
    const q = strings.join('?');
    if (q.includes('create table') || q.includes('create index')) return [];
    const bucket = vals[0];
    const n = eventsByBucket[bucket] || 0;
    const allowed = n < 2;
    if (allowed) eventsByBucket[bucket] = n + 1;
    return [{n, allowed}];
  };
  const req = {headers:{'x-forwarded-for':'1.2.3.4'}};
  assert.strictEqual((await lib.checkRateLimit(mockSql, req, {id:'u1'}, 'test_action', 2, 3600)).allowed, true);
  assert.strictEqual((await lib.checkRateLimit(mockSql, req, {id:'u1'}, 'test_action', 2, 3600)).allowed, true);
  const blocked = await lib.checkRateLimit(mockSql, req, {id:'u1'}, 'test_action', 2, 3600);
  assert.strictEqual(blocked.allowed, false, 'third attempt blocked');
  assert.strictEqual(blocked.retryAfterSeconds, 3600);
  const minted = await lib.checkRateLimit(mockSql, req, {id:'brand-new-user'}, 'test_action', 2, 3600);
  assert.strictEqual(minted.allowed, false, 'minting a new device token does not reset IP budget');
  console.log('SECURITY BUNDLE TESTS PASS');
})().catch(e => { console.error(e); process.exit(1); });
// RETEST FIXES
(() => {
  const fs2=require('fs'), path2=require('path');
  const html2=['index.html','app.js','i18n-fr.js','i18n-en.js','stores.js','extras.js','app.css','theme-init.js'].map(f=>fs2.readFileSync(path2.join(__dirname,'..',f),'utf8')).join('\n');
  for (const k of ['priceRangeInvalid','installUnavailable','installDismissed','installAccepted','sellCheckFields'])
    assert.strictEqual((html2.match(new RegExp(k+':','g'))||[]).length,3,'i18n x3 '+k);
  assert.ok(html2.includes('.toast{top:auto;bottom:') && html2.includes('z-index:200'),'toast above nav/sheet');
  assert.ok(html2.includes('.suggest{z-index:70;max-height:'),'suggestions scroll/no overlap');
  assert.ok(html2.includes('id="price-filter-error"') && html2.includes('minV>maxV'),'price filter validation');
  assert.ok(html2.includes("toast(t('sellCheckFields'))") && html2.includes('field-invalid'),'sell validation highlight+toast');
  assert.ok(html2.includes("choice.outcome===\"accepted\"") && html2.includes("toast(t('installUnavailable'))"),'PWA feedback');
  assert.ok(html2.includes('.pi-chip{display:inline-flex') && html2.includes('.soon{margin-inline-start:8px'),'Pi Soon spacing');
  assert.ok(html2.includes('.store-name{direction:ltr'),'Zynmart/store name LTR isolate');
  assert.ok(html2.includes('placeholder="+213 550 00 00 00"'),'phone placeholder');
  assert.ok(html2.includes('id="s-url" type="url"'),'URL input dir/type');
  assert.ok(html2.includes('leaflet-popup-content') && html2.includes('<span dir="auto"><b class="store-name">'),'map popup dir');
  const nf=fs2.readFileSync(path2.join(__dirname,'..','404.html'),'utf8');
  assert.ok(nf.includes('404') && nf.includes('Page not found'),'custom 404');
  const man=JSON.parse(fs2.readFileSync(path2.join(__dirname,'..','manifest.webmanifest'),'utf8'));
  assert.ok(man.icons.some(i=>i.purpose==='maskable'&&i.src==='/icon-maskable-512.png'),'maskable icon');
  assert.ok(fs2.existsSync(path2.join(__dirname,'..','icon-maskable-512.png')),'maskable file');
  assert.ok(html2.includes('id="i-user"') && html2.includes('data-nav="mine"><svg><use href="#i-user"'),'account user icon');
  assert.ok(html2.includes('id="i-store"') && html2.includes('data-nav="stores"><svg><use href="#i-store"'),'stores shop icon');
  assert.strictEqual((html2.match(/postErrOptionalNumbers:/g)||[]).length,3,'optional numbers i18n x3');
  assert.ok(html2.includes('zonesCount>10') && html2.includes('optNumsBad'),'sell optional validation');
  assert.ok(html2.includes('zoomControl:false') && html2.includes('position:"bottomright"') && html2.includes('autoPanPadding'),'map popup/zoom');
  assert.ok(html2.includes('querySelectorAll(".form-error.on")'),'stale errors cleared on lang switch');
  console.log('RETEST FIXES TESTS PASS');
})();

// --- Pi login Testnet only: username scope, server verification, user link ---
(async () => {
  const lib2 = require('../api/_lib');
  const fs3 = require('fs'), path3 = require('path');
  const html3 = ['index.html','app.js','i18n-fr.js','i18n-en.js','stores.js','extras.js','app.css','theme-init.js'].map(f=>fs3.readFileSync(path3.join(__dirname,'..',f),'utf8')).join('\n');
  const schema3 = fs3.readFileSync(path3.join(__dirname,'..','db','schema.sql'),'utf8');
  const vercel3 = JSON.parse(fs3.readFileSync(path3.join(__dirname,'..','vercel.json'),'utf8'));
  const csp3 = vercel3.headers[0].headers.find(h => h.key === 'Content-Security-Policy').value;

  assert.strictEqual(lib2.piAuthConfigured({VERCEL_ENV:'preview', PI_API_KEY:'x'.repeat(32)}), true, 'Preview + key enables Pi login');
  assert.strictEqual(lib2.piAuthConfigured({VERCEL_ENV:'production', PI_API_KEY:'x'.repeat(32)}), false, 'Production never enables Testnet login');
  assert.strictEqual(lib2.piAuthConfigured({VERCEL_ENV:'preview'}), false, 'missing Preview key disables Pi login');
  assert.strictEqual(lib2.parseBearerToken({headers:{authorization:'Bearer ' + 'a'.repeat(32)}}), 'a'.repeat(32));
  assert.strictEqual(lib2.parseBearerToken({headers:{authorization:'Key ' + 'a'.repeat(32)}}), null, 'server key is not a user token');
  assert.deepStrictEqual(lib2.validPiIdentity({uid:'u-1', username:'riadcrypto31'}), {uid:'u-1', username:'riadcrypto31'});
  assert.strictEqual(lib2.validPiIdentity({uid:'u 1', username:'bad name'}), null);

  let seenUrl = '', seenAuth = '';
  const okFetch = async (url, opts) => { seenUrl = url; seenAuth = opts.headers.Authorization;
    return {ok:true, status:200, json:async () => ({uid:'pi-uid-1', username:'riadcrypto31'})}; };
  assert.deepStrictEqual(await lib2.verifyPiAccessToken('t'.repeat(32), okFetch), {uid:'pi-uid-1', username:'riadcrypto31'});
  assert.strictEqual(seenUrl, 'https://api.minepi.com/v2/me');
  assert.strictEqual(seenAuth, 'Bearer ' + 't'.repeat(32));
  await assert.rejects(() => lib2.verifyPiAccessToken('t'.repeat(32), async () => ({ok:false,status:401,json:async()=>({})})),
    e => e.code === 'pi_auth_invalid');
  await assert.rejects(() => lib2.verifyPiAccessToken('t'.repeat(32), async () => { throw new Error('down'); }),
    e => e.code === 'pi_auth_unavailable');

  function mockLinkSql(current, existing, queries) {
    return async (strings, ...vals) => {
      const q = strings.join('?'); queries.push(q);
      if (q.includes('alter table users') || q.includes('create unique index')) return [];
      if (q.includes('device_token_hash from users where id')) return [current];
      if (q.includes('where pi_uid=')) return existing ? [existing] : [];
      if (q.includes('update users set pi_uid=') || q.includes('update users set device_token_hash=')) {
        return [{id: existing && existing.id !== current.id ? existing.id : current.id, pi_username:'riadcrypto31'}];
      }
      return [];
    };
  }
  let queries = [];
  let linked = await lib2.linkPiUser(
    mockLinkSql({id:'dev1', pi_uid:null, pi_username:null, device_token_hash:'hash1'}, null, queries),
    {id:'dev1'}, {uid:'pi-uid-1', username:'riadcrypto31'});
  assert.deepStrictEqual(linked, {id:'dev1', username:'riadcrypto31', merged:false}, 'fresh device row links in place');

  queries = [];
  linked = await lib2.linkPiUser(
    mockLinkSql({id:'dev2', pi_uid:null, pi_username:null, device_token_hash:'hash2'},
      {id:'pirow', pi_uid:'pi-uid-1', pi_username:'riadcrypto31'}, queries),
    {id:'dev2'}, {uid:'pi-uid-1', username:'riadcrypto31'});
  assert.strictEqual(linked.merged, true, 'existing Pi row merges anonymous device row');
  assert.ok(queries.some(q => q.includes('update listings set seller_id=')), 'merge moves listings');
  assert.ok(queries.some(q => q.includes('insert into favorites')), 'merge moves favorites');
  assert.ok(queries.some(q => q.includes('delete from users where id=')), 'merge removes anonymous row');
  assert.ok(queries.some(q => q.includes('update users set device_token_hash=')), 'merge moves device token last');

  await assert.rejects(() => lib2.linkPiUser(
    mockLinkSql({id:'dev3', pi_uid:'other-uid', pi_username:'someoneelse', device_token_hash:'hash3'}, null, []),
    {id:'dev3'}, {uid:'pi-uid-1', username:'riadcrypto31'}),
    e => e.code === 'pi_account_conflict', 'device linked to another Pi account conflicts safely');

  const piAuth = require('../api/pi-auth');
  async function callPiAuth(req) {
    let status = 0, body = null;
    await piAuth(req, {status(c){status=c;return this;}, json(b){body=b;}, setHeader(){}});
    return {status, body};
  }
  const savedEnv = {...process.env};
  try {
    process.env.VERCEL_ENV = 'production'; process.env.PI_API_KEY = 'x'.repeat(32); delete process.env.DATABASE_URL;
    assert.deepStrictEqual(await callPiAuth({method:'GET', headers:{}}),
      {status:200, body:{configured:false, linked:false, username:null, network:'testnet'}});
    assert.strictEqual((await callPiAuth({method:'POST', headers:{}, body:{}})).status, 503, 'Production POST disabled');
    process.env.VERCEL_ENV = 'preview';
    assert.strictEqual((await callPiAuth({method:'POST', headers:{origin:'https://evil.example', host:'soukdz-testnet-khadamati2.vercel.app'}, body:{}})).status, 403, 'cross-origin POST rejected');
    assert.strictEqual((await callPiAuth({method:'POST', headers:{}, body:{}})).body.error, 'database_not_configured');
  } finally {
    for (const k of ['VERCEL_ENV','PI_API_KEY','DATABASE_URL']) {
      if (savedEnv[k] === undefined) delete process.env[k]; else process.env[k] = savedEnv[k];
    }
  }

  assert.ok(html3.includes('<script src="https://sdk.minepi.com/pi-sdk.js"></script>'), 'Pi SDK script loaded');
  assert.ok(html3.includes('window.Pi.init({ version:"2.0", sandbox:false })'), 'awaited Pi.init for deployed Pi Browser app');
  assert.ok(html3.includes('window.Pi.authenticate(["username"], onIncompletePiPayment)'), 'username scope only');
  assert.ok(!html3.includes('createPayment') && !html3.includes('"payments"') && !html3.includes("'payments'"), 'no payment flow/scope');
  assert.ok(html3.includes("fetch('/api/pi-auth'") && html3.includes("'Authorization':'Bearer ' + auth.accessToken"), 'access token sent to server');
  assert.ok(!/localStorage\.setItem\([^)]*accessToken/.test(html3), 'access token never stored');
  assert.ok(html3.includes('id="pi-login-btn"') && html3.includes('id="pi-login-status"'), 'account Pi login UI');
  assert.ok(html3.includes('id="top-pi-login-btn"') && html3.includes('id="top-pi-login-label"'), 'top Pi login button');
  assert.ok(html3.includes('$("top-pi-login-btn").addEventListener("click"'), 'top Pi login wired');
  assert.ok(html3.includes('class="news-ticker"') && html3.includes('newsTicker1'), 'news ticker');
  assert.ok(html3.includes('loadEconomicNews') && html3.includes("/api/news"), 'economic news ticker wired');
  const newsApi = require('../api/news.js');
  const parsedNews = newsApi._test.parseFeed('<rss><channel><item><title><![CDATA[Markets &amp; Pi]]></title><link>https://www.coindesk.com/a</link><pubDate>Sat, 02 Jan 2027 10:00:00 GMT</pubDate></item><item><title>Bad</title><link>https://evil.example/a</link></item></channel></rss>', newsApi._test.SOURCES.find(x=>x.name==="CoinDesk"), 4);
  assert.strictEqual(parsedNews.length, 1, 'news host allowlist');
  assert.strictEqual(parsedNews[0].title, 'Markets & Pi', 'news title decoded');
  for (const k of ['piLoginTitle','piLoginSub','piLoginBtn','piLoginTop','newsTickerLabel','newsTicker1','newsTicker2','newsTicker3','newsTicker4','piLoginLinked','piLoginFailed','piLoginConflict'])
    assert.strictEqual((html3.match(new RegExp(k+':','g'))||[]).length, 3, 'Pi login i18n x3 '+k);
  assert.ok(csp3.includes('https://sdk.minepi.com') && csp3.includes('https://socialchain.app') && csp3.includes('https://api.minepi.com'), 'CSP Pi hosts');
  assert.ok(schema3.includes('pi_uid') && schema3.includes('pi_verified_at') && schema3.includes('users_pi_uid_unique_idx'), 'schema Pi identity columns');
  assert.ok(fs3.readFileSync(path3.join(__dirname,'..','sw.js'),'utf8').includes('soukdz-shell-v4'), 'service worker cache bumped');
  console.log('PI LOGIN TESTNET TESTS PASS');
})().catch(e => { console.error(e); process.exit(1); });
