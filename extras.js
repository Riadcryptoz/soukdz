/* SoukDZ cart + coupons + daily points/missions (lazy: loaded on first use / idle). */
window.SoukDZRegister('extras', function(S){
  "use strict";
  /* Local cart only: snapshot on this device, no order/payment in SoukDZ today. */
  function loadCart(){
    try { var c = JSON.parse(localStorage.getItem('soukdz_cart')||'[]');
      return Array.isArray(c) ? c.filter(function(x){ return x && x.id != null && x.qty > 0; }) : []; } catch(e){ return []; }
  }
  function saveCart(list){ try{ localStorage.setItem('soukdz_cart', JSON.stringify(list.slice(0,50))); }catch(e){} }
  function cartCount(){ return loadCart().reduce(function(n,x){ return n + x.qty; }, 0); }
  function addToCart(l){
    if ((l.stock == null ? 1 : Number(l.stock)) <= 0){ S.toast(S.t('toastCartOut')); return; }
    var list = loadCart(), item = null;
    list.forEach(function(x){ if (String(x.id) === String(l.id)) item = x; });
    var cap = (l.stock == null ? 99 : Math.max(1, Number(l.stock)));
    if (item) item.qty = Math.min(cap, item.qty + 1);
    else list.push({id:l.id,title:l.title,price:Number(l.price),pricePi:l.pricePi||null,wilaya:l.wilaya,
      isDigital:!!l.isDigital,deliveryFee:(l.deliveryFee==null?null:Number(l.deliveryFee)),stock:cap,qty:1});
    saveCart(list); renderCart(); S.toast(S.t('toastCartAdded'));
  }
  function renderCart(){
    var count = S.$("cart-count"); if (count) count.textContent = cartCount();
    var box = S.$("cart-list"), totals = S.$("cart-totals"); if (!box || !totals) return;
    var list = loadCart();
    if (!list.length){
      box.innerHTML = '<div class="empty"><div class="ic"><svg><use href="#i-basket"/></svg></div><h4>'+S.esc(S.t('cartEmptyTitle'))+'</h4><p>'+S.esc(S.t('cartEmptyText'))+'</p></div>';
      totals.innerHTML = ''; return;
    }
    box.innerHTML = list.map(function(x){
      return '<div class="cart-item"><h4>'+S.esc(x.title)+(x.isDigital ? ' <span class="digital-badge">💾 '+S.esc(S.t('digital'))+'</span>' : '')+'</h4>'
        + '<div class="meta"><span class="wilaya-badge">📍 '+S.esc(S.wilayaName(x.wilaya))+'</span> <span dir="ltr">'+S.fmtPrice(x.price)+'</span> '+S.esc(S.t('currency'))+'</div>'
        + '<div class="cart-row"><button type="button" class="qty-btn" data-cart-dec="'+S.esc(x.id)+'" aria-label="-">−</button><b>'+x.qty+'</b>'
        + '<button type="button" class="qty-btn" data-cart-inc="'+S.esc(x.id)+'" aria-label="+">+</button>'
        + '<span dir="ltr">'+S.fmtPrice(x.price * x.qty)+'</span> '+S.esc(S.t('currency'))
        + '<button type="button" class="btn btn-report" data-cart-del="'+S.esc(x.id)+'">'+S.esc(S.t('removeFromCart'))+'</button></div></div>';
    }).join('');
    var subtotal = list.reduce(function(n,x){ return n + x.price * x.qty; }, 0);
    var delivery = list.reduce(function(n,x){ return n + (x.isDigital || x.deliveryFee == null ? 0 : x.deliveryFee); }, 0);
    var total = subtotal + delivery, r = S.manualRate();
    totals.innerHTML = '<div class="cart-totals">'
      + S.esc(S.t('cartSubtotal'))+': <span dir="ltr">'+S.fmtPrice(subtotal)+'</span> '+S.esc(S.t('currency'))+'<br>'
      + S.esc(S.t('cartDelivery'))+': <span dir="ltr">'+S.fmtPrice(delivery)+'</span> '+S.esc(S.t('currency'))+'<br>'
      + S.esc(S.t('cartTotal'))+': <span dir="ltr">'+S.fmtPrice(total)+'</span> '+S.esc(S.t('currency'))
      + (r ? '<br>'+S.esc(S.t('cartPiApprox'))+': <span dir="ltr">π '+S.fmtNum(total / r.rate)+' Pi</span>' : '')
      + '<p style="color:var(--muted);line-height:1.8">⚠ '+S.esc(S.t('cartCheckoutNote'))+'</p>'
      + '<button type="button" class="btn btn-report" id="cart-clear">'+S.esc(S.t('clearCart'))+'</button></div>';
    box.querySelectorAll("[data-cart-inc]").forEach(function(btn){ btn.addEventListener("click", function(){
      var l2 = loadCart(); l2.forEach(function(x){ if (String(x.id)===btn.dataset.cartInc) x.qty = Math.min(x.stock||99, x.qty+1); });
      saveCart(l2); renderCart(); }); });
    box.querySelectorAll("[data-cart-dec]").forEach(function(btn){ btn.addEventListener("click", function(){
      var l2 = loadCart().map(function(x){ if (String(x.id)===btn.dataset.cartDec) x.qty -= 1; return x; }).filter(function(x){ return x.qty > 0; });
      saveCart(l2); renderCart(); }); });
    box.querySelectorAll("[data-cart-del]").forEach(function(btn){ btn.addEventListener("click", function(){
      saveCart(loadCart().filter(function(x){ return String(x.id) !== btn.dataset.cartDel; }));
      renderCart(); S.toast(S.t('toastCartRemoved')); }); });
    var clear = S.$("cart-clear");
    if (clear) clear.addEventListener("click", function(){ saveCart([]); renderCart(); S.toast(S.t('toastCartCleared')); });
  }

  /* Daily points: local only, no monetary/Pi value, once per calendar day. */
  function loadPoints(){
    try { var p = JSON.parse(localStorage.getItem('soukdz_points')||'{}');
      var m = (p.missions && p.missions.date === S.todayKey() && p.missions.done) ? p.missions.done : {};
      return { total: Math.max(0, parseInt(p.total,10)||0), lastClaim: p.lastClaim || null,
               missions: { date: S.todayKey(), done: m } };
    } catch(e){ return { total: 0, lastClaim: null, missions: { date: S.todayKey(), done: {} } }; }
  }
  function savePoints(p){ try{ localStorage.setItem('soukdz_points', JSON.stringify(p)); }catch(e){} }
  /* Daily missions: local points only, once per mission per day, no Pi/money value. */
  var DAILY_MISSIONS = [
    { id:'browse', icon:'🧭', key:'missionBrowse', points:5 },
    { id:'search', icon:'🔎', key:'missionSearch', points:5 },
    { id:'favorite', icon:'❤️', key:'missionFavorite', points:5 },
    { id:'wanted', icon:'📣', key:'missionWanted', points:10 },
    { id:'suggest', icon:'🏪', key:'missionSuggest', points:10 }
  ];
  function renderMissions(){
    var list = S.$("missions-list"), prog = S.$("missions-progress");
    if (!list || !prog) return;
    var done = loadPoints().missions.done, count = 0;
    list.innerHTML = DAILY_MISSIONS.map(function(m){
      var isDone = !!done[m.id]; if (isDone) count++;
      return '<li class="mission'+(isDone ? ' done' : '')+'" data-mission="'+m.id+'">'
        + '<span class="mission-ic" aria-hidden="true">'+m.icon+'</span>'
        + '<span class="mission-name">'+S.esc(S.t(m.key))+'</span>'
        + '<span class="mission-pts">+'+m.points+'</span>'
        + '<span class="mission-state">'+S.esc(S.t(isDone ? 'missionDone' : 'missionTodo'))+'</span></li>';
    }).join('');
    prog.textContent = S.t('missionsProgress') + ': ' + count + '/' + DAILY_MISSIONS.length;
  }
  function completeMission(id){
    var m = DAILY_MISSIONS.filter(function(x){ return x.id === id; })[0];
    if (!m) return;
    var p = loadPoints();
    if (p.missions.done[id]) return; /* once per day, no farming */
    p.missions.done[id] = true; p.total += m.points;
    savePoints(p); renderPoints();
    setTimeout(function(){ S.toast(S.t('toastMissionDone').replace('{n}', m.points)); }, 1400); /* after the action's own toast */
  }
  function renderPoints(){
    var p = loadPoints(), btn = S.$("claim-points");
    if (S.$("stat-points")) S.$("stat-points").textContent = p.total;
    if (btn){
      var claimed = p.lastClaim === S.todayKey();
      btn.disabled = claimed;
      btn.textContent = claimed ? S.t('pointsClaimed') : S.t('claimPoints');
    }
    renderMissions();
  }

  /* ---- Seller coupons: seller-created codes, LOCAL placeholder only ----
     Saved on this device (soukdz_coupons), never published, discount never
     applied automatically and no internal balance/token: the seller applies
     it themselves when contacted. Publishing needs Pi login later. */
  function loadCoupons(){
    try { var c = JSON.parse(localStorage.getItem('soukdz_coupons')||'[]');
      return Array.isArray(c) ? c.filter(function(x){ return x && x.code; }) : []; } catch(e){ return []; }
  }
  function saveCoupons(list){
    try{ localStorage.setItem('soukdz_coupons', JSON.stringify(list.slice(0,10))); }catch(e){}
  }
  function validCoupon(code, discount, expiry, existing){
    if (!/^[A-Z0-9_-]{3,24}$/.test(code)) return false;
    if (!(discount >= 1 && discount <= 90 && Math.floor(discount) === discount)) return false;
    if (expiry && expiry < S.todayKey()) return false;
    return !existing.some(function(x){ return x.code === code; });
  }
  function renderCoupons(){
    var box = S.$("coupon-list"); if (!box) return;
    var list = loadCoupons();
    if (!list.length){ box.innerHTML = '<div class="coupon-empty">🎟️ ' + S.esc(S.t('couponEmpty')) + '</div>'; return; }
    box.innerHTML = '<div class="coupon-grid">' + list.map(function(c){
      var expired = c.expiry && c.expiry < S.todayKey();
      return '<div class="coupon-ticket">'
        + '<div class="coupon-off"><span dir="ltr">-' + S.esc(c.discount) + '%</span> <small>' + S.esc(S.t('couponOff')) + '</small></div>'
        + '<div class="coupon-code" dir="ltr">' + S.esc(c.code) + '</div>'
        + (c.note ? '<p>' + S.esc(c.note) + '</p>' : '')
        + '<p>' + (expired ? '⚠ ' + S.esc(S.t('couponExpired')) + ' · ' : '')
        + (c.expiry ? S.esc(S.t('couponValidUntil')) + ' <span dir="ltr">' + S.esc(c.expiry) + '</span>' : S.esc(S.t('couponNoExpiry'))) + '</p>'
        + '<div class="coupon-actions"><button type="button" class="btn btn-primary" data-coupon-copy="' + S.esc(c.code) + '">🎟️ ' + S.esc(S.t('couponCopy')) + '</button>'
        + '<button type="button" class="btn btn-report" data-coupon-del="' + S.esc(c.code) + '">' + S.esc(S.t('couponDelete')) + '</button></div></div>';
    }).join('') + '</div>';
    box.querySelectorAll("[data-coupon-copy]").forEach(function(btn){
      btn.addEventListener("click", function(){ S.copyText(btn.dataset.couponCopy, S.t('toastCouponCopied')); });
    });
    box.querySelectorAll("[data-coupon-del]").forEach(function(btn){
      btn.addEventListener("click", function(){
        saveCoupons(loadCoupons().filter(function(x){ return x.code !== btn.dataset.couponDel; }));
        renderCoupons(); S.toast(S.t('toastCouponDeleted'));
      });
    });
  }
  S.$("coupon-form").addEventListener("submit", function(e){
    e.preventDefault();
    var code = S.$("coupon-code").value.trim().toUpperCase();
    var discount = Number(S.$("coupon-discount").value);
    var note = S.$("coupon-note").value.trim().slice(0,80);
    var expiry = S.$("coupon-expiry").value || "";
    var list = loadCoupons(), err = S.$("coupon-error");
    if (!validCoupon(code, discount, expiry, list)){
      err.textContent = S.t('couponError'); err.classList.add("on"); return;
    }
    err.classList.remove("on");
    list.unshift({code:code, discount:discount, note:note, expiry:expiry, createdAt:S.todayKey()});
    saveCoupons(list); this.reset(); renderCoupons(); S.toast(S.t('toastCouponCreated'));
  });


  S.$("claim-points").addEventListener("click", function(){
    var p = loadPoints();
    if (p.lastClaim === S.todayKey()){ renderPoints(); return; }
    p.total += 10; p.lastClaim = S.todayKey();
    savePoints(p);
    renderPoints(); S.toast(S.t('toastPoints'));
  });
  renderCoupons();
  renderCart();
  renderPoints();
  return { renderCart: renderCart, addToCart: addToCart, renderCoupons: renderCoupons,
           renderPoints: renderPoints, completeMission: completeMission };
});
