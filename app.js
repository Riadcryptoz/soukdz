(function(){
  "use strict";
  var CATEGORIES = [
    {id:"cars",       name:"سيارات",     names:{ar:"سيارات",fr:"Voitures",en:"Cars"}, icon:"i-car", emoji:"🚗"},
    {id:"phones",     name:"هواتف",      names:{ar:"هواتف",fr:"Téléphones",en:"Phones"}, icon:"i-phone", emoji:"📱"},
    {id:"realestate", name:"عقارات",     names:{ar:"عقارات",fr:"Immobilier",en:"Property"}, icon:"i-house", emoji:"🏠"},
    {id:"clothes",    name:"ملابس",      names:{ar:"ملابس",fr:"Vêtements",en:"Clothes"}, icon:"i-shirt", emoji:"👕"},
    {id:"furniture",  name:"أثاث",       names:{ar:"أثاث",fr:"Meubles",en:"Furniture"}, icon:"i-sofa", emoji:"🛋️"},
    {id:"electronics",name:"إلكترونيك",  names:{ar:"إلكترونيك",fr:"Électronique",en:"Electronics"}, icon:"i-tv", emoji:"📺"},
    {id:"services",   name:"خدمات",      names:{ar:"خدمات",fr:"Services",en:"Services"}, icon:"i-tools", emoji:"🛠️"},
    {id:"other",      name:"أخرى",       names:{ar:"أخرى",fr:"Autre",en:"Other"}, icon:"i-grid", emoji:"🧺"}
  ];
  var WILAYAS = ["أدرار","الشلف","الأغواط","أم البواقي","باتنة","بجاية","بسكرة","بشار","البليدة","البويرة",
    "تمنراست","تبسة","تلمسان","تيارت","تيزي وزو","الجزائر","الجلفة","جيجل","سطيف","سعيدة",
    "سكيكدة","سيدي بلعباس","عنابة","قالمة","قسنطينة","المدية","مستغانم","المسيلة","معسكر","ورقلة",
    "وهران","البيض","إليزي","برج بوعريريج","بومرداس","الطارف","تندوف","تيسمسيلت","الوادي","خنشلة",
    "سوق أهراس","تيبازة","ميلة","عين الدفلى","النعامة","عين تموشنت","غرداية","غليزان","تيميمون","برج باجي مختار",
    "أولاد جلال","بني عباس","عين صالح","عين قزام","تقرت","جانت","المغير","المنيعة"];
  /* Latin (FR/EN) display names, parallel to WILAYAS; option values stay Arabic canonical. */
  var WILAYAS_LATIN = ["Adrar","Chlef","Laghouat","Oum El Bouaghi","Batna","Béjaïa","Biskra","Béchar","Blida","Bouira",
    "Tamanrasset","Tébessa","Tlemcen","Tiaret","Tizi Ouzou","Alger","Djelfa","Jijel","Sétif","Saïda",
    "Skikda","Sidi Bel Abbès","Annaba","Guelma","Constantine","Médéa","Mostaganem","M'Sila","Mascara","Ouargla",
    "Oran","El Bayadh","Illizi","Bordj Bou Arréridj","Boumerdès","El Tarf","Tindouf","Tissemsilt","El Oued","Khenchela",
    "Souk Ahras","Tipaza","Mila","Aïn Defla","Naâma","Aïn Témouchent","Ghardaïa","Relizane","Timimoun","Bordj Badji Mokhtar",
    "Ouled Djellal","Béni Abbès","In Salah","In Guezzam","Touggourt","Djanet","El M'Ghair","El Meniaa"];

  var listings = [];               /* loaded from /api/listings; session fallback if DB not configured */
  var favorites = {};              /* listing id -> true, persisted via API + localStorage */
  try { favorites = JSON.parse(localStorage.getItem('soukdz_favs')||'{}'); } catch(e){ favorites={}; }
  var favPrices = {}; /* listing id -> price when favorited (local price-drop note) */
  try { favPrices = JSON.parse(localStorage.getItem('soukdz_fav_prices')||'{}'); } catch(e){ favPrices={}; }
  function saveFavPrices(){ try{ localStorage.setItem('soukdz_fav_prices', JSON.stringify(favPrices)); }catch(e){} }
  /* Device identity: 256-bit crypto-random token (never Math.random).
     Legacy weak tokens are rotated server-side, preserving the account. */
  function newDeviceToken(){
    var bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    var hex = ""; bytes.forEach(function(b){ hex += b.toString(16).padStart(2, "0"); });
    return 'dev2-' + hex;
  }
  var deviceToken = localStorage.getItem('soukdz_device');
  var legacyDeviceToken = null;
  if (!deviceToken){ deviceToken = newDeviceToken(); localStorage.setItem('soukdz_device', deviceToken); }
  else if (!/^dev2-[0-9a-f]{64}$/.test(deviceToken)){ legacyDeviceToken = deviceToken; }
  var tokenReady = Promise.resolve();
  var apiLive = false;
  var listingsOffset = 0, listingsHasMore = false, PAGE_SIZE = 24;
  function api(path, opts){
    return tokenReady.then(function(){
      opts = opts || {}; opts.headers = Object.assign({'Content-Type':'application/json','x-device-token':deviceToken}, opts.headers||{});
      return fetch(path, opts).then(function(r){ if(!r.ok) throw new Error(r.status); return r.json(); });
    });
  }
  if (legacyDeviceToken){
    var rotatedToken = newDeviceToken();
    tokenReady = fetch('/api/device-token', {method:'POST',
      headers:{'Content-Type':'application/json','x-device-token':legacyDeviceToken},
      body: JSON.stringify({newToken: rotatedToken})
    }).then(function(r){
      if (r.ok || r.status === 404){ deviceToken = rotatedToken; localStorage.setItem('soukdz_device', deviceToken); }
      /* on other failures keep the legacy token and retry next visit */
    }).catch(function(){});
  }
  function loadListings(append){
    var off = append ? listingsOffset : 0;
    return api('/api/listings?limit='+PAGE_SIZE+'&offset='+off).then(function(d){
      apiLive = true;
      var page = d.listings || [];
      listings = append ? listings.concat(page) : page;
      listingsOffset = off + page.length;
      listingsHasMore = !!d.hasMore;
      return api('/api/favorites').then(function(f){ (f.favorites||[]).forEach(function(id){ favorites[id]=true; }); }).catch(function(){});
    }).then(function(){ renderListings(); renderMine(); checkPriceDrops(); openFromHash(); }).catch(function(){ if(!append) apiLive=false; });
  }
  var reported = {};
  var mineTab = "mine";
  var activeCategory = "all";
  var activePiMax = null; /* under-X-Pi chip: null = all, else pricePi <= value */
  var photoDataUrls = [];
  var nextId = 1;

  function $(id){ return document.getElementById(id); }
  function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){
    return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
  /* Only strict raster data URLs may reach an <img src> (stored-XSS guard,
     mirrored server-side); anything else renders as no photo. */
  function safePhoto(p){
    return (typeof p === 'string' && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(p)) ? esc(p) : '';
  }
  function safePhotos(l){ return (l.photos || []).map(safePhoto).filter(Boolean); }
  function catById(id){ for (var i=0;i<CATEGORIES.length;i++) if (CATEGORIES[i].id===id) return CATEGORIES[i]; return CATEGORIES[7]; }
  function fmtPrice(n){
    var s = Math.round(n).toString(), out = "";
    while (s.length > 3){ out = " " + s.slice(-3) + out; s = s.slice(0,-3); }
    return s + out;
  }
  function waNumber(phone){
    var d = String(phone).replace(/\D/g,"");
    if (d.indexOf("213") === 0) return d;
    if (d.charAt(0) === "0") return "213" + d.slice(1);
    return d;
  }
  var toastTimer = null;
  function toast(msg){
    $("toast-text").textContent = msg;
    $("toast").classList.add("on");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function(){ $("toast").classList.remove("on"); }, 2600);
  }

  /* Basic UI i18n AR/FR/EN (original strings); listing/store content stays as authored. */
  var I18N = {
    ar:{tagline:"سوق الثقة — بيع واشري في الجزائر، من ولايتك لولايتك",piSoon:"Pi قريباً",heroTitle:"واش راك تحوس؟<br>تلقاه في <em>السوق</em>",heroSub:"سيارات، هواتف، عقارات، ملابس وأثاث — إعلانات من 58 ولاية، والتواصل مباشرة مع البائع بالهاتف ولا واتساب.",search:"ابحث",categories:"التصنيفات",tapFilter:"اضغط باش تصفّي",boostTitle:"إعلان مميز بـ Pi — Boost",soon:"قريباً",boostSub:"إعلانك يظهر في الأول قدام الناس كامل — الخدمة تجي مع ربط Pi، والدفع يكون بـ Pi من داخل التطبيق.",latest:"آخر الإعلانات",pricePi:"السعر بـ Pi (اختياري)",pricePiHint:"يظهر في بطاقة المنتج بجانب سعر الدينار.",stock:"المخزون (الكمية المتوفرة)",stockHint:"0 = نفدت الكمية.",account:"حسابي",accountSub:"إعلاناتك ومفضلتك وتقييمك في مكان واحد. دخول Pi مفعّل على Testnet داخل Pi Browser، ويُربط بحساب هذا الجهاز بعد التحقق.",piLoginTitle:"دخول Pi — Testnet",piLoginSub:"سجّل باسم مستخدم Pi فقط. لا دفع ولا صلاحية دفع في هذه الخطوة، والتحقق يتم على الخادم.",piLoginBtn:"تسجيل الدخول بـ Pi",piLoginTop:"دخول Pi",newsTickerLabel:"أخبار اقتصادية",newsTicker1:"دخول Pi على Testnet متاح الآن من زر «دخول Pi» أعلى الصفحة",newsTicker2:"دليل متاجر Pi: 17 متجرًا موثّقًا و24 في قسم التحذير",newsTicker3:"لا ترسل Pi إلى متجر غير موثّق اعتمادًا على الدليل",newsTicker4:"المزادات وحماية المشتري وEscrow غير مفعّلة بعد",piLoginAgain:"إعادة التحقق بـ Pi",piLoginLoading:"جارٍ التحقق…",piLoginLinked:"✓ مربوط بـ Pi: @",piLoginReady:"افتح SoukDZ Testnet داخل Pi Browser ثم اضغط تسجيل الدخول.",piLoginOutside:"دخول Pi يعمل داخل Pi Browser على رابط Testnet فقط.",piLoginNotConfigured:"دخول Pi غير مهيأ على هذا النشر بعد.",piLoginFailed:"تعذر تسجيل الدخول بـ Pi. أعد المحاولة مرة واحدة.",piLoginConflict:"هذا الجهاز مربوط بحساب Pi آخر، أو حساب Pi مربوط بجهاز آخر بتعارض. لم يُغيّر شيء.",piLoginSuccess:"تم ربط حساب Pi بنجاح ✓",myListings:"إعلاناتي",favorites:"المفضلة",myRating:"تقييمي للدليل",boostCta:"Boost إعلانك — قريباً بـ Pi",home:"الرئيسية",post:"بيع +",piStores:"متاجر Pi",inStock:"متوفر",lastOne:"آخر قطعة",outStock:"نفدت الكمية",details:"عرض التفاصيل والرقم",boostSoon:"Boost قريباً مع ربط Pi — لم يُخصم شيء",searchPh:"ابحث: هاتف، سيارة، شقة…",leftOnly:"بقي",only:"فقط",verifiedSeller:"✓ بائع موثّق بـ Pi",unverifiedSeller:"بائع غير موثّق بعد",noRatingYet:"☆ لا تقييم بعد",similar:"منتجات مشابهة",shareListing:"شارك الإعلان",copyLink:"انسخ الرابط",linkCopied:"نُسخ رابط الإعلان",priceDrop:"انخفض السعر",was:"كان",now:"صار",suggestions:"اقتراحات فورية",wilaya:"الولاية",category:"التصنيف",condition:"حالة السلعة",used:"مستعمل",newCond:"جديد",filterByWilaya:"صفّي حسب الولاية",sort:"الترتيب",sortListings:"ترتيب الإعلانات",sortNew:"الأحدث أولاً",sortCheap:"الأرخص أولاً",sortExpensive:"الأغلى أولاً",priceFrom:"السعر من (دج)",priceTo:"السعر إلى (دج)",noLimit:"بلا حد",resetFilters:"إعادة تعيين الفلاتر",allWilayas:"كل الولايات (58)",loadMore:"عرض المزيد من الإعلانات",listingOne:"إعلان",listingMany:"إعلانات",currency:"دج",negotiable:"قابل للتفاوض",phoneInDetails:"الرقم يظهر في التفاصيل",deleteListing:"حذف الإعلان",confirmDelete:"متأكد؟ اضغط مرة أخرى للحذف",postYourListing:"انشر إعلانك",emptyNoMatchTitle:"ما لقينا حتى إعلان",emptyNoMatchText:"بدّل كلمة البحث ولا نحّي التصنيف والولاية، ولا انشر أنت الإعلان اللي راك تحوس عليه.",emptyNoListingsTitle:"لا إعلانات بعد — كن أول من ينشر إعلانك",emptyNoListingsText:"السوق جديد وفارغ. انشر أول إعلان، وخلي الناس تلقاك.",emptyFavsTitle:"المفضلة فارغة",emptyFavsText:"اضغط على القلب في أي إعلان يعجبك، وتلقاه هنا.",emptyMineTitle:"ما عندك حتى إعلان بعد",emptyMineText:"انشر أول إعلان ليك: صورة، سعر، ورقم الهاتف — والمشترين يتواصلو معاك مباشرة.",emptyStoresTitle:"لا نتائج مطابقة",emptyStoresVerifiedText:"الدليل ينمو بالمتاجر الموثّقة فقط. اقترح متجرًا حقيقيًا يقبل Pi في الأسفل.",emptyStoresUnverifiedText:"لا أسماء غير موثّقة مطابقة لبحثك.",noSimilar:"لا منتجات مشابهة بعد في هذا التصنيف.",toastCopyUrlPi:"نُسخ الرابط — الصقه في Pi Browser",toastCopyStoreName:"نُسخ اسم المتجر — ابحث عنه في Pi Apps",toastRatingFail:"تعذّر تسجيل التقييم — حاول مرة أخرى",toastResetStoreFilters:"أُعيد تعيين فلاتر المتاجر",toastStoreSuggested:"وصل اقتراحك — يُنشر بعد المراجعة والتحقق",toastFavAdded:"أُضيف إلى المفضلة ♥",toastFavRemoved:"حُذف من المفضلة",toastDeleted:"حُذف الإعلان: ",toastDeleteFail:"تعذّر حذف الإعلان — حاول مرة أخرى",toastChooseReportReason:"اختر سبب التبليغ أولًا",toastReportSent:"وصلنا التبليغ — شكرًا، سنراجع الإعلان",toastReportFail:"تعذّر إرسال التبليغ — حاول مرة أخرى",toastResetFilters:"أُعيد تعيين الفلاتر",toastPostedSaved:"نُشر إعلانك وحُفظ في قاعدة البيانات — بالتوفيق!",toastPostFail:"تعذّر حفظ الإعلان في الخادم — تحقق من الاتصال وحاول مرة أخرى",toastPosted:"نُشر إعلانك — بالتوفيق!",oldPrice:"السعر قبل الخصم (دج، اختياري)",oldPriceHint:"فقط إن كان سعرًا حقيقيًا سابقًا أعلى من السعر الحالي — تظهر شارة خصم.",oldPriceError:"السعر قبل الخصم يجب أن يكون أعلى من السعر الحالي.",offer:"عرض",piChipsLabel:"حتى سعر Pi:",piAll:"الكل",dailyPoints:"نقاطي اليومية",dailyPointsTitle:"نقاط الحضور اليومي",dailyPointsSub:"+10 نقاط مرة في اليوم على هذا الجهاز فقط. النقاط بلا قيمة مالية ولا تُستبدل بـ Pi ولا بسلع.",claimPoints:"اجمع نقاط اليوم (+10)",pointsClaimed:"جمعت نقاط اليوم ✓ عد غدًا",toastPoints:"+10 نقاط حضور — بلا قيمة مالية",missionsTitle:"مهام اليوم",missionsSub:"كل مهمة مرة واحدة في اليوم. النقاط محلية على هذا الجهاز فقط، بلا قيمة مالية، ولا تُستبدل بـ Pi ولا بسلع ولا بخصومات — ولا شراء مطلوب.",missionBrowse:"تصفّح دليل متاجر Pi",missionSearch:"ابحث عن سلعة في السوق",missionFavorite:"أضف إعلانًا إلى المفضلة",missionWanted:"انشر طلب «أبحث عن…»",missionSuggest:"اقترح متجرًا يقبل Pi للمراجعة",missionDone:"منجزة ✓",missionTodo:"لم تُنجز بعد",missionsProgress:"أنجزت اليوم",toastMissionDone:"🎯 مهمة منجزة +{n} — نقاط محلية بلا قيمة مالية",ambassadorTitle:"سفير الولاية — قريبًا",ambassadorSub:"لا سفراء معيّنين بعد ولا طلبات مفتوحة. يمكنك حفظ اهتمامك على هذا الجهاز فقط — هذا ليس طلبًا مرسلًا.",ambassadorInterest:"احفظ اهتمامي محليًا",ambassadorSaved:"اهتمام محفوظ على هذا الجهاز لولاية",ambassadorNotSent:"— لم يُرسل أي طلب بعد.",laterTitle:"قادم لاحقًا — بعد ربط Pi",laterNote:"غير مفعّل الآن",laterIntro:"هذه الخدمات تحتاج دخول Pi ودفع Pi داخل التطبيق والتحقق من الهوية وقواعد نزاع واضحة. لا مزايدات ولا ودائع ولا حماية مشتري مفعّلة اليوم — لا ترسل Pi اعتمادًا عليها.",laterAuctions:"مزادات حية",laterAuctionsSub:"مزايدة بعدّاد تنازلي بعد دخول Pi والدفع داخل التطبيق — غير متاحة الآن.",laterProtection:"حماية المشتري",laterProtectionSub:"ضمان استرداد لفترة محددة بعد دفع Pi داخل التطبيق وقواعد نزاع منشورة — غير متاحة الآن.",laterEscrow:"Escrow — وسيط ضمان",laterEscrowSub:"حجز Pi عند وسيط حتى تأكيد الاستلام، بعد ربط Pi والدفع — غير متاح الآن، ولا وسيط حاليًا.",laterDisabled:"غير مفعّل بعد",wantedTitle:"أبحث عن…",wantedSub:"طلبات شراء: قل واش تحوس، والبائع يتواصل معاك",wantedPost:"انشر طلبك — أبحث عن",wantedTitlePh:"مثال: أبحث عن هاتف Samsung بحالة مليحة",wantedBudgetDzd:"الميزانية بالدينار (اختياري)",wantedBudgetPi:"الميزانية بـ Pi (اختياري)",wantedPhone:"رقم الهاتف / واتساب",wantedDesc:"تفاصيل الطلب",wantedSubmit:"انشر الطلب",wantedEmptyTitle:"لا طلبات بعد — كن أول من يطلب",wantedEmptyText:"اكتب واش راك تحوس عليه تحت، والبائعون يشوفو طلبك ويتواصلو معاك.",wantedBudget:"الميزانية",wantedNoBudget:"الميزانية: حسب العرض",wantedContact:"تواصل مع الطالب",wantedMine:"طلبك أنت",wantedLocal:"محفوظ على جهازك فقط — لم يُنشر بعد",wantedDelete:"حذف الطلب",wantedConfirmDelete:"متأكد؟ اضغط مرة أخرى لحذف الطلب",toastWantedPosted:"نُشر طلبك — بالتوفيق!",toastWantedLocal:"تعذّر النشر في الخادم — حُفظ طلبك على جهازك فقط",toastWantedDeleted:"حُذف الطلب",toastWantedFail:"تعذّر حذف الطلب — حاول مرة أخرى",wantedTooMany:"عندك 5 طلبات نشطة — احذف طلبًا قبل نشر جديد",wantedPhoneHint:"رقمك لا يظهر في القائمة — يظهر فقط لمن يضغط «تواصل» على طلبك. الطلب يبقى 30 يومًا.",converterTitle:"محوّل Pi ⇄ دينار (سعر يدوي)",converterSub:"أدخل أنت سعر Pi بالدينار كما تعرفه من السوق. هذا ليس سعرًا رسميًا ولا حيًا من عندنا — سعر Pi يتبدل في السوق، وسعر GCV غير رسمي فلا تستعمله. يُحفظ سعرك على جهازك فقط.",converterRate:"سعر 1 Pi بالدينار (يدوي)",converterRatePh:"اكتب السعر الذي تعرفه",converterPiAmount:"المبلغ بـ Pi",converterDzdAmount:"المبلغ بالدينار",converterNoRate:"أدخل سعرًا يدويًا أولًا — لا سعر افتراضي عندنا.",converterSaved:"سعرك اليدوي المحفوظ على جهازك بتاريخ",converterApprox:"تقريبًا بسعرك اليدوي",darkMode:"الوضع الليلي",lightMode:"الوضع الفاتح",installTitle:"ثبّت SoukDZ على شاشتك",installSub:"تثبيت اختياري كتطبيق (PWA) من المتصفح، بلا متجر تطبيقات. قد لا يدعمه Pi Browser — جرّب من Chrome.",installBtn:"ثبّت التطبيق",installManual:"إن لم يظهر زر التثبيت: من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».",toastInstalled:"ثُبّت SoukDZ على شاشتك ✓",lastVerified:"آخر تحقق",lastVerifiedNone:"تاريخ آخر تحقق غير مسجل بعد — تحقق بنفسك قبل الدفع",lastVerifiedStale:"تحقق قديم — تأكد من جديد قبل الدفع",reportStore:"بلّغ على المتجر",reportStoreReason:"سبب البلاغ عن المتجر…",reportStoreConfirm:"تأكيد البلاغ؟ اضغط مرة أخرى",reportStoreDone:"تم البلاغ ✓",toastStoreReported:"وصل بلاغك عن المتجر — سنراجعه، شكرًا",toastStoreReportFail:"تعذّر إرسال البلاغ — حاول مرة أخرى",toastStoreReportAlready:"بلّغت على هذا المتجر من قبل",rsNotAccepting:"لا يقبل Pi فعلًا",rsScam:"احتيال أو نصب",rsClosed:"متوقف أو مغلق",rsWrongLink:"رابط خاطئ أو مقلّد",rsOther:"سبب آخر",couponsTitle:"كوبونات البائعين",couponsSub:"البائع ينشئ كود خصم خاصًا به ويشاركه مع زبائنه. الكوبونات هنا محفوظة على هذا الجهاز فقط ولم تُنشر بعد — الخصم لا يُطبق تلقائيًا، بل يطبّقه البائع بنفسه عند التواصل إن وافق. لا رصيد داخلي ولا عملة خاصة.",couponCode:"كود الكوبون",couponCodePh:"مثال: ORAN10",couponDiscount:"الخصم %",couponNote:"على ماذا؟ (اختياري)",couponNotePh:"مثال: على كل الهواتف",couponExpiry:"ينتهي في (اختياري)",couponCreate:"أنشئ كوبوني على هذا الجهاز",couponEmpty:"لا كوبونات على هذا الجهاز بعد — إن كنت بائعًا، أنشئ كودك في الأسفل وشاركه مع زبائنك بنفسك.",couponOff:"خصم",couponValidUntil:"صالح حتى",couponNoExpiry:"بلا تاريخ انتهاء محدد",couponExpired:"منتهي الصلاحية",couponCopy:"انسخ الكود",couponDelete:"حذف",couponError:"الكود 3–24 حرفًا إنجليزيًا أو رقمًا أو - أو _، والخصم بين 1 و90٪، والتاريخ إن وُجد لا يكون ماضيًا، والكود غير مكرر.",toastCouponCreated:"أُنشئ كوبونك على هذا الجهاز فقط — شاركه بنفسك مع زبائنك",toastCouponCopied:"نُسخ كود الكوبون",toastCouponDeleted:"حُذف الكوبون من هذا الجهاز",ordersTitle:"طلباتي — تتبع الطلب وكود الاستلام",ordersSub:"قادم مع ربط Pi: دخول Pi ودفع Pi داخل التطبيق وحماية المشتري وقواعد نزاع منشورة. لا طلبات حقيقية ولا تتبع ولا أكواد استلام مفعّلة اليوم — لا ترسل Pi اعتمادًا على هذه الواجهة.",orderStepPlaced:"تم الطلب",orderStepConfirmed:"تأكيد البائع",orderStepDelivery:"التوصيل / الاستلام",orderStepCode:"كود الاستلام",orderStepDone:"اكتمل الطلب",orderNumberPh:"رقم الطلب — غير مفعّل بعد",deliveryCodePh:"كود الاستلام — غير مفعّل بعد",trackOrder:"تتبّع الطلب — قادم مع Pi",ordersWarning:"عند تفعيله مستقبلًا: لا تعطِ كود الاستلام للبائع أو الموصّل قبل أن تستلم السلعة فعلًا وتفحصها.",sellerShop:"متجر البائع",sellerBack:"← عودة إلى السوق",myShop:"متجري",soukSeller:"بائع SoukDZ",sellerListings:"إعلانات البائع",sellerWilayas:"ولايات يبيع فيها",sellerCats:"تصنيفات",shopSearchPh:"ابحث داخل متجر هذا البائع…",shopEmptyTitle:"لا نتائج في هذا المتجر",shopEmptyText:"بدّل كلمة البحث — هذه إعلانات هذا البائع المحمّلة حاليًا فقط.",shopNote:"صفحة تجمع إعلانات هذا البائع الظاهرة في السوق حاليًا. التواصل والدفع خارج SoukDZ اليوم — افحص السلعة قبل الدفع.",khadamatiTitle:"خدماتي Khadamati — خدمات منزلية في وهران",khadamatiSub:"تطبيقنا الثاني: حرفيون في وهران وضواحيها. هذا رابط خارجي إلى تطبيق خدماتي — يفتح داخل Pi Browser، وفي كروم قد تظهر صفحة «حمّل Pi Browser». الطلب والدفع يتمّان هناك، لا هنا في SoukDZ.",khadamatiOpen:"افتح خدماتي في Pi Browser",khadamatiCopy:"انسخ رابط خدماتي",khadamatiWarn:"⚠ رابط pinet.com: الصقه داخل Pi Browser إن لم يفتح من هنا. لا تدفع لأي رابط آخر يدّعي أنه خدماتي.",notifTitle:"الإشعارات",notifSub:"قادم مع ربط Pi: تنبيه عند طلب جديد، انخفاض سعر مفضلة، ومتجر جديد في الدليل. لا إشعارات مفعّلة اليوم ولا إذن إشعارات يُطلب منك الآن.",notifBtn:"فعّل الإشعارات — قادم مع Pi",disputeTitle:"الدعم والنزاع",disputeSub:"قادم مع دفع Pi داخل التطبيق وحماية المشتري وقواعد نزاع منشورة: فتح نزاع، أدلة، ومهلة واضحة قبل تحرير الدفع. اليوم لا نزاع ولا استرداد داخل SoukDZ — للتبليغ عن إعلان أو متجر استعمل زر البلاغ، وقابل البائع وافحص السلعة قبل أي دفع خارج التطبيق.",disputeBtn:"افتح نزاعًا — قادم مع Pi",productType:"نوع المنتج",allTypes:"الكل",physical:"سلعة مادية",digital:"منتج رقمي",digitalHint:"تسليم رقمي بلا توصيل مادي — تُخفى مناطق ورسوم التوصيل.",referencePrice:"السعر المرجعي بالدينار (دج)",referencePriceHint:"هذا هو السعر المرجعي. سعر Pi التقريبي يُحسب منه بسعرك اليدوي فقط — ليس سعرًا رسميًا ولا حيًا.",manualRate:"سعر 1 Pi بالدينار (يدوي، اختياري)",approxPiFromRef:"≈ سعر Pi تقريبي من السعر المرجعي بسعرك اليدوي",noManualRate:"لا سعر يدوي محفوظ — اكتبه هنا أو في المحوّل ليظهر سعر Pi التقريبي. لا سعر رسمي عندنا.",deliveryZones:"مناطق التوصيل (اختياري)",deliveryZonesPh:"مثال: وهران، مستغانم، عين تموشنت",deliveryZonesHint:"افصل بين المناطق بفاصلة، حتى 10 مناطق.",deliveryFee:"رسوم التوصيل (دج، اختياري)",deliveryFeeHint:"0 = توصيل مجاني. اتركه فارغًا إن لم يُحدد بعد.",deliveryFree:"توصيل مجاني",deliveryNotSet:"رسوم التوصيل غير محددة — اسأل البائع",deliversTo:"يوصل إلى",digitalDelivery:"تسليم رقمي — بلا توصيل مادي",sellerPledge:"تعهد البائع",sellerPledgeText:"أتعهد أن الوصف والصور والسعر صادقة، وأن أسلّم السلعة كما اتفقنا. هذا تعهدي أنا، وليس ضمانًا من SoukDZ ولا حماية مشتري مفعّلة.",pledgeRequired:"وافق على تعهد البائع قبل النشر.",pledgedSeller:"🤝 بائع متعهد",addToCart:"أضف إلى السلة",inCart:"في السلة",cart:"السلة",cartLocal:"محفوظة على هذا الجهاز فقط",cartEmptyTitle:"السلة فارغة",cartEmptyText:"أضف منتجات من السوق وتلقاها هنا. السلة محلية فقط — لا طلب ولا دفع داخل SoukDZ اليوم.",cartSubtotal:"المجموع الفرعي",cartDelivery:"رسوم التوصيل المعلنة",cartTotal:"المجموع",cartPiApprox:"≈ المجموع بـ Pi بسعرك اليدوي",cartCheckoutNote:"لا إتمام شراء ولا دفع داخل SoukDZ اليوم — تواصل مع كل بائع من إعلانه، وافحص السلعة قبل الدفع. رسوم التوصيل كما أعلنها البائع وقد تتغير حسب المنطقة.",removeFromCart:"حذف",clearCart:"فرّغ السلة",toastCartAdded:"أُضيف إلى السلة 🛒",toastCartRemoved:"حُذف من السلة",toastCartCleared:"فُرّغت السلة",toastCartOut:"نفدت الكمية — لا يمكن إضافته إلى السلة",sellNow:"بيع +",pageTitle:"SoukDZ International — سوق الثقة",metaDesc:"SoukDZ International — سوق الثقة: بيع واشري في الجزائر، ودليل متاجر Pi الموثّقة مع تحذير من غير الموثّقة.",language:"اللغة",searchAria:"ابحث في الإعلانات",svcElectricity:"⚡ كهرباء",svcPlumbing:"🔧 سباكة",svcPainting:"🎨 دهان وديكور",svcCarpentry:"🪚 نجارة",svcCctv:"📹 كاميرات",svcAc:"❄️ تكييف",svcBuilding:"🧱 بناء وترميم",example:"مثال:",wantedDescPh:"الحالة المطلوبة، المدينة، وقت الاستلام…",postTitle:"انشر إعلانك",postSub:"عمّر المعلومات، حط صورة مليحة، وخلي رقمك باش المشترين يعيطولك ولا يبعثولك واتساب.",listingTitle:"عنوان الإعلان",listingTitlePh:"مثال: هاتف Samsung Galaxy A54 — حالة ممتازة",phoneWhatsapp:"رقم الهاتف / واتساب",phoneHint:"يظهر في إعلانك باش الناس تتواصل معاك.",description:"الوصف",descPh:"اكتب حالة السلعة، واش فيها، وين التوصيل ولا الاستلام…",listingPhotos:"صور الإعلان",addPhotosAria:"زيد صور للإعلان",addPhotos:"اضغط باش تزيد صور — تقدر تختار بزاف",publishListing:"انشر الإعلان",publishNote:"إعلانك يُحفظ في قاعدة البيانات ويظهر للزوار، ويبقى منشورًا 30 يومًا. رقمك لا يظهر في القائمة العامة — يظهر فقط عند فتح تفاصيل الإعلان.",mineFavsAria:"إعلاناتي والمفضلة",storesTitle:"دليل متاجر Pi",storesSub:"موثّقة تقبل Pi — وغير موثّقة بتحذير واضح",whereSpendPi:"أين تنفق Pi؟",storesIntro:"قسم «موثّقة» متاجر تحققنا منها بمصدر. قسم «غير موثّقة / متوقفة» أسماء مشهورة لم تثبت أو توقفت — معروضة للتحذير فقط، بلا روابط مباشرة. لا قوائم وهمية.",mapOfPiBtn:"📍 ابحث عن متجر قريب منك على Map of Pi",pinetNoteMap:"⚠ روابط pinet.com تُفتح داخل Pi Browser — في كروم قد تظهر صفحة «حمّل Pi Browser».",copyMapOfPi:"انسخ رابط Map of Pi",storesMapToggle:"🗺️ خريطة متاجر SoukDZ International حول العالم",storesMapTitle:"خريطة متاجر Pi الموثّقة",storesMapWarn:"⚠ خريطة غير مكتملة: الدبابيس للمتاجر الموثّقة ذات الموقع المعروف فقط (6 من 17 حاليًا، مدينة أو دولة) — باقي المتاجر عالمية بلا موقع محدد وتظهر في القائمة أسفل الخريطة، لا مواقع مخترعة. اضغط الدبوس لمعلومات المتجر.",storesMapAria:"خريطة عالمية لمتاجر Pi الموثّقة",verifiedUnverifiedAria:"موثّقة أو غير موثّقة",verifiedTab:"✓ موثّقة",unverifiedTab:"⚠ غير موثّقة / متوقفة",storesWarnBanner:"⚠ تحذير: هذه الأسماء غير موثّقة أو متوقفة. لا ترسل Pi لأيٍّ منها اعتمادًا على هذا الدليل، ولا روابط مباشرة لها هنا حمايةً لك.",storeSearchPh:"اسم المتجر…",country:"الدولة",allCountries:"كل الدول",resetStoreFilters:"↺ إعادة تعيين فلاتر المتاجر",allCategories:"كل الفئات",storeCatServices:"خدمات",storeCatDirectory:"دليل متاجر",storeCatShopping:"تسوق",storeCatFood:"مطاعم ومقاهي",storeCatElectronics:"إلكترونيك",storeCatClothes:"ملابس",storeCatOther:"أخرى",storesHeading:"المتاجر",dismissRating:"إخفاء طلب التقييم",dirRatingTitle:"هل أفادك دليل المتاجر؟ قيّمنا",dirRatingSub:"اختياري تمامًا — قيّم بصدق من نجمة إلى خمس نجوم. لا مقابل، ولا يُحجب أي محتوى إن لم تقيّم.",dirRatingAria:"قيّم دليل متاجر Pi من نجمة إلى خمس",suggestStore:"اقترح متجرًا يقبل Pi",suggestStoreSub:"يُراجع قبل النشر. لازم يكون متجرًا حقيقيًا يقبل Pi فعلًا.",storeName:"اسم المتجر",storeNamePh:"مثال: مقهى النور",storeUrl:"رابط المتجر",city:"المدينة",countryPh:"الجزائر",cityPh:"وهران",acceptsPiConfirm:"أؤكد أن هذا المتجر يقبل الدفع بـ Pi فعلًا",shortDesc:"وصف قصير",shortDescPh:"واش يبيع؟ وكيفاش يقبل Pi؟",sendReview:"أرسل للمراجعة",footerText:"SoukDZ International · سوق الثقة — سوق الجزائريين، من 58 ولاية",footerPi:"الدفع بـ Pi للإعلانات المميزة يجي مع ربط Pi.",sheetAria:"تفاصيل الإعلان",mainNavAria:"التنقل الرئيسي",verifiedStoreCount:"متجر موثّق",unverifiedStoreCount:"اسم غير موثّق / متوقف",verifiedAcceptsPi:"✓ موثّق يقبل Pi",openStore:"افتح المتجر",pinetStoreNote:"⚠ رابط PiNet: يُفتح داخل Pi Browser — في كروم قد لا يعمل. انسخ الرابط والصقه في Pi Browser.",noDirectLinkBefore:"لا رابط مباشر موثّق عندنا. لفتحه: افتح Pi Browser ← Pi Apps ← ابحث عن «",noDirectLinkAfter:"» ← افتحه من هناك.",copyStoreName:"انسخ اسم المتجر",unverifiedStopped:"⚠ غير موثّق / متوقف",unverifiedDefaultWarning:"غير موثّق — لا ترسل Pi.",dirOf5:"من 5",dirRealRatings:"تقييم حقيقي",starOne:"نجمة",starMany:"نجوم",dirThanksBefore:"شكرًا! سُجّل تقييمك ",dirThanksAfter:" من 5 — يمكنك تغييره في أي وقت.",dirRatedBefore:"قيّمت الدليل ",dirRatedAfter:" من 5 — يمكنك تغيير تقييمك.",storeErrName:"اكتب اسم متجر صحيحًا (حرفان على الأقل).",storeErrUrl:"اكتب رابطًا صحيحًا يبدأ بـ https://",storeErrPi:"أكّد أن المتجر يقبل الدفع بـ Pi فعلًا — الدليل للمتاجر التي تقبل Pi فقط.",storeErrDesc:"اكتب وصفًا قصيرًا: ماذا يبيع؟ وكيف يقبل Pi؟",storeErrDup:"هذا المتجر موجود في الدليل أصلًا — لا داعي لاقتراحه مرة أخرى.",storeErrOffline:"تعذّر الإرسال الآن — تحقق من الاتصال وحاول لاحقًا. لم يُرسل اقتراحك بعد.",storeErrExists:"هذا المتجر مقترح أو موجود أصلًا.",storeErrSend:"تعذّر الإرسال — حاول لاحقًا. لم يُرسل اقتراحك بعد.",mapGlobalNoPin:"متاجر عالمية بلا موقع محدد (لا دبوس):",mapLoading:"جارٍ تحميل الخريطة…",mapLoadFail:"الخريطة ما تحمّلتش — تحقق من الاتصال واضغط الزر مرة أخرى. قائمة المتاجر تحت تعمل عادي.",mapLoadFailShort:"الخريطة ما تحمّلتش — اضغط الزر مرة أخرى. قائمة المتاجر تحت تعمل عادي.",mapPinetNote:"⚠ رابط PiNet يُفتح داخل Pi Browser",mapOpenPiApps:"افتحه من Pi Browser ← Pi Apps وابحث عن الاسم",favAria:"أضف إلى المفضلة",openListingAria:"افتح الإعلان",photoAria:"صورة",closeAria:"سكر",callSeller:"اتصال بالبائع",waListingMsg:"سلام، شفت إعلانك في SoukDZ International: ",waWantedMsg:"سلام، شفت طلبك في SoukDZ International: ",phoneUnavailable:"تعذّر عرض رقم البائع الآن — حاول فتح الإعلان مرة أخرى.",ownListingReport:"هذا إعلانك — لا يمكنك التبليغ عنه.",reportReasonAria:"سبب التبليغ",reportReasonChoose:"اختر سبب التبليغ…",reportFraud:"احتيال أو نصب",reportProhibited:"سلعة ممنوعة",reportMisleading:"سعر مضلّل",reportDuplicate:"إعلان مكرر",reportOther:"سبب آخر",reported:"تم التبليغ",reportListing:"بلّغ على الإعلان",reportConfirm:"تأكيد التبليغ؟ اضغط مرة أخرى",safetyTips:"<b>نصائح الأمان:</b> قابل البائع في مكان عام، شوف السلعة بعينيك قبل ما تخلص، وما تبعثش دراهم قبل ما تشوف السلعة. SoukDZ International ما يطلبش منك تخلص برا التطبيق.",photoAlt:"صورة الإعلان",photoOne:"صورة",photoMany:"صور",photoChange:"اضغط باش تبدلهم",postErrTitle:"اكتب عنوان الإعلان.",postErrPrice:"اكتب السعر بالدينار.",postErrPhone:"اكتب رقم هاتف صحيح باش الناس تتواصل معاك.",trustTitle:"🛡️ صفحة الثقة — من نحن، القواعد، البلاغات",trustOpen:"🛡️ صفحة الثقة: من نحن · القواعد · البلاغات",trustIntro:"هذه الصفحة تقول بصراحة ما هو SoukDZ International اليوم، وما ليس هو بعد — حتى لا يبني أحد قراره على وهم.",trustAboutTitle:"من نحن",trustAbout1:"SoukDZ International — سوق الثقة: سوق بيع وشراء جزائري من 58 ولاية، مع دليل متاجر Pi موثّقة وتحذير واضح من غير الموثّقة أو المتوقفة. علامتنا هي الثقة: إعلانات حقيقية، تقييمات حقيقية، ولا أرقام مخترعة.",trustAbout2:"اليوم التواصل والدفع يتمّان خارج SoukDZ مباشرة مع البائع. دخول Pi مفعّل على Testnet باسم المستخدم فقط، أما الدفع بـ Pi داخل التطبيق وحماية المشتري والمزادات والوسيط (Escrow) فليست مفعّلة اليوم، ولا ترسل Pi اعتمادًا على أي واجهة «قادم». النقاط اليومية والكوبونات محلية على جهازك وبلا قيمة مالية.",trustRulesTitle:"القواعد",trustRule1:"إعلان حقيقي فقط: صورة حقيقية، وصف صادق، وسعر حقيقي. لا نسخ إعلانات من مواقع أخرى ولا إعلانات وهمية.",trustRule2:"لا احتيال، لا سلع ممنوعة، لا أسعار مضلّلة، ولا تكرار لنفس الإعلان.",trustRule3:"التقييم يكون من الزبون بحرية بعد تعامل حقيقي — لا تقييمات مشتراة ولا مفروضة ولا مقابل خدمة.",trustRule4:"تعهد البائع التزام منه هو، وليس ضمانًا من SoukDZ ولا حماية مشتري مفعّلة اليوم.",trustRule5:"رقم الهاتف لا يظهر في القائمة العامة — يظهر فقط عند فتح تفاصيل الإعلان أو الضغط على «تواصل» في طلب شراء.",trustRule6:"في دليل المتاجر: «موثّقة» تعني تحققنا منها بمصدر وتاريخ آخر تحقق ظاهر. «غير موثّقة / متوقفة» للتحذير فقط وبلا روابط مباشرة — لا ترسل Pi اعتمادًا عليها.",trustReportsTitle:"البلاغات",trustReport1:"إعلان مشبوه؟ افتح تفاصيله، اختر سبب التبليغ (احتيال، سلعة ممنوعة، سعر مضلّل، مكرر، آخر) ثم أكّد بضغطة ثانية. لا يمكنك التبليغ عن إعلانك.",trustReport2:"متجر في الدليل لم يعد يقبل Pi، أو احتيال، أو مغلق، أو رابطه مقلّد؟ استعمل زر «بلّغ على المتجر» في بطاقته واختر السبب. البلاغ يذهب للمراجعة ولا يحذف المتجر تلقائيًا.",trustReport3:"اقتراح متجر جديد يُراجع قبل النشر، ولازم يكون متجرًا حقيقيًا يقبل Pi فعلًا — لا نشر تلقائي.",trustReport4:"اليوم لا نزاع ولا استرداد داخل SoukDZ. قابل البائع في مكان عام، افحص السلعة بعينيك قبل الدفع، ولا تبعث دراهم قبل ما تشوف السلعة. SoukDZ لا يطلب منك الدفع خارج التطبيق ولا يطلب عبارة استرداد محفظتك أبدًا.",trustUpdated:"آخر تحديث لهذه الصفحة: 2027-01-01",chinaShipTitle:"شحن سيارات الصين إلى الجزائر",chinaShipSub:"شركات ظهرت في بحثنا عن شحن وتصدير السيارات من الصين إلى الجزائر. فحصناها بتاريخ 2027-01-01: لا واحدة تستوفي عندنا شروط «موثّقة»، لذلك كلها هنا تحت تحذير أو غير موثّقة، وبلا روابط دفع أو روابط مباشرة.",chinaShipBanner:"⚠ «غير موثّقة» لا تعني نصابة: تعني أننا لم نجد دليلًا مستقلًا كافيًا — لا سجل نقل أو أرشيف شحنات أو مراجعات مستقلة تثبت خدمتها على أرض الواقع. لا تدفع اعتمادًا على هذا القسم.",chinaShipWarnBadge:"⚠ تحذير — غير موثّقة عندنا",chinaShipUnverifiedBadge:"⚠ غير موثّقة عندنا",chinaSinoReason:"تدّعي العمل منذ 2016 و30,000 سيارة، بلا رقم تسجيل صيني USCC أو رخصة منشورة، وعنوانان مختلفان ورقم هاتف تجريبي، ونطاقها أُنشئ في 2026-10-15. تدّعي وصولًا إلى أفريقيا في 18–35 يومًا، بلا سعر شحن منشور للجزائر.",chinaQansunReason:"بلا اسم قانوني أو عنوان أو تسجيل منشور، والتواصل عبر Gmail، ونطاقها أُنشئ في 2026-08-29. تعرض التسليم FOB فقط من قوانغتشو/شنتشن — أي أن الشحن البحري عليك — بلا سعر أو مدة منشورة للجزائر.",chinaCargrationReason:"الرخصة المعروضة لكيان تأسس في 2025-05-21، بينما تدّعي العمل منذ 2019 و12,400 سيارة سنويًا، مع اختلاف العناوين، ونطاقها أُنشئ في 2026-07-07. تدّعي شنتشن ← الجزائر في 22–30 يومًا ودفع 30% ثم 70%، بلا سعر شحن منشور.",chinaPalmierReason:"بلا سجل تجاري RC أو رقم جبائي NIF منشور، واحتمال وجود كيانين بالاسم نفسه، وتعليقات في ديسمبر 2026 عن انتظار منذ يوليو. لم نجد شكوى احتيال موثقة. تدّعي شحن RoRo في 35 يومًا.",chinaSeawayReason:"تدّعي مكتبًا بميناء جدة وترخيصًا، بلا سجل أو رقم رخصة أو عنوان وحدة منشور، وتقييمها 4.9 من 184 على موقعها نفسه، ونطاقها أُنشئ في 2026-11-16. تذكر موانئ جزائرية ومدة 24–32 يومًا لشمال أفريقيا، بلا سعر منشور.",chinaCheckTitle:"✅ قائمة التحقق قبل أي دفع",chinaCheck1:"الاسم القانوني الكامل ورقم التسجيل (USCC في الصين، أو RC/NIF في الجزائر) — وتحقق منه في سجل رسمي، لا في صورة يبعثها البائع.",chinaCheck2:"رخصة تصدير السيارة باسم الشركة، وتأكيد خدمة ما بعد البيع من المصنّع إن كانت السيارة مرقّمة منذ 180 يومًا أو أقل.",chinaCheck3:"عقد مكتوب: رقم الهيكل VIN، العداد، السعر النهائي شامل الشحن CIF إلى ميناء الوصول، الأجل، وشروط الاسترداد عند التأخير أو الإلغاء.",chinaCheck4:"الدفع بتحويل بنكي إلى حساب الشركة بنفس اسمها القانوني فقط — لا نقدًا، لا لحساب شخصي، لا بعملة رقمية.",chinaCheck5:"فحص مستقل وصور وفيديو ورقم الهيكل قبل دفع الباقي، لا صور إعلانية جاهزة.",chinaCheck6:"الوثائق قبل الدفع الأخير: بوليصة الشحن B/L، الفاتورة باسمك، شهادة المنشأ، شهادة الترقيم، ومراقبة تقنية عمرها أقل من 3 أشهر.",chinaCheck7:"وسيط جمركي جزائري يؤكد كتابيًا أهلية السيارة وملفها قبل أن تدفع — لا بعد وصولها.",chinaCheck8:"تأمين بحري مكتوب، ومن يتحمل التأخير والتلف ورسوم التخزين في الميناء.",chinaRulesTitle:"📋 ملخص قواعد الاستيراد للفرد",chinaRule1:"للمقيم: سيارة أقل من 3 سنوات، بنزين أو هجين أو كهرباء — لا ديزل — مقود يسار، واحدة كل 3 سنوات للاستعمال الشخصي وبعملتك الأجنبية الخاصة.",chinaRule2:"للتجارة: السيارات الجديدة للوكلاء المعتمدين فقط، والمستعملة للبيع ليست في مسار الفرد. لا تستورد باسم غيرك للالتفاف على القانون.",chinaRule3:"البيع قبل 36 شهرًا يوجب رد الميزة الضريبية: كاملة في السنة الأولى، 66% في الثانية، 33% في الثالثة. بعدها البيع حر.",chinaRule4:"تخفيض الحقوق والضرائب تقريبًا: 80% للكهربائية، 50% للبنزين/الهجين حتى 1800 سم³، 20% فوق ذلك — والحساب النهائي عند الوسيط الجمركي حسب قيمة CIF والمحرك.",chinaRule5:"الأوراق: المصدّر الصيني يتكفل برخصة التصدير والفحص والشطب وبوليصة الشحن، والوسيط الجمركي في الجزائر بالتصريح والخلاص والترقيم، وأنت ببطاقة التعريف وإثبات الدفع البنكي وتوقيع العقد.",chinaRule6:"القواعد تتبدل: أكّد مع الجمارك الجزائرية والوسيط قبل أي دفع. هذا ملخص إرشادي، ليس استشارة قانونية ولا جمركية.",chinaAskEach:"📩 اطلب منها قبل أي دفع: رخصة التصدير، عقدًا مكتوبًا، سعر CIF النهائي إلى وهران، والتأمين البحري — ثم قارن بين الشركات.",chinaShipNote:"آخر فحص لهذه الشركات: 2027-01-01. أسعار الشحن إلى الجزائر غير منشورة عند أي منها — كلها بعرض سعر. إن قدّمت شركة دليلًا رسميًا قابلًا للتحقق، نعيد تصنيفها.",priceRangeInvalid:"السعر من يجب أن يكون أقل من أو يساوي السعر إلى، وبأرقام غير سالبة.",installUnavailable:"التثبيت غير متاح هنا — جرّب قائمة Chrome: تثبيت التطبيق.",installDismissed:"أُلغي التثبيت — يمكنك المحاولة لاحقًا من قائمة المتصفح.",installAccepted:"جارٍ تثبيت SoukDZ…",sellCheckFields:"راجع الحقول المحددة ثم حاول مرة أخرى.",postErrOptionalNumbers:"سعر Pi والمخزون ورسوم التوصيل لا تكون سالبة، ومناطق التوصيل حتى 10."},
    fr:{tagline:"Le marché de confiance — achetez et vendez en Algérie",piSoon:"Pi bientôt",heroTitle:"Que cherchez-vous ?<br>Au <em>marché</em>",heroSub:"Voitures, téléphones, immobilier, vêtements et meubles — annonces des 58 wilayas, contact direct avec le vendeur.",search:"Chercher",categories:"Catégories",tapFilter:"Touchez pour filtrer",boostTitle:"Annonce Boost en Pi",soon:"Bientôt",boostSub:"Votre annonce en premier — avec la connexion Pi, paiement en Pi dans l’app.",latest:"Dernières annonces",pricePi:"Prix en Pi (optionnel)",pricePiHint:"Affiché sur la carte produit à côté du prix en dinars.",stock:"Stock (quantité disponible)",stockHint:"0 = rupture de stock.",account:"Mon compte",accountSub:"Vos annonces, favoris et note au même endroit. Connexion Pi active sur Testnet dans Pi Browser, liée à cet appareil après vérification.",piLoginTitle:"Connexion Pi — Testnet",piLoginSub:"Connectez-vous avec le nom d’utilisateur Pi uniquement. Aucun paiement ni autorisation de paiement ici, vérification côté serveur.",piLoginBtn:"Se connecter avec Pi",piLoginTop:"Connexion Pi",newsTickerLabel:"Actualités économiques",newsTicker1:"La connexion Pi sur Testnet est disponible via le bouton en haut de la page",newsTicker2:"Annuaire Pi : 17 boutiques vérifiées et 24 en section avertissement",newsTicker3:"N’envoyez pas de Pi à une boutique non vérifiée sur la base de l’annuaire",newsTicker4:"Enchères, protection acheteur et escrow ne sont pas encore actifs",piLoginAgain:"Revérifier avec Pi",piLoginLoading:"Vérification…",piLoginLinked:"✓ Lié à Pi : @",piLoginReady:"Ouvrez SoukDZ Testnet dans Pi Browser puis touchez Se connecter.",piLoginOutside:"La connexion Pi fonctionne dans Pi Browser sur le lien Testnet uniquement.",piLoginNotConfigured:"La connexion Pi n’est pas encore configurée sur ce déploiement.",piLoginFailed:"Connexion Pi impossible. Réessayez une fois.",piLoginConflict:"Cet appareil est lié à un autre compte Pi, ou le compte Pi est en conflit. Rien n’a été modifié.",piLoginSuccess:"Compte Pi lié avec succès ✓",myListings:"Mes annonces",favorites:"Favoris",myRating:"Ma note du guide",boostCta:"Boostez votre annonce — bientôt en Pi",home:"Accueil",post:"Vendre +",piStores:"Magasins Pi",inStock:"En stock",lastOne:"Dernier article",outStock:"Rupture de stock",details:"Voir détails et numéro",boostSoon:"Boost bientôt avec Pi — aucun débit",searchPh:"Chercher : téléphone, voiture, appartement…",leftOnly:"Plus que",only:"seulement",verifiedSeller:"✓ Vendeur vérifié Pi",unverifiedSeller:"Vendeur non vérifié",noRatingYet:"☆ Pas encore de note",similar:"Produits similaires",shareListing:"Partager",copyLink:"Copier le lien",linkCopied:"Lien copié",priceDrop:"Prix baissé",was:"était",now:"maintenant",suggestions:"Suggestions",wilaya:"Wilaya",category:"Catégorie",condition:"État",used:"Occasion",newCond:"Neuf",filterByWilaya:"Filtrer par wilaya",sort:"Tri",sortListings:"Trier les annonces",sortNew:"Plus récentes d’abord",sortCheap:"Moins chères d’abord",sortExpensive:"Plus chères d’abord",priceFrom:"Prix min (DA)",priceTo:"Prix max (DA)",noLimit:"Sans limite",resetFilters:"Réinitialiser les filtres",allWilayas:"Toutes les wilayas (58)",loadMore:"Afficher plus d’annonces",listingOne:"annonce",listingMany:"annonces",currency:"DA",negotiable:"Négociable",phoneInDetails:"Numéro dans les détails",deleteListing:"Supprimer l’annonce",confirmDelete:"Sûr ? Touchez encore pour supprimer",postYourListing:"Publier votre annonce",emptyNoMatchTitle:"Aucune annonce trouvée",emptyNoMatchText:"Changez le mot de recherche ou retirez la catégorie et la wilaya, ou publiez l’annonce que vous cherchez.",emptyNoListingsTitle:"Pas encore d’annonces — publiez la première",emptyNoListingsText:"Le marché est nouveau et vide. Publiez la première annonce et laissez les gens vous trouver.",emptyFavsTitle:"Favoris vides",emptyFavsText:"Touchez le cœur sur une annonce qui vous plaît, vous la retrouverez ici.",emptyMineTitle:"Vous n’avez pas encore d’annonce",emptyMineText:"Publiez votre première annonce : photo, prix et téléphone — les acheteurs vous contacteront directement.",emptyStoresTitle:"Aucun résultat",emptyStoresVerifiedText:"Le guide ne grandit qu’avec des magasins vérifiés. Proposez un vrai magasin acceptant Pi ci-dessous.",emptyStoresUnverifiedText:"Aucun nom non vérifié ne correspond à votre recherche.",noSimilar:"Pas encore de produits similaires dans cette catégorie.",toastCopyUrlPi:"Lien copié — collez-le dans Pi Browser",toastCopyStoreName:"Nom du magasin copié — cherchez-le dans Pi Apps",toastRatingFail:"Note non enregistrée — réessayez",toastResetStoreFilters:"Filtres des magasins réinitialisés",toastStoreSuggested:"Suggestion reçue — publiée après vérification",toastFavAdded:"Ajouté aux favoris ♥",toastFavRemoved:"Retiré des favoris",toastDeleted:"Annonce supprimée : ",toastDeleteFail:"Suppression impossible — réessayez",toastChooseReportReason:"Choisissez d’abord le motif du signalement",toastReportSent:"Signalement reçu — merci, nous vérifierons l’annonce",toastReportFail:"Signalement non envoyé — réessayez",toastResetFilters:"Filtres réinitialisés",toastPostedSaved:"Votre annonce est publiée et enregistrée — bonne chance !",toastPostFail:"Enregistrement impossible — vérifiez la connexion et réessayez",toastPosted:"Votre annonce est publiée — bonne chance !",oldPrice:"Prix avant remise (DA, optionnel)",oldPriceHint:"Seulement si c’était un vrai prix précédent, plus élevé que le prix actuel — un badge de remise s’affiche.",oldPriceError:"Le prix avant remise doit être supérieur au prix actuel.",offer:"Offre",piChipsLabel:"Jusqu’à (Pi) :",piAll:"Tout",dailyPoints:"Mes points",dailyPointsTitle:"Points de présence quotidiens",dailyPointsSub:"+10 points une fois par jour, sur cet appareil seulement. Sans valeur monétaire, non échangeables contre Pi ou des biens.",claimPoints:"Collecter les points du jour (+10)",pointsClaimed:"Points du jour collectés ✓ revenez demain",toastPoints:"+10 points de présence — sans valeur monétaire",missionsTitle:"Missions du jour",missionsSub:"Chaque mission une fois par jour. Points locaux sur cet appareil seulement, sans valeur monétaire, non échangeables contre Pi, des biens ou des remises — aucun achat requis.",missionBrowse:"Parcourir l’annuaire des boutiques Pi",missionSearch:"Chercher un article sur le marché",missionFavorite:"Ajouter une annonce aux favoris",missionWanted:"Publier une demande « Je cherche… »",missionSuggest:"Proposer une boutique acceptant Pi pour examen",missionDone:"Terminée ✓",missionTodo:"Pas encore faite",missionsProgress:"Terminées aujourd’hui",toastMissionDone:"🎯 Mission terminée +{n} — points locaux sans valeur monétaire",ambassadorTitle:"Ambassadeur de wilaya — bientôt",ambassadorSub:"Aucun ambassadeur nommé, aucune candidature ouverte. Enregistrez votre intérêt sur cet appareil seulement — ce n’est pas une candidature envoyée.",ambassadorInterest:"Enregistrer mon intérêt localement",ambassadorSaved:"Intérêt enregistré sur cet appareil pour",ambassadorNotSent:"— aucune candidature envoyée.",laterTitle:"Plus tard — après la connexion Pi",laterNote:"Non actif pour l’instant",laterIntro:"Ces services exigent la connexion Pi, le paiement Pi dans l’app, la vérification d’identité et des règles de litige claires. Aucune enchère, aucun dépôt, aucune protection acheteur active aujourd’hui — n’envoyez pas de Pi en comptant dessus.",laterAuctions:"Enchères en direct",laterAuctionsSub:"Enchères avec compte à rebours après connexion et paiement Pi dans l’app — indisponible pour l’instant.",laterProtection:"Protection de l’acheteur",laterProtectionSub:"Remboursement garanti pendant une période définie, après paiement Pi dans l’app et règles de litige publiées — indisponible pour l’instant.",laterEscrow:"Escrow — tiers de confiance",laterEscrowSub:"Pi bloqués chez un tiers jusqu’à confirmation de réception, après connexion et paiement Pi — indisponible, aucun tiers actuellement.",laterDisabled:"Pas encore actif",wantedTitle:"Je cherche…",wantedSub:"Demandes d’achat : dites ce que vous cherchez, le vendeur vous contacte",wantedPost:"Publiez votre demande — je cherche",wantedTitlePh:"Ex. : je cherche un téléphone Samsung en bon état",wantedBudgetDzd:"Budget en dinars (optionnel)",wantedBudgetPi:"Budget en Pi (optionnel)",wantedPhone:"Téléphone / WhatsApp",wantedDesc:"Détails de la demande",wantedSubmit:"Publier la demande",wantedEmptyTitle:"Pas encore de demandes — publiez la première",wantedEmptyText:"Écrivez ci-dessous ce que vous cherchez, les vendeurs verront votre demande et vous contacteront.",wantedBudget:"Budget",wantedNoBudget:"Budget : selon l’offre",wantedContact:"Contacter le demandeur",wantedMine:"Votre demande",wantedLocal:"Enregistré sur votre appareil seulement — pas encore publié",wantedDelete:"Supprimer la demande",wantedConfirmDelete:"Sûr ? Touchez encore pour supprimer",toastWantedPosted:"Demande publiée — bonne chance !",toastWantedLocal:"Publication impossible — demande enregistrée sur votre appareil seulement",toastWantedDeleted:"Demande supprimée",toastWantedFail:"Suppression impossible — réessayez",wantedTooMany:"Vous avez 5 demandes actives — supprimez-en une d’abord",wantedPhoneHint:"Votre numéro n’apparaît pas dans la liste — seulement pour qui touche « Contacter ». La demande reste 30 jours.",converterTitle:"Convertisseur Pi ⇄ dinar (taux manuel)",converterSub:"Entrez vous-même le prix de Pi en dinars, tel que vous le connaissez du marché. Ce n’est ni un prix officiel ni en direct — le prix de Pi bouge sur le marché, et le GCV n’est pas officiel, ne l’utilisez pas. Votre taux reste sur votre appareil.",converterRate:"Prix de 1 Pi en dinars (manuel)",converterRatePh:"Écrivez le taux que vous connaissez",converterPiAmount:"Montant en Pi",converterDzdAmount:"Montant en dinars",converterNoRate:"Entrez d’abord un taux manuel — aucun taux par défaut chez nous.",converterSaved:"Votre taux manuel enregistré sur votre appareil le",converterApprox:"environ, à votre taux manuel",darkMode:"Mode sombre",lightMode:"Mode clair",installTitle:"Installez SoukDZ sur votre écran",installSub:"Installation optionnelle en application (PWA) depuis le navigateur, sans magasin d’applications. Pi Browser peut ne pas la supporter — essayez Chrome.",installBtn:"Installer l’application",installManual:"Si le bouton n’apparaît pas : dans le menu du navigateur, choisissez « Installer l’application » ou « Ajouter à l’écran d’accueil ».",toastInstalled:"SoukDZ installé sur votre écran ✓",lastVerified:"Dernière vérification",lastVerifiedNone:"Date de dernière vérification non enregistrée — vérifiez avant de payer",lastVerifiedStale:"Vérification ancienne — revérifiez avant de payer",reportStore:"Signaler le magasin",reportStoreReason:"Motif du signalement…",reportStoreConfirm:"Confirmer ? Touchez encore",reportStoreDone:"Signalé ✓",toastStoreReported:"Signalement reçu — nous vérifierons, merci",toastStoreReportFail:"Signalement non envoyé — réessayez",toastStoreReportAlready:"Vous avez déjà signalé ce magasin",rsNotAccepting:"N’accepte pas vraiment Pi",rsScam:"Arnaque",rsClosed:"Fermé ou arrêté",rsWrongLink:"Lien faux ou imitation",rsOther:"Autre motif",couponsTitle:"Coupons des vendeurs",couponsSub:"Le vendeur crée son propre code de remise et le partage avec ses clients. Les coupons ici sont enregistrés sur cet appareil seulement et pas encore publiés — la remise ne s’applique pas automatiquement, le vendeur l’applique lui-même au contact s’il accepte. Aucun solde interne ni jeton privé.",couponCode:"Code du coupon",couponCodePh:"Ex. : ORAN10",couponDiscount:"Remise %",couponNote:"Sur quoi ? (optionnel)",couponNotePh:"Ex. : sur tous les téléphones",couponExpiry:"Expire le (optionnel)",couponCreate:"Créer mon coupon sur cet appareil",couponEmpty:"Aucun coupon sur cet appareil — si vous êtes vendeur, créez votre code ci-dessous et partagez-le vous-même avec vos clients.",couponOff:"de remise",couponValidUntil:"Valable jusqu’au",couponNoExpiry:"Sans date d’expiration",couponExpired:"Expiré",couponCopy:"Copier le code",couponDelete:"Supprimer",couponError:"Code de 3 à 24 lettres/chiffres/-/_ , remise entre 1 et 90 %, date non passée, code non déjà utilisé.",toastCouponCreated:"Coupon créé sur cet appareil seulement — partagez-le vous-même",toastCouponCopied:"Code du coupon copié",toastCouponDeleted:"Coupon supprimé de cet appareil",ordersTitle:"Mes commandes — suivi et code de réception",ordersSub:"Bientôt avec Pi : connexion Pi, paiement Pi dans l’app, protection acheteur et règles de litige publiées. Aucune vraie commande, aucun suivi ni code de réception actif aujourd’hui — n’envoyez pas de Pi sur la base de cette interface.",orderStepPlaced:"Commande passée",orderStepConfirmed:"Confirmation vendeur",orderStepDelivery:"Livraison / retrait",orderStepCode:"Code de réception",orderStepDone:"Commande terminée",orderNumberPh:"Numéro de commande — pas encore actif",deliveryCodePh:"Code de réception — pas encore actif",trackOrder:"Suivre — bientôt avec Pi",ordersWarning:"Quand ce sera actif : ne donnez jamais le code de réception avant d’avoir réellement reçu et vérifié le produit.",sellerShop:"Boutique du vendeur",sellerBack:"← Retour au marché",myShop:"Ma boutique",soukSeller:"Vendeur SoukDZ",sellerListings:"Annonces du vendeur",sellerWilayas:"Wilayas desservies",sellerCats:"Catégories",shopSearchPh:"Chercher dans cette boutique…",shopEmptyTitle:"Aucun résultat dans cette boutique",shopEmptyText:"Changez le mot de recherche — ce sont les annonces chargées de ce vendeur.",shopNote:"Cette page regroupe les annonces de ce vendeur visibles actuellement. Contact et paiement hors SoukDZ aujourd’hui — vérifiez le produit avant de payer.",khadamatiTitle:"Khadamati — services à domicile à Oran",khadamatiSub:"Notre deuxième application : artisans à Oran et environs. Lien externe vers Khadamati — s’ouvre dans Pi Browser ; dans Chrome, une page « Téléchargez Pi Browser » peut apparaître. Commande et paiement là-bas, pas ici dans SoukDZ.",khadamatiOpen:"Ouvrir Khadamati dans Pi Browser",khadamatiCopy:"Copier le lien Khadamati",khadamatiWarn:"⚠ Lien pinet.com : collez-le dans Pi Browser s’il ne s’ouvre pas ici. Ne payez aucun autre lien prétendant être Khadamati.",notifTitle:"Notifications",notifSub:"Bientôt avec Pi : alerte de nouvelle commande, baisse de prix d’un favori et nouveau magasin au guide. Aucune notification active aujourd’hui, aucune autorisation demandée.",notifBtn:"Activer les notifications — bientôt avec Pi",disputeTitle:"Support et litiges",disputeSub:"Bientôt avec le paiement Pi dans l’app, la protection acheteur et des règles de litige publiées : ouvrir un litige, preuves et délai clair avant libération du paiement. Aujourd’hui aucun litige ni remboursement dans SoukDZ — signalez une annonce ou un magasin avec le bouton de signalement, et vérifiez le produit avant tout paiement hors application.",disputeBtn:"Ouvrir un litige — bientôt avec Pi",productType:"Type de produit",allTypes:"Tout",physical:"Produit physique",digital:"Produit numérique",digitalHint:"Livraison numérique, sans envoi physique — zones et frais désactivés.",referencePrice:"Prix de référence en dinars (DA)",referencePriceHint:"Prix de référence. Le prix Pi approximatif en est calculé à votre taux manuel seulement — ni officiel ni en direct.",manualRate:"Prix de 1 Pi en dinars (manuel, optionnel)",approxPiFromRef:"≈ Prix Pi approximatif depuis le prix de référence, à votre taux manuel",noManualRate:"Aucun taux manuel enregistré — écrivez-le ici ou dans le convertisseur. Aucun taux officiel chez nous.",deliveryZones:"Zones de livraison (optionnel)",deliveryZonesPh:"Ex. : Oran, Mostaganem, Aïn Témouchent",deliveryZonesHint:"Séparez les zones par une virgule, 10 maximum.",deliveryFee:"Frais de livraison (DA, optionnel)",deliveryFeeHint:"0 = livraison gratuite. Laissez vide si non défini.",deliveryFree:"Livraison gratuite",deliveryNotSet:"Frais de livraison non définis — demandez au vendeur",deliversTo:"Livre à",digitalDelivery:"Livraison numérique — sans envoi physique",sellerPledge:"Engagement du vendeur",sellerPledgeText:"Je m’engage à ce que description, photos et prix soient honnêtes, et à livrer comme convenu. Mon engagement, pas une garantie SoukDZ ni une protection acheteur active.",pledgeRequired:"Acceptez l’engagement du vendeur avant de publier.",pledgedSeller:"🤝 Vendeur engagé",addToCart:"Ajouter au panier",inCart:"Dans le panier",cart:"Panier",cartLocal:"Enregistré sur cet appareil seulement",cartEmptyTitle:"Panier vide",cartEmptyText:"Ajoutez des produits du marché. Panier local seulement — aucune commande ni paiement dans SoukDZ aujourd’hui.",cartSubtotal:"Sous-total",cartDelivery:"Frais de livraison annoncés",cartTotal:"Total",cartPiApprox:"≈ Total en Pi à votre taux manuel",cartCheckoutNote:"Aucune commande ni paiement dans SoukDZ aujourd’hui — contactez chaque vendeur et vérifiez le produit avant de payer. Frais selon le vendeur et la zone.",removeFromCart:"Retirer",clearCart:"Vider le panier",toastCartAdded:"Ajouté au panier 🛒",toastCartRemoved:"Retiré du panier",toastCartCleared:"Panier vidé",toastCartOut:"Rupture de stock — impossible d’ajouter au panier",sellNow:"Vendre +",pageTitle:"SoukDZ International — Le marché de confiance",metaDesc:"SoukDZ International — le marché de confiance : achetez et vendez en Algérie, avec un annuaire de boutiques Pi vérifiées et des avertissements sur les non vérifiées.",language:"Langue",searchAria:"Rechercher dans les annonces",svcElectricity:"⚡ Électricité",svcPlumbing:"🔧 Plomberie",svcPainting:"🎨 Peinture et décoration",svcCarpentry:"🪚 Menuiserie",svcCctv:"📹 Caméras",svcAc:"❄️ Climatisation",svcBuilding:"🧱 Construction et rénovation",example:"Exemple :",wantedDescPh:"État souhaité, ville, moment de retrait…",postTitle:"Publiez votre annonce",postSub:"Remplissez les informations, ajoutez une bonne photo et laissez votre numéro pour que les acheteurs vous appellent ou vous écrivent sur WhatsApp.",listingTitle:"Titre de l'annonce",listingTitlePh:"Exemple : Samsung Galaxy A54 — très bon état",phoneWhatsapp:"Téléphone / WhatsApp",phoneHint:"Il apparaîtra dans les détails de votre annonce pour que les gens vous contactent.",description:"Description",descPh:"Décrivez l'état de l'article, ce qu'il contient, la livraison ou le retrait…",listingPhotos:"Photos de l'annonce",addPhotosAria:"Ajouter des photos à l'annonce",addPhotos:"Touchez pour ajouter des photos — vous pouvez en choisir plusieurs",publishListing:"Publier l'annonce",publishNote:"Votre annonce est enregistrée dans la base de données, visible par les visiteurs pendant 30 jours. Votre numéro n'apparaît pas dans la liste publique — seulement dans les détails de l'annonce.",mineFavsAria:"Mes annonces et favoris",storesTitle:"Annuaire des boutiques Pi",storesSub:"Vérifiées qui acceptent Pi — et non vérifiées avec un avertissement clair",whereSpendPi:"Où dépenser vos Pi ?",storesIntro:"La section « Vérifiées » contient des boutiques que nous avons vérifiées avec une source. La section « Non vérifiées / arrêtées » contient des noms connus non confirmés ou arrêtés — affichés uniquement pour avertir, sans liens directs. Aucune liste fictive.",mapOfPiBtn:"📍 Trouvez une boutique près de chez vous sur Map of Pi",pinetNoteMap:"⚠ Les liens pinet.com s'ouvrent dans Pi Browser — dans Chrome, une page « Téléchargez Pi Browser » peut apparaître.",copyMapOfPi:"Copier le lien Map of Pi",storesMapToggle:"🗺️ Carte mondiale des boutiques SoukDZ International",storesMapTitle:"Carte des boutiques Pi vérifiées",storesMapWarn:"⚠ Carte incomplète : les épingles concernent uniquement les boutiques vérifiées dont le lieu est connu (6 sur 17 actuellement, ville ou pays). Les autres sont mondiales sans lieu précis et apparaissent sous la carte — aucun lieu inventé. Touchez une épingle pour les détails.",storesMapAria:"Carte mondiale des boutiques Pi vérifiées",verifiedUnverifiedAria:"Vérifiées ou non vérifiées",verifiedTab:"✓ Vérifiées",unverifiedTab:"⚠ Non vérifiées / arrêtées",storesWarnBanner:"⚠ Avertissement : ces noms sont non vérifiés ou arrêtés. N'envoyez de Pi à aucun d'eux en vous fiant à cet annuaire ; aucun lien direct n'est fourni ici, pour votre protection.",storeSearchPh:"Nom de la boutique…",country:"Pays",allCountries:"Tous les pays",resetStoreFilters:"↺ Réinitialiser les filtres des boutiques",allCategories:"Toutes les catégories",storeCatServices:"Services",storeCatDirectory:"Annuaire de boutiques",storeCatShopping:"Shopping",storeCatFood:"Restaurants et cafés",storeCatElectronics:"Électronique",storeCatClothes:"Vêtements",storeCatOther:"Autre",storesHeading:"Boutiques",dismissRating:"Masquer la demande d'évaluation",dirRatingTitle:"L'annuaire des boutiques vous a-t-il aidé ? Évaluez-nous",dirRatingSub:"Entièrement facultatif — évaluez honnêtement de une à cinq étoiles. Aucune récompense, et aucun contenu n'est bloqué si vous ne notez pas.",dirRatingAria:"Évaluez l'annuaire des boutiques Pi de une à cinq étoiles",suggestStore:"Proposer une boutique qui accepte Pi",suggestStoreSub:"Examiné avant publication. Ce doit être une vraie boutique qui accepte réellement Pi.",storeName:"Nom de la boutique",storeNamePh:"Exemple : Café Ennour",storeUrl:"Lien de la boutique",city:"Ville",countryPh:"Algérie",cityPh:"Oran",acceptsPiConfirm:"Je confirme que cette boutique accepte réellement les paiements en Pi",shortDesc:"Description courte",shortDescPh:"Que vend-elle ? Et comment accepte-t-elle Pi ?",sendReview:"Envoyer pour examen",footerText:"SoukDZ International · Le marché de confiance — le marché des Algériens, des 58 wilayas",footerPi:"Le paiement en Pi pour les annonces mises en avant arrivera avec la connexion Pi.",sheetAria:"Détails de l'annonce",mainNavAria:"Navigation principale",verifiedStoreCount:"boutiques vérifiées",unverifiedStoreCount:"noms non vérifiés / arrêtés",verifiedAcceptsPi:"✓ Vérifié, accepte Pi",openStore:"Ouvrir la boutique",pinetStoreNote:"⚠ Lien PiNet : il s'ouvre dans Pi Browser — il peut ne pas fonctionner dans Chrome. Copiez le lien et collez-le dans Pi Browser.",noDirectLinkBefore:"Aucun lien direct vérifié chez nous. Pour l'ouvrir : Pi Browser ← Pi Apps ← cherchez «",noDirectLinkAfter:" » ← ouvrez-la depuis là.",copyStoreName:"Copier le nom de la boutique",unverifiedStopped:"⚠ Non vérifié / arrêté",unverifiedDefaultWarning:"Non vérifié — n'envoyez pas de Pi.",dirOf5:"sur 5",dirRealRatings:"évaluations réelles",starOne:"étoile",starMany:"étoiles",dirThanksBefore:"Merci ! Votre note de ",dirThanksAfter:" sur 5 a été enregistrée — vous pouvez la changer à tout moment.",dirRatedBefore:"Vous avez noté l'annuaire ",dirRatedAfter:" sur 5 — vous pouvez changer votre note.",storeErrName:"Écrivez un nom de boutique valide (au moins deux caractères).",storeErrUrl:"Écrivez un lien valide commençant par https://",storeErrPi:"Confirmez que la boutique accepte réellement Pi — l'annuaire est réservé aux boutiques qui acceptent Pi.",storeErrDesc:"Écrivez une courte description : que vend-elle ? Et comment accepte-t-elle Pi ?",storeErrDup:"Cette boutique est déjà dans l'annuaire — inutile de la proposer à nouveau.",storeErrOffline:"Envoi impossible pour le moment — vérifiez votre connexion et réessayez plus tard. Votre proposition n'a pas encore été envoyée.",storeErrExists:"Cette boutique a déjà été proposée ou existe déjà.",storeErrSend:"Envoi impossible — réessayez plus tard. Votre proposition n'a pas encore été envoyée.",mapGlobalNoPin:"Boutiques mondiales sans lieu précis (sans épingle) :",mapLoading:"Chargement de la carte…",mapLoadFail:"La carte n'a pas pu se charger — vérifiez votre connexion et touchez à nouveau le bouton. La liste des boutiques ci-dessous fonctionne normalement.",mapLoadFailShort:"La carte n'a pas pu se charger — touchez à nouveau le bouton. La liste des boutiques ci-dessous fonctionne normalement.",mapPinetNote:"⚠ Lien PiNet : il s'ouvre dans Pi Browser",mapOpenPiApps:"Ouvrez-la depuis Pi Browser ← Pi Apps et cherchez le nom",favAria:"Ajouter aux favoris",openListingAria:"Ouvrir l'annonce",photoAria:"Photo",closeAria:"Fermer",callSeller:"Appeler le vendeur",waListingMsg:"Bonjour, j'ai vu votre annonce sur SoukDZ International : ",waWantedMsg:"Bonjour, j'ai vu votre demande sur SoukDZ International : ",phoneUnavailable:"Impossible d'afficher le numéro du vendeur pour le moment — rouvrez l'annonce.",ownListingReport:"C'est votre annonce — vous ne pouvez pas la signaler.",reportReasonAria:"Motif du signalement",reportReasonChoose:"Choisissez le motif du signalement…",reportFraud:"Fraude ou arnaque",reportProhibited:"Article interdit",reportMisleading:"Prix trompeur",reportDuplicate:"Annonce en double",reportOther:"Autre motif",reported:"Signalé",reportListing:"Signaler l'annonce",reportConfirm:"Confirmer le signalement ? Touchez à nouveau",safetyTips:"<b>Conseils de sécurité :</b> rencontrez le vendeur dans un lieu public, voyez l'article de vos propres yeux avant de payer, et n'envoyez pas d'argent avant de l'avoir vu. SoukDZ International ne vous demandera jamais de payer en dehors de l'application.",photoAlt:"Photo de l'annonce",photoOne:"photo",photoMany:"photos",photoChange:"touchez pour les changer",postErrTitle:"Écrivez le titre de l'annonce.",postErrPrice:"Écrivez le prix en dinars.",postErrPhone:"Écrivez un numéro de téléphone valide pour que les gens vous contactent.",trustTitle:"🛡️ Page de confiance — qui sommes-nous, règles, signalements",trustOpen:"🛡️ Page de confiance : qui sommes-nous · règles · signalements",trustIntro:"Cette page dit honnêtement ce qu'est SoukDZ International aujourd'hui, et ce qu'il n'est pas encore — pour que personne ne décide sur une illusion.",trustAboutTitle:"Qui sommes-nous",trustAbout1:"SoukDZ International — le marché de confiance : un marché algérien d'achat et de vente couvrant les 58 wilayas, avec un annuaire de boutiques Pi vérifiées et un avertissement clair sur les boutiques non vérifiées ou arrêtées. Notre marque, c'est la confiance : annonces réelles, évaluations réelles, aucun chiffre inventé.",trustAbout2:"Aujourd'hui, le contact et le paiement se font en dehors de SoukDZ, directement avec le vendeur. La connexion Pi est active sur Testnet avec le nom d’utilisateur uniquement, mais le paiement en Pi dans l’application, la protection de l’acheteur, les enchères et le séquestre (escrow) ne sont pas actifs aujourd’hui, et n'envoyez pas de Pi en vous fiant à une interface « bientôt ». Les points quotidiens et les coupons sont locaux sur votre appareil et sans valeur monétaire.",trustRulesTitle:"Les règles",trustRule1:"Annonces réelles uniquement : vraie photo, description honnête et prix réel. Aucune copie d'annonces d'autres sites, aucune annonce fictive.",trustRule2:"Pas de fraude, pas d'articles interdits, pas de prix trompeurs et pas de doublons de la même annonce.",trustRule3:"L'évaluation vient librement du client après une vraie transaction — aucune évaluation achetée, forcée ou échangée contre un service.",trustRule4:"L'engagement du vendeur est son propre engagement, pas une garantie de SoukDZ ni une protection de l'acheteur active aujourd'hui.",trustRule5:"Le numéro de téléphone n'apparaît pas dans la liste publique — seulement dans les détails d'une annonce ou en touchant « Contacter » sur une demande d'achat.",trustRule6:"Dans l'annuaire : « vérifiée » signifie que nous l'avons vérifiée avec une source, avec la date de dernière vérification affichée. « Non vérifiée / arrêtée » sert uniquement d'avertissement, sans liens directs — n'envoyez pas de Pi en vous y fiant.",trustReportsTitle:"Signalements",trustReport1:"Annonce suspecte ? Ouvrez ses détails, choisissez le motif (fraude, article interdit, prix trompeur, doublon, autre), puis confirmez par un second toucher. Vous ne pouvez pas signaler votre propre annonce.",trustReport2:"Une boutique de l'annuaire n'accepte plus Pi, est frauduleuse, fermée, ou son lien est imité ? Utilisez le bouton « Signaler la boutique » sur sa carte et choisissez le motif. Le signalement part en examen et ne supprime pas la boutique automatiquement.",trustReport3:"La proposition d'une nouvelle boutique est examinée avant publication ; ce doit être une vraie boutique qui accepte réellement Pi — aucune publication automatique.",trustReport4:"Aujourd'hui, il n'y a ni litige ni remboursement dans SoukDZ. Rencontrez le vendeur dans un lieu public, inspectez l'article de vos propres yeux avant de payer, et n'envoyez pas d'argent avant de l'avoir vu. SoukDZ ne vous demandera jamais de payer en dehors de l'application ni votre phrase de récupération de portefeuille.",trustUpdated:"Dernière mise à jour de cette page : 2027-01-01",chinaShipTitle:"Expédition de voitures de Chine vers l'Algérie",chinaShipSub:"Entreprises trouvées dans notre recherche sur l'export et l'expédition de voitures de Chine vers l'Algérie. Vérifiées le 2027-01-01 : aucune ne remplit chez nous les conditions « vérifiée », elles sont donc toutes en avertissement ou non vérifiées, sans lien de paiement ni lien direct.",chinaShipBanner:"⚠ « Non vérifiée » ne veut pas dire escroc : cela veut dire que nous n'avons pas trouvé de preuve indépendante suffisante — ni registre de transport, ni archive d'expéditions, ni avis indépendants prouvant le service sur le terrain. Ne payez pas sur la base de cette section.",chinaShipWarnBadge:"⚠ Avertissement — non vérifiée chez nous",chinaShipUnverifiedBadge:"⚠ Non vérifiée chez nous",chinaSinoReason:"Revendique une activité depuis 2016 et 30 000 voitures, sans USCC chinois ni licence publiée, avec deux adresses différentes et un numéro de téléphone fictif ; domaine créé le 2026-10-15. Annonce 18–35 jours vers l'Afrique, sans prix d'expédition publié pour l'Algérie.",chinaQansunReason:"Sans nom légal, adresse ni enregistrement publié, contact par Gmail ; domaine créé le 2026-08-29. Propose seulement du FOB depuis Guangzhou/Shenzhen — le fret maritime reste à votre charge — sans prix ni délai publié pour l'Algérie.",chinaCargrationReason:"La licence affichée concerne une entité fondée le 2025-05-21, alors qu'elle revendique une activité depuis 2019 et 12 400 voitures par an, avec des adresses incohérentes ; domaine créé le 2026-07-07. Annonce Shenzhen → Alger en 22–30 jours et un paiement 30 % puis 70 %, sans prix d'expédition publié.",chinaPalmierReason:"Sans RC ni NIF publié, avec une possible confusion entre deux entités du même nom, et des commentaires en décembre 2026 signalant une attente depuis juillet. Aucune plainte de fraude documentée trouvée. Annonce du RoRo en 35 jours.",chinaSeawayReason:"Revendique un bureau au port de Djeddah et une licence, sans registre, numéro de licence ni adresse d'unité publiés ; sa note de 4,9 sur 184 est sur son propre site ; domaine créé le 2026-11-16. Cite des ports algériens et 24–32 jours pour l'Afrique du Nord, sans prix publié.",chinaCheckTitle:"✅ Liste de contrôle avant tout paiement",chinaCheck1:"Le nom légal complet et le numéro d'enregistrement (USCC en Chine, ou RC/NIF en Algérie) — vérifiez-le dans un registre officiel, pas sur une image envoyée par le vendeur.",chinaCheck2:"La licence d'exportation du véhicule au nom de l'entreprise, et la confirmation du service après-vente du constructeur si la voiture est immatriculée depuis 180 jours ou moins.",chinaCheck3:"Un contrat écrit : numéro VIN, kilométrage, prix final CIF jusqu'au port d'arrivée, délai, et conditions de remboursement en cas de retard ou d'annulation.",chinaCheck4:"Paiement par virement bancaire uniquement vers le compte de l'entreprise, au même nom légal — jamais en espèces, sur un compte personnel, ni en cryptomonnaie.",chinaCheck5:"Inspection indépendante, photos, vidéo et numéro VIN avant de payer le solde — pas des photos publicitaires toutes prêtes.",chinaCheck6:"Les documents avant le dernier paiement : connaissement B/L, facture à votre nom, certificat d'origine, certificat d'immatriculation, et contrôle technique de moins de 3 mois.",chinaCheck7:"Un transitaire algérien confirme par écrit l'éligibilité de la voiture et de son dossier avant que vous payiez — pas après son arrivée.",chinaCheck8:"Une assurance maritime écrite, et qui supporte le retard, les dommages et les frais de stockage au port.",chinaRulesTitle:"📋 Résumé des règles d'importation pour un particulier",chinaRule1:"Pour un résident : voiture de moins de 3 ans, essence, hybride ou électrique — pas de diesel — volant à gauche, une tous les 3 ans pour usage personnel, payée avec vos propres devises.",chinaRule2:"Pour le commerce : les voitures neuves sont réservées aux concessionnaires agréés, et l'occasion pour revente n'est pas dans la voie du particulier. N'importez pas au nom d'un autre pour contourner la loi.",chinaRule3:"Vendre avant 36 mois oblige à rembourser l'avantage fiscal : en totalité la première année, 66 % la deuxième, 33 % la troisième. Ensuite, la vente est libre.",chinaRule4:"Réduction des droits et taxes, à titre indicatif : 80 % pour l'électrique, 50 % pour essence/hybride jusqu'à 1 800 cm³, 20 % au-delà — le calcul final revient au transitaire selon la valeur CIF et le moteur.",chinaRule5:"Les papiers : l'exportateur chinois s'occupe de la licence d'exportation, de l'inspection, de la radiation et du connaissement ; le transitaire en Algérie de la déclaration, du dédouanement et de l'immatriculation ; vous, de la pièce d'identité, de la preuve de paiement bancaire et de la signature du contrat.",chinaRule6:"Les règles changent : confirmez auprès de la douane algérienne et du transitaire avant tout paiement. Ceci est un résumé indicatif, pas un conseil juridique ni douanier.",chinaAskEach:"📩 Demandez-lui avant tout paiement : la licence d'exportation, un contrat écrit, le prix CIF final jusqu'à Oran et l'assurance maritime — puis comparez entre entreprises.",chinaShipNote:"Dernière vérification de ces entreprises : 2027-01-01. Aucune ne publie ses prix d'expédition vers l'Algérie — tout est sur devis. Si une entreprise fournit une preuve officielle vérifiable, nous la reclasserons.",priceRangeInvalid:"Le prix minimum doit être inférieur ou égal au maximum, sans nombre négatif.",installUnavailable:"Installation indisponible ici — essayez le menu Chrome : Installer l’application.",installDismissed:"Installation annulée — réessayez plus tard depuis le menu du navigateur.",installAccepted:"Installation de SoukDZ en cours…",sellCheckFields:"Vérifiez les champs marqués puis réessayez.",postErrOptionalNumbers:"Prix Pi, stock et frais ne peuvent pas être négatifs ; 10 zones de livraison maximum."},
    en:{tagline:"The trust market — buy and sell across Algeria",piSoon:"Pi soon",heroTitle:"What are you looking for?<br>Find it in the <em>market</em>",heroSub:"Cars, phones, property, clothes and furniture — listings from 58 wilayas, contact the seller directly.",search:"Search",categories:"Categories",tapFilter:"Tap to filter",boostTitle:"Boosted listing with Pi",soon:"Soon",boostSub:"Your listing first for everyone — coming with Pi login, paid in Pi inside the app.",latest:"Latest listings",pricePi:"Price in Pi (optional)",pricePiHint:"Shown on the product card next to the dinar price.",stock:"Stock (quantity available)",stockHint:"0 = out of stock.",account:"My account",accountSub:"Your listings, favorites and rating in one place. Pi login is active on Testnet in Pi Browser and links to this device after verification.",piLoginTitle:"Pi login — Testnet",piLoginSub:"Sign in with your Pi username only. No payment and no payment permission in this step; verification happens on the server.",piLoginBtn:"Sign in with Pi",piLoginTop:"Pi login",newsTickerLabel:"Economic news",newsTicker1:"Pi login on Testnet is now available from the button at the top",newsTicker2:"Pi store directory: 17 verified stores and 24 in the warning section",newsTicker3:"Do not send Pi to an unverified store based on the directory",newsTicker4:"Auctions, buyer protection and escrow are not active yet",piLoginAgain:"Verify again with Pi",piLoginLoading:"Verifying…",piLoginLinked:"✓ Linked to Pi: @",piLoginReady:"Open SoukDZ Testnet in Pi Browser, then tap Sign in.",piLoginOutside:"Pi login works inside Pi Browser on the Testnet link only.",piLoginNotConfigured:"Pi login is not configured on this deployment yet.",piLoginFailed:"Pi login failed. Try once more.",piLoginConflict:"This device is linked to another Pi account, or the Pi account conflicts elsewhere. Nothing was changed.",piLoginSuccess:"Pi account linked successfully ✓",myListings:"My listings",favorites:"Favorites",myRating:"My directory rating",boostCta:"Boost your listing — soon with Pi",home:"Home",post:"Sell +",piStores:"Pi stores",inStock:"In stock",lastOne:"Last one",outStock:"Out of stock",details:"View details & number",boostSoon:"Boost coming with Pi — nothing charged",searchPh:"Search: phone, car, flat…",leftOnly:"Only",only:"left",verifiedSeller:"✓ Pi-verified seller",unverifiedSeller:"Seller not verified yet",noRatingYet:"☆ No rating yet",similar:"Similar products",shareListing:"Share listing",copyLink:"Copy link",linkCopied:"Listing link copied",priceDrop:"Price dropped",was:"was",now:"now",suggestions:"Instant suggestions",wilaya:"Wilaya",category:"Category",condition:"Condition",used:"Used",newCond:"New",filterByWilaya:"Filter by wilaya",sort:"Sort",sortListings:"Sort listings",sortNew:"Newest first",sortCheap:"Cheapest first",sortExpensive:"Most expensive first",priceFrom:"Price from (DZD)",priceTo:"Price to (DZD)",noLimit:"No limit",resetFilters:"Reset filters",allWilayas:"All wilayas (58)",loadMore:"Show more listings",listingOne:"listing",listingMany:"listings",currency:"DZD",negotiable:"Negotiable",phoneInDetails:"Number shown in details",deleteListing:"Delete listing",confirmDelete:"Sure? Tap again to delete",postYourListing:"Post your listing",emptyNoMatchTitle:"No listings found",emptyNoMatchText:"Change the search word or clear the category and wilaya, or post the listing you are looking for.",emptyNoListingsTitle:"No listings yet — post the first one",emptyNoListingsText:"The market is new and empty. Post the first listing and let people find you.",emptyFavsTitle:"Favorites are empty",emptyFavsText:"Tap the heart on any listing you like and you will find it here.",emptyMineTitle:"You have no listings yet",emptyMineText:"Post your first listing: photo, price and phone number — buyers will contact you directly.",emptyStoresTitle:"No matching results",emptyStoresVerifiedText:"The directory only grows with verified stores. Suggest a real store that accepts Pi below.",emptyStoresUnverifiedText:"No unverified names match your search.",noSimilar:"No similar products in this category yet.",toastCopyUrlPi:"Link copied — paste it in Pi Browser",toastCopyStoreName:"Store name copied — search for it in Pi Apps",toastRatingFail:"Rating not saved — try again",toastResetStoreFilters:"Store filters reset",toastStoreSuggested:"Suggestion received — published after review",toastFavAdded:"Added to favorites ♥",toastFavRemoved:"Removed from favorites",toastDeleted:"Listing deleted: ",toastDeleteFail:"Could not delete the listing — try again",toastChooseReportReason:"Choose a report reason first",toastReportSent:"Report received — thank you, we will review the listing",toastReportFail:"Could not send the report — try again",toastResetFilters:"Filters reset",toastPostedSaved:"Your listing is published and saved — good luck!",toastPostFail:"Could not save the listing — check your connection and try again",toastPosted:"Your listing is published — good luck!",oldPrice:"Price before discount (DZD, optional)",oldPriceHint:"Only if it was a real previous price above the current price — a discount badge is shown.",oldPriceError:"The before-discount price must be higher than the current price.",offer:"Offer",piChipsLabel:"Up to (Pi):",piAll:"All",dailyPoints:"My points",dailyPointsTitle:"Daily check-in points",dailyPointsSub:"+10 points once a day, on this device only. No monetary value, not exchangeable for Pi or goods.",claimPoints:"Collect today’s points (+10)",pointsClaimed:"Today’s points collected ✓ come back tomorrow",toastPoints:"+10 check-in points — no monetary value",missionsTitle:"Today’s missions",missionsSub:"Each mission once a day. Points are local to this device only, with no monetary value, not exchangeable for Pi, goods or discounts — no purchase required.",missionBrowse:"Browse the Pi stores directory",missionSearch:"Search for an item in the market",missionFavorite:"Add a listing to favorites",missionWanted:"Post an “I am looking for…” request",missionSuggest:"Suggest a Pi-accepting store for review",missionDone:"Done ✓",missionTodo:"Not done yet",missionsProgress:"Completed today",toastMissionDone:"🎯 Mission done +{n} — local points, no monetary value",ambassadorTitle:"Wilaya ambassador — soon",ambassadorSub:"No ambassadors appointed yet and no applications open. Save your interest on this device only — this is not a submitted application.",ambassadorInterest:"Save my interest locally",ambassadorSaved:"Interest saved on this device for",ambassadorNotSent:"— no application sent yet.",laterTitle:"Coming later — after Pi login",laterNote:"Not active now",laterIntro:"These services need Pi login, in-app Pi payment, identity checks and clear dispute rules. No auctions, deposits or buyer protection are active today — do not send Pi relying on them.",laterAuctions:"Live auctions",laterAuctionsSub:"Countdown bidding after Pi login and in-app payment — not available now.",laterProtection:"Buyer protection",laterProtectionSub:"Refund cover for a set period after in-app Pi payment and published dispute rules — not available now.",laterEscrow:"Escrow",laterEscrowSub:"Pi held by a third party until delivery is confirmed, after Pi login and payment — not available now, no escrow agent yet.",laterDisabled:"Not active yet",wantedTitle:"Looking for…",wantedSub:"Buy requests: say what you want, sellers contact you",wantedPost:"Post your request — looking for",wantedTitlePh:"e.g. Looking for a Samsung phone in good condition",wantedBudgetDzd:"Budget in dinars (optional)",wantedBudgetPi:"Budget in Pi (optional)",wantedPhone:"Phone / WhatsApp",wantedDesc:"Request details",wantedSubmit:"Post request",wantedEmptyTitle:"No requests yet — post the first",wantedEmptyText:"Write below what you are looking for; sellers will see your request and contact you.",wantedBudget:"Budget",wantedNoBudget:"Budget: make an offer",wantedContact:"Contact requester",wantedMine:"Your request",wantedLocal:"Saved on your device only — not published yet",wantedDelete:"Delete request",wantedConfirmDelete:"Sure? Tap again to delete",toastWantedPosted:"Your request is posted — good luck!",toastWantedLocal:"Could not publish — request saved on your device only",toastWantedDeleted:"Request deleted",toastWantedFail:"Could not delete the request — try again",wantedTooMany:"You have 5 active requests — delete one first",wantedPhoneHint:"Your number is not shown in the list — only to whoever taps Contact on your request. Requests stay 30 days.",converterTitle:"Pi ⇄ dinar converter (manual rate)",converterSub:"Enter the Pi price in dinars yourself, as you know it from the market. This is not an official or live price from us — Pi’s price moves on the market, and GCV is unofficial, do not use it. Your rate is saved on your device only.",converterRate:"Price of 1 Pi in dinars (manual)",converterRatePh:"Write the rate you know",converterPiAmount:"Amount in Pi",converterDzdAmount:"Amount in dinars",converterNoRate:"Enter a manual rate first — we have no default rate.",converterSaved:"Your manual rate saved on your device on",converterApprox:"approx. at your manual rate",darkMode:"Dark mode",lightMode:"Light mode",installTitle:"Install SoukDZ on your screen",installSub:"Optional install as an app (PWA) from the browser, no app store. Pi Browser may not support it — try Chrome.",installBtn:"Install the app",installManual:"If no install button appears: from the browser menu choose “Install app” or “Add to Home screen”.",toastInstalled:"SoukDZ installed on your screen ✓",lastVerified:"Last verified",lastVerifiedNone:"Last-verified date not recorded yet — check yourself before paying",lastVerifiedStale:"Old verification — re-check before paying",reportStore:"Report store",reportStoreReason:"Report reason…",reportStoreConfirm:"Confirm report? Tap again",reportStoreDone:"Reported ✓",toastStoreReported:"Store report received — we will review it, thank you",toastStoreReportFail:"Could not send the report — try again",toastStoreReportAlready:"You already reported this store",rsNotAccepting:"Does not really accept Pi",rsScam:"Scam or fraud",rsClosed:"Closed or stopped",rsWrongLink:"Wrong or impersonating link",rsOther:"Other reason",couponsTitle:"Seller coupons",couponsSub:"A seller creates their own discount code and shares it with customers. Coupons here are saved on this device only and not published yet — the discount is never applied automatically; the seller applies it themselves when contacted, if they agree. No internal balance and no private token.",couponCode:"Coupon code",couponCodePh:"e.g. ORAN10",couponDiscount:"Discount %",couponNote:"On what? (optional)",couponNotePh:"e.g. on all phones",couponExpiry:"Expires on (optional)",couponCreate:"Create my coupon on this device",couponEmpty:"No coupons on this device yet — if you are a seller, create your code below and share it with your customers yourself.",couponOff:"off",couponValidUntil:"Valid until",couponNoExpiry:"No expiry date set",couponExpired:"Expired",couponCopy:"Copy code",couponDelete:"Delete",couponError:"Code must be 3–24 letters/numbers/-/_ , discount 1–90%, expiry not in the past, and code not already used.",toastCouponCreated:"Coupon created on this device only — share it yourself with customers",toastCouponCopied:"Coupon code copied",toastCouponDeleted:"Coupon deleted from this device",ordersTitle:"My orders — tracking & delivery code",ordersSub:"Coming with Pi: Pi login, Pi payment inside the app, buyer protection and published dispute rules. No real orders, tracking or delivery codes are active today — do not send Pi based on this interface.",orderStepPlaced:"Order placed",orderStepConfirmed:"Seller confirms",orderStepDelivery:"Delivery / pickup",orderStepCode:"Delivery code",orderStepDone:"Order complete",orderNumberPh:"Order number — not active yet",deliveryCodePh:"Delivery code — not active yet",trackOrder:"Track order — coming with Pi",ordersWarning:"When it launches: never give the delivery code to the seller or courier before you have actually received and checked the item.",sellerShop:"Seller shop",sellerBack:"← Back to market",myShop:"My shop",soukSeller:"SoukDZ seller",sellerListings:"Seller listings",sellerWilayas:"Wilayas served",sellerCats:"Categories",shopSearchPh:"Search within this seller’s shop…",shopEmptyTitle:"No results in this shop",shopEmptyText:"Change the search word — these are this seller’s currently loaded listings.",shopNote:"This page gathers this seller’s listings currently visible in the market. Contact and payment are outside SoukDZ today — check the item before paying.",khadamatiTitle:"Khadamati — home services in Oran",khadamatiSub:"Our second app: craftsmen in Oran and suburbs. This is an external link to Khadamati — it opens inside Pi Browser; in Chrome you may see a “Download Pi Browser” page. Orders and payment happen there, not here in SoukDZ.",khadamatiOpen:"Open Khadamati in Pi Browser",khadamatiCopy:"Copy Khadamati link",khadamatiWarn:"⚠ pinet.com link: paste it inside Pi Browser if it does not open from here. Never pay any other link claiming to be Khadamati.",notifTitle:"Notifications",notifSub:"Coming with Pi login: alerts for a new order, a favorite price drop, and a new directory store. No notifications are active today and no notification permission is requested now.",notifBtn:"Enable notifications — coming with Pi",disputeTitle:"Support & disputes",disputeSub:"Coming with in-app Pi payment, buyer protection and published dispute rules: open a dispute, evidence, and a clear deadline before payment is released. Today there is no dispute or refund inside SoukDZ — use the report button for a listing or store, and check the item before any payment outside the app.",disputeBtn:"Open a dispute — coming with Pi",productType:"Product type",allTypes:"All",physical:"Physical item",digital:"Digital product",digitalHint:"Digital delivery, no physical shipping — delivery zones and fee are disabled.",referencePrice:"Reference price in dinars (DZD)",referencePriceHint:"This is the reference price. The approximate Pi price is calculated from it at your manual rate only — not official or live.",manualRate:"Price of 1 Pi in dinars (manual, optional)",approxPiFromRef:"≈ Approximate Pi price from the reference price at your manual rate",noManualRate:"No manual rate saved — write it here or in the converter. We have no official rate.",deliveryZones:"Delivery zones (optional)",deliveryZonesPh:"e.g. Oran, Mostaganem, Ain Temouchent",deliveryZonesHint:"Separate zones with a comma, up to 10 zones.",deliveryFee:"Delivery fee (DZD, optional)",deliveryFeeHint:"0 = free delivery. Leave empty if not set yet.",deliveryFree:"Free delivery",deliveryNotSet:"Delivery fee not set — ask the seller",deliversTo:"Delivers to",digitalDelivery:"Digital delivery — no physical shipping",sellerPledge:"Seller pledge",sellerPledgeText:"I pledge that the description, photos and price are honest, and that I will deliver as agreed. My pledge, not a SoukDZ guarantee or active buyer protection.",pledgeRequired:"Agree to the seller pledge before posting.",pledgedSeller:"🤝 Pledged seller",addToCart:"Add to cart",inCart:"In cart",cart:"Cart",cartLocal:"Saved on this device only",cartEmptyTitle:"Cart is empty",cartEmptyText:"Add products from the market. Local cart only — no order or payment inside SoukDZ today.",cartSubtotal:"Subtotal",cartDelivery:"Declared delivery fees",cartTotal:"Total",cartPiApprox:"≈ Total in Pi at your manual rate",cartCheckoutNote:"No checkout or payment inside SoukDZ today — contact each seller and check the item before paying. Delivery fees are as declared and may vary by zone.",removeFromCart:"Remove",clearCart:"Clear cart",toastCartAdded:"Added to cart 🛒",toastCartRemoved:"Removed from cart",toastCartCleared:"Cart cleared",toastCartOut:"Out of stock — cannot add to cart",sellNow:"Sell +",pageTitle:"SoukDZ International — The trust market",metaDesc:"SoukDZ International — the trust market: buy and sell in Algeria, with a verified Pi store directory and warnings about unverified stores.",language:"Language",searchAria:"Search listings",svcElectricity:"⚡ Electricity",svcPlumbing:"🔧 Plumbing",svcPainting:"🎨 Painting and decor",svcCarpentry:"🪚 Carpentry",svcCctv:"📹 CCTV",svcAc:"❄️ Air conditioning",svcBuilding:"🧱 Building and renovation",example:"Example:",wantedDescPh:"Desired condition, city, pickup time…",postTitle:"Post your listing",postSub:"Fill in the details, add a good photo, and leave your number so buyers can call or WhatsApp you.",listingTitle:"Listing title",listingTitlePh:"Example: Samsung Galaxy A54 — excellent condition",phoneWhatsapp:"Phone / WhatsApp",phoneHint:"It appears in your listing details so people can contact you.",description:"Description",descPh:"Describe the item's condition, what is included, delivery or pickup…",listingPhotos:"Listing photos",addPhotosAria:"Add photos to the listing",addPhotos:"Tap to add photos — you can choose several",publishListing:"Publish listing",publishNote:"Your listing is saved in the database and shown to visitors for 30 days. Your number does not appear in the public list — only when the listing details are opened.",mineFavsAria:"My listings and favorites",storesTitle:"Pi store directory",storesSub:"Verified stores that accept Pi — and unverified ones with a clear warning",whereSpendPi:"Where can you spend Pi?",storesIntro:"The “Verified” section contains stores we checked against a source. The “Unverified / stopped” section contains well-known names that are unconfirmed or stopped — shown only as a warning, with no direct links. No fake listings.",mapOfPiBtn:"📍 Find a store near you on Map of Pi",pinetNoteMap:"⚠ pinet.com links open inside Pi Browser — in Chrome, a “Download Pi Browser” page may appear.",copyMapOfPi:"Copy the Map of Pi link",storesMapToggle:"🗺️ SoukDZ International store map around the world",storesMapTitle:"Map of verified Pi stores",storesMapWarn:"⚠ Incomplete map: pins are only for verified stores with a known location (6 of 17 currently, city or country). The rest are global with no specific location and are listed below the map — no invented locations. Tap a pin for store details.",storesMapAria:"World map of verified Pi stores",verifiedUnverifiedAria:"Verified or unverified",verifiedTab:"✓ Verified",unverifiedTab:"⚠ Unverified / stopped",storesWarnBanner:"⚠ Warning: these names are unverified or stopped. Do not send Pi to any of them based on this directory; no direct links are provided here, for your protection.",storeSearchPh:"Store name…",country:"Country",allCountries:"All countries",resetStoreFilters:"↺ Reset store filters",allCategories:"All categories",storeCatServices:"Services",storeCatDirectory:"Store directory",storeCatShopping:"Shopping",storeCatFood:"Restaurants and cafés",storeCatElectronics:"Electronics",storeCatClothes:"Clothes",storeCatOther:"Other",storesHeading:"Stores",dismissRating:"Hide the rating prompt",dirRatingTitle:"Did the store directory help you? Rate us",dirRatingSub:"Completely optional — rate honestly from one to five stars. No reward, and no content is blocked if you do not rate.",dirRatingAria:"Rate the Pi store directory from one to five stars",suggestStore:"Suggest a store that accepts Pi",suggestStoreSub:"Reviewed before publishing. It must be a real store that actually accepts Pi.",storeName:"Store name",storeNamePh:"Example: Ennour Café",storeUrl:"Store link",city:"City",countryPh:"Algeria",cityPh:"Oran",acceptsPiConfirm:"I confirm that this store actually accepts Pi payments",shortDesc:"Short description",shortDescPh:"What does it sell? And how does it accept Pi?",sendReview:"Send for review",footerText:"SoukDZ International · The trust market — Algeria's market, from all 58 wilayas",footerPi:"Pi payment for featured listings will come with the Pi connection.",sheetAria:"Listing details",mainNavAria:"Main navigation",verifiedStoreCount:"verified stores",unverifiedStoreCount:"unverified / stopped names",verifiedAcceptsPi:"✓ Verified, accepts Pi",openStore:"Open store",pinetStoreNote:"⚠ PiNet link: it opens inside Pi Browser — it may not work in Chrome. Copy the link and paste it into Pi Browser.",noDirectLinkBefore:"No verified direct link here. To open it: Pi Browser ← Pi Apps ← search for “",noDirectLinkAfter:"” ← open it from there.",copyStoreName:"Copy store name",unverifiedStopped:"⚠ Unverified / stopped",unverifiedDefaultWarning:"Unverified — do not send Pi.",dirOf5:"out of 5",dirRealRatings:"real ratings",starOne:"star",starMany:"stars",dirThanksBefore:"Thank you! Your rating of ",dirThanksAfter:" out of 5 was saved — you can change it at any time.",dirRatedBefore:"You rated the directory ",dirRatedAfter:" out of 5 — you can change your rating.",storeErrName:"Enter a valid store name (at least two characters).",storeErrUrl:"Enter a valid link starting with https://",storeErrPi:"Confirm that the store actually accepts Pi — the directory is only for stores that accept Pi.",storeErrDesc:"Write a short description: what does it sell? And how does it accept Pi?",storeErrDup:"This store is already in the directory — no need to suggest it again.",storeErrOffline:"Could not send right now — check your connection and try later. Your suggestion has not been sent yet.",storeErrExists:"This store has already been suggested or already exists.",storeErrSend:"Could not send — try again later. Your suggestion has not been sent yet.",mapGlobalNoPin:"Global stores with no specific location (no pin):",mapLoading:"Loading the map…",mapLoadFail:"The map could not load — check your connection and tap the button again. The store list below works as usual.",mapLoadFailShort:"The map could not load — tap the button again. The store list below works as usual.",mapPinetNote:"⚠ PiNet link: it opens inside Pi Browser",mapOpenPiApps:"Open it from Pi Browser ← Pi Apps and search for the name",favAria:"Add to favorites",openListingAria:"Open listing",photoAria:"Photo",closeAria:"Close",callSeller:"Call seller",waListingMsg:"Hello, I saw your listing on SoukDZ International: ",waWantedMsg:"Hello, I saw your request on SoukDZ International: ",phoneUnavailable:"Could not show the seller's number right now — open the listing again.",ownListingReport:"This is your listing — you cannot report it.",reportReasonAria:"Report reason",reportReasonChoose:"Choose a report reason…",reportFraud:"Fraud or scam",reportProhibited:"Prohibited item",reportMisleading:"Misleading price",reportDuplicate:"Duplicate listing",reportOther:"Other reason",reported:"Reported",reportListing:"Report listing",reportConfirm:"Confirm the report? Tap again",safetyTips:"<b>Safety tips:</b> meet the seller in a public place, see the item with your own eyes before paying, and do not send money before seeing it. SoukDZ International will never ask you to pay outside the app.",photoAlt:"Listing photo",photoOne:"photo",photoMany:"photos",photoChange:"tap to change them",postErrTitle:"Enter the listing title.",postErrPrice:"Enter the price in dinars.",postErrPhone:"Enter a valid phone number so people can contact you.",trustTitle:"🛡️ Trust page — about us, rules, reports",trustOpen:"🛡️ Trust page: about us · rules · reports",trustIntro:"This page honestly says what SoukDZ International is today, and what it is not yet — so nobody makes a decision based on an illusion.",trustAboutTitle:"About us",trustAbout1:"SoukDZ International — the trust market: an Algerian buy-and-sell market covering all 58 wilayas, with a verified Pi store directory and clear warnings about unverified or stopped stores. Our brand is trust: real listings, real ratings, and no invented numbers.",trustAbout2:"Today, contact and payment happen outside SoukDZ, directly with the seller. Pi login is active on Testnet with username only, but in-app Pi payment, buyer protection, auctions and escrow are not active today, and do not send Pi based on any “coming soon” screen. Daily points and coupons are local to your device and have no monetary value.",trustRulesTitle:"The rules",trustRule1:"Real listings only: a real photo, an honest description, and a real price. No copying listings from other sites and no fake listings.",trustRule2:"No fraud, no prohibited items, no misleading prices, and no duplicate listings.",trustRule3:"Ratings come freely from the customer after a real transaction — no bought, forced, or service-for-rating reviews.",trustRule4:"The seller pledge is the seller's own commitment, not a SoukDZ guarantee or buyer protection active today.",trustRule5:"Phone numbers do not appear in the public list — only in listing details or when tapping “Contact” on a buying request.",trustRule6:"In the directory: “verified” means we checked it against a source, with the last-verified date shown. “Unverified / stopped” is a warning only, with no direct links — do not send Pi based on it.",trustReportsTitle:"Reports",trustReport1:"Suspicious listing? Open its details, choose a reason (fraud, prohibited item, misleading price, duplicate, other), then confirm with a second tap. You cannot report your own listing.",trustReport2:"A directory store no longer accepts Pi, is a scam, is closed, or its link is impersonated? Use the “Report store” button on its card and choose a reason. The report goes for review and does not delete the store automatically.",trustReport3:"A suggested new store is reviewed before publishing; it must be a real store that actually accepts Pi — no automatic publishing.",trustReport4:"Today there is no dispute or refund inside SoukDZ. Meet the seller in a public place, inspect the item with your own eyes before paying, and do not send money before seeing it. SoukDZ will never ask you to pay outside the app or for your wallet recovery phrase.",trustUpdated:"This page was last updated: 2027-01-01",chinaShipTitle:"Shipping cars from China to Algeria",chinaShipSub:"Companies found in our research on exporting and shipping cars from China to Algeria. Checked on 2027-01-01: none of them meets our “verified” standard, so all of them are listed here as warning or unverified, with no payment links and no direct links.",chinaShipBanner:"⚠ “Unverified” does not mean scammer: it means we found no sufficient independent proof — no transport register, shipment archive, or independent reviews proving the service in the real world. Do not pay based on this section.",chinaShipWarnBadge:"⚠ Warning — unverified by us",chinaShipUnverifiedBadge:"⚠ Unverified by us",chinaSinoReason:"Claims operating since 2016 and 30,000 cars, with no published Chinese USCC or licence, two different addresses and a placeholder phone number; domain created 2026-10-15. Claims 18–35 days to Africa, with no published shipping price for Algeria.",chinaQansunReason:"No published legal name, address, or registration, contact via Gmail; domain created 2026-08-29. Offers FOB only from Guangzhou/Shenzhen — sea freight is on you — with no published price or transit time for Algeria.",chinaCargrationReason:"The displayed licence belongs to an entity founded 2025-05-21, while it claims operating since 2019 and 12,400 cars a year, with inconsistent addresses; domain created 2026-07-07. Claims Shenzhen → Algiers in 22–30 days and 30% then 70% payment, with no published shipping price.",chinaPalmierReason:"No published trade register (RC) or tax number (NIF), a possible confusion between two entities with the same name, and December 2026 comments about waiting since July. No documented fraud complaint found. Claims RoRo shipping in 35 days.",chinaSeawayReason:"Claims an office at Jeddah port and a licence, with no published registry, licence number, or unit address; its 4.9 rating from 184 reviews is on its own site; domain created 2026-11-16. Mentions Algerian ports and 24–32 days for North Africa, with no published price.",chinaCheckTitle:"✅ Checklist before any payment",chinaCheck1:"The full legal name and registration number (USCC in China, or RC/NIF in Algeria) — verify it in an official registry, not in a picture the seller sends.",chinaCheck2:"The vehicle export licence in the company's name, plus the manufacturer's after-sales confirmation if the car was registered 180 days ago or less.",chinaCheck3:"A written contract: VIN, mileage, final CIF price to the arrival port, deadline, and refund terms for delay or cancellation.",chinaCheck4:"Pay by bank transfer only to the company's account under the same legal name — never cash, a personal account, or cryptocurrency.",chinaCheck5:"Independent inspection, photos, video, and the VIN before paying the balance — not ready-made advertising photos.",chinaCheck6:"Documents before the final payment: bill of lading (B/L), invoice in your name, certificate of origin, registration certificate, and a technical inspection under 3 months old.",chinaCheck7:"An Algerian customs broker confirms in writing that the car and its file are eligible before you pay — not after it arrives.",chinaCheck8:"Written marine insurance, and who bears delay, damage, and port storage fees.",chinaRulesTitle:"📋 Import rules summary for an individual",chinaRule1:"For a resident: a car under 3 years old, petrol, hybrid, or electric — no diesel — left-hand drive, one every 3 years for personal use, paid from your own foreign currency.",chinaRule2:"For trade: new cars are for approved dealers only, and used cars for resale are not in the individual lane. Do not import in someone else's name to get around the law.",chinaRule3:"Selling before 36 months means repaying the tax benefit: in full in year one, 66% in year two, 33% in year three. After that, selling is free.",chinaRule4:"Duty and tax reductions, approximately: 80% for electric, 50% for petrol/hybrid up to 1,800 cc, 20% above that — the final calculation is the customs broker's, based on CIF value and engine.",chinaRule5:"Paperwork: the Chinese exporter handles the export licence, inspection, deregistration, and bill of lading; the customs broker in Algeria handles declaration, clearance, and registration; you provide ID, proof of bank payment, and the signed contract.",chinaRule6:"Rules change: confirm with Algerian customs and the broker before any payment. This is an indicative summary, not legal or customs advice.",chinaAskEach:"📩 Ask it before any payment for: the export licence, a written contract, the final CIF price to Oran, and marine insurance — then compare between companies.",chinaShipNote:"These companies were last checked on 2027-01-01. None of them publishes shipping prices to Algeria — everything is by quote. If a company provides verifiable official proof, we will reclassify it.",priceRangeInvalid:"Minimum price must be less than or equal to maximum, with no negative numbers.",installUnavailable:"Install is unavailable here — try Chrome menu: Install app.",installDismissed:"Install dismissed — you can try again later from the browser menu.",installAccepted:"Installing SoukDZ…",sellCheckFields:"Check the highlighted fields and try again.",postErrOptionalNumbers:"Pi price, stock and delivery fee cannot be negative; at most 10 delivery zones."}
  };
  var lang = localStorage.getItem('soukdz_lang') || 'ar';
  if (!I18N[lang]) lang = 'ar';
  function t(k){ return (I18N[lang] && I18N[lang][k]) || I18N.ar[k] || k; }
  function catName(c){ return (c.names && (c.names[lang] || c.names.ar)) || c.name; }
  function wilayaName(w){ var i = WILAYAS.indexOf(w); return (lang !== 'ar' && i >= 0) ? WILAYAS_LATIN[i] : w; }
  function condName(v){ return v === "جديد" ? t('newCond') : (v === "مستعمل" ? t('used') : v); }
  function countLabel(n){ return n + " " + (n === 1 ? t('listingOne') : t('listingMany')); }
  function applyLang(){
    document.documentElement.lang = lang;
    document.documentElement.dir = (lang === 'ar') ? 'rtl' : 'ltr';
    document.title = t('pageTitle');
    var md = document.getElementById('meta-desc'); if (md) md.setAttribute('content', t('metaDesc'));
    document.querySelectorAll('[data-i18n]').forEach(function(el){ el.textContent = t(el.dataset.i18n); });
    document.querySelectorAll('[data-i18n-html]').forEach(function(el){ el.innerHTML = t(el.dataset.i18nHtml); });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(function(el){ el.placeholder = t(el.dataset.i18nPlaceholder); });
    document.querySelectorAll('[data-i18n-aria]').forEach(function(el){ el.setAttribute('aria-label', t(el.dataset.i18nAria)); });
    $("search-input").placeholder = t('searchPh');
    $("search-input").setAttribute('aria-label', t('searchAria'));
    [['w-budget-dzd','30000'],['w-budget-pi','5'],['f-price','45000'],['f-old-price','60000'],['f-price-pi','12.5'],['f-delivery-fee','500']].forEach(function(pair){ var el=$(pair[0]); if(el) el.placeholder = t('example') + ' ' + pair[1]; });
    var cd=$("conv-dzd"); if(cd) cd.placeholder = t('currency');
    buildStoreCountries();
    refreshI18nDynamic();
    $("lang-select").value = lang;
    try{ localStorage.setItem('soukdz_lang', lang); }catch(e){}
  }
  $("lang-select").addEventListener('change', function(){
    lang = this.value; $("toast").classList.remove("on"); document.querySelectorAll(".form-error.on").forEach(function(el){el.classList.remove("on");el.textContent="";}); applyLang(); renderPiLogin(); renderPiChips(); renderPoints(); renderAmbassador(); renderListings(); renderMine(); renderStores(); renderWanted(); renderConverter(); renderThemeBtn(); renderInstall(); renderCoupons(); renderCart(); updatePiApprox(); document.querySelectorAll('#dir-rating-stars .star').forEach(function(b,i){b.setAttribute('aria-label',(i+1)+' '+((i+1)===1?t('starOne'):t('starMany')));}); if(dirRatingMine){var th3=$('dir-rating-thanks'); if(!th3.hidden) th3.textContent=t('dirRatedBefore')+dirRatingMine+t('dirRatedAfter');} api('/api/directory-rating').then(showDirSummary).catch(function(){}); mapGlobalList(); if (storesMap){ storesMap.remove(); storesMap=null; if (!$('stores-map-card').hidden) initStoresMap(); } if (activeSellerKey) renderSellerShop();
  });

  var catsEl = $("cats");
  CATEGORIES.forEach(function(c){
    var b = document.createElement("button");
    b.type = "button"; b.className = "cat"; b.dataset.cat = c.id;
    b.innerHTML = '<span class="ic"><span class="emoji" aria-hidden="true">'+c.emoji+'</span></span><span class="cat-name">' + esc(catName(c)) + '</span>';
    b.addEventListener("click", function(){
      activeCategory = (activeCategory === c.id) ? "all" : c.id;
      renderCats(); renderListings();
      if (activeCategory !== "all") $("listings").scrollIntoView({behavior:"smooth", block:"start"});
    });
    catsEl.appendChild(b);
  });

  var SEED_STORES=[
    {name:"خدماتي Khadamati",desc:"خدمات منزلية في وهران: كهرباء، سباكة، دهان، نجارة وغيرها — الدفع بـ Pi على مرحلتين.",category:"خدمات",country:"DZ",countryName:"الجزائر",city:"وهران",url:"https://khadamati9428.pinet.com",verified:true,lastVerified:"2027-01-01",lat:35.6969,lng:-0.6331,geoLevel:"مدينة: وهران"},
    {name:"Map of Pi",desc:"خريطة عالمية للمتاجر المحلية التي تقبل Pi — فائز هاكاثون Pi Commerce 2024.",category:"دليل متاجر",country:"GLOBAL",countryName:"عالمي",city:"",url:"https://mapofpi.pinet.com",verified:true,lastVerified:"2027-01-01"},
    {name:"PyNook",desc:"سوق عالمي يساعد الروّاد على إيجاد تجار يقبلون Pi — فائز هاكاثون Pi Commerce 2024.",category:"دليل متاجر",country:"GLOBAL",countryName:"عالمي",city:"",url:"https://pynook7269.pinet.com",verified:true,lastVerified:"2027-01-01"},
    {name:"GPM GlobalPiMarket",desc:"سوق عالمي للبيع والشراء بـ Pi مع حماية مشتري وضمان — تحقق من البائع قبل الدفع.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"https://globalpimarket.com/pgm",verified:true,lastVerified:"2027-01-01"},
    {name:"Piketplace (Pi Marketplace)",desc:"سوق عالمي للبيع والشراء والتوصيل بـ Pi فقط — وصيف هاكاثون Pi Q1 2023.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"https://piketplace.com/",verified:true,lastVerified:"2027-01-01"},
    {name:"Daabia Mall",desc:"سوق إلكتروني متعدد البائعين للسلع والخدمات بـ Pi — تطبيق Mainnet في نظام Pi البيئي، مقره غانا.",category:"تسوق",country:"GH",countryName:"غانا",city:"",url:"https://daabiamall.com/",verified:true,lastVerified:"2027-01-01",lat:7.9465,lng:-1.0232,geoLevel:"دولة: غانا"},
    {name:"Watugot",desc:"سوق محلي بين الأفراد لبيع وشراء السلع والخدمات القريبة بـ Pi.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"https://watugot.org/",verified:true,lastVerified:"2027-01-01"},
    {name:"Starmax",desc:"شبكة متاجر مشاركة تقبل Pi مع مكافآت ولاء — وصيف هاكاثون Pi 2025، اكتشف المتاجر وادفع بـ Pi.",category:"دليل متاجر",country:"GLOBAL",countryName:"عالمي",city:"",url:"https://starmax6101.pinet.com/",verified:true,lastVerified:"2027-01-01"},
    {name:"Topup Pi",desc:"شحن هواتف وبطاقات هدايا وeSIM بـ Pi — متجر رقمي Mainnet، تسليم فوري.",category:"خدمات",country:"RO",countryName:"رومانيا",city:"",url:"https://www.topuppi.com/",verified:true,lastVerified:"2027-01-01",lat:45.9432,lng:24.9668,geoLevel:"دولة: رومانيا"},
    {name:"Servers Pi Hosting",desc:"استضافة VPS واستضافة مشتركة تُدفع بـ Pi عبر Pi SDK.",category:"خدمات",country:"GLOBAL",countryName:"عالمي",city:"",url:"https://www.serverspi.com/",verified:true,lastVerified:"2027-01-01"},
    {name:"Zynmart",desc:"سوق إلكتروني متعدد البائعين على Pi Mainnet مع ضمان تسليم — جديد، تحقق من البائع والسعر قبل الدفع.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"https://zynmart3401.pinet.com",verified:true,lastVerified:"2027-01-01"},
    // Pi Directory screenshots 2027-01-01 (M=Mainnet) + live checks:
    {name:"KaPioneeR",desc:"سوق متعدد البائعين وخدمات بـ Pi من الفلبين — Mainnet في دليل Pi، والموقع حيّ عند الفحص.",category:"تسوق",country:"PH",countryName:"الفلبين",city:"",url:"https://kapioneer.com",verified:true,lastVerified:"2027-01-01",lat:12.8797,lng:121.7740,geoLevel:"دولة: الفلبين"},
    {name:"boostr.",desc:"شحن هواتف وبطاقات هدايا وeSIM وفواتير بـ Pi — Mainnet في دليل Pi، والموقع حيّ عند الفحص.",category:"خدمات",country:"GLOBAL",countryName:"عالمي",city:"",url:"https://boostr.space",verified:true,lastVerified:"2027-01-01"},
    {name:"BSMonPi",desc:"سوق سلع وخدمات هندي بـ Pi — Mainnet في دليل Pi 2027-01-01، افتحه من Pi Browser.",category:"تسوق",country:"IN",countryName:"الهند",city:"",url:"",verified:true,lastVerified:"2027-01-01",lat:20.5937,lng:78.9629,geoLevel:"دولة: الهند"},
    {name:"1pi Mall",desc:"مول سلع تُشترى بـ Pi — Mainnet في دليل Pi 2027-01-01، افتحه من Pi Browser (لا رابط مباشر موثّق عندنا).",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:true,lastVerified:"2027-01-01"},
    {name:"MyFestMap",desc:"خريطة أعمال محلية تتعامل بـ Pi — Mainnet في دليل Pi 2027-01-01، افتحه من Pi Browser.",category:"دليل متاجر",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:true,lastVerified:"2027-01-01"},
    {name:"Indo Digitalpi Indonesia",desc:"سوق إندونيسي للسلع والخدمات بـ Pi — Mainnet في دليل Pi 2027-01-01، افتحه من Pi Browser.",category:"تسوق",country:"ID",countryName:"إندونيسيا",city:"",url:"",verified:true,lastVerified:"2027-01-01",lat:-0.7893,lng:113.9213,geoLevel:"دولة: إندونيسيا"},
    // Unverified / stopped (checked 2027-01-01): warning only, NO direct links.
    {name:"PiChain Mall",desc:"كان سوقًا للبيع والشراء بـ Pi.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"متوقف: أوقف التطوير سنة 2025 بسبب تكاليف الخوادم — لا تعتمد عليه ولا ترسل Pi."},
    {name:"PiBarter Mall",desc:"كان سوق مقايضة بـ Pi.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"متوقف وخطير: أوقف التطوير سنة 2025 وموقعه مصنّف عالي الخطورة — لا رابط مباشر هنا حمايةً لك."},
    {name:"Workforce Pool",desc:"منصة عمل حر وخدمات، ليست متجر سلع.",category:"خدمات",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"ليس متجرًا: منصة عمل حر، ومعروضة للبيع منذ نوفمبر 2025."},
    {name:"YouPi",desc:"اسم ظهر في أدلة Pi القديمة.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير موثّق: أدلة قديمة من فترة Testnet بلا نشاط حيّ مؤكد."},
    {name:"Pailot",desc:"خدمة لوجستيات وتوصيل مرتبطة بـ Pi.",category:"خدمات",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"ليس متجرًا: لوجستيات توصيل، وحالته Testnet لا Mainnet."},
    {name:"PiGoods",desc:"اسم متداول في قوائم مجتمعية.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير موثّق: لا أثر مؤكد لمتجر Pi يعمل بهذا الاسم."},
    {name:"SEVN",desc:"سوق عالمي لبيع وشراء السلع الحقيقية بـ Pi.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير مفتوح رسميًا بعد: قيد مراجعة Pi Mainnet، والمنتجات الحالية عيّنات تجريبية لا تُشترى — انتظر الافتتاح الرسمي."},
    {name:"Salla Shop",desc:"مول وخدمات يومية بـ Pi، منتجات ومتاجر ظاهرة.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير موثّق عندنا: رصيد داخلي وبيع عملة خاصة قبل الإدراج، ومحفظة Mainnet غير مؤكدة — لا تودع Pi قبل التحقق."},
    {name:"AfriPiMall",desc:"سوق أفريقي متعدد البائعين للسلع بـ Pi.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير موثّق: يسعّر بـ GCV ‏(314159 دولارًا لـ Pi) وهو سعر غير رسمي — تحقق من السعر الحقيقي قبل أي دفع."},
    {name:"Zypto",desc:"خدمات دفع فواتير وبطاقات هدايا وشحن بـ Pi حسب ادعائه.",category:"خدمات",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير موثّق عندنا: ادعاءات متضاربة عن توفر Pi وانتظار تحقق KYB — لا تستورد محفظتك قبل التأكد الرسمي."},
    {name:"Pitogo Travel",desc:"حجز سفر وفنادق وسيارات بـ Pi حسب ادعائه.",category:"خدمات",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير موثّق عندنا: يصف نفسه تطبيق Mainnet غير موثّق قيد التحقق، وفيه نظام كسب Pi اجتماعي — تحقق قبل أي دفع."},
    {name:"IPM Marketplace",desc:"سوق هندي للسلع بـ Pi.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير مفتوح بـ Pi حقيقي: موقعه يقول Beta على Testnet ومنتجات تجريبية بـ Test Pi فقط — انتظر Mainnet."},
    {name:"FCN Mart",desc:"سوق إندونيسي متعدد البائعين على Mainnet.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير موثّق: يسعّر بـ GCV غير الرسمي وتطبيق غير موثّق من Pi — تحقق من السعر والبائع قبل أي دفع."},
    {name:"168pi Shopping Mall",desc:"مول تسوق صيني بـ Pi ظهر في هاكاثون Pi.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير موثّق بعد: لا رابط مباشر موثّق عندنا — بانتظار رابطه من Pi Browser."},
    {name:"EasyGoods",desc:"تطبيق تجارة محلية، تنويه شرفي هاكاثون Pi Commerce 2024.",category:"دليل متاجر",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير موثّق: لا أثر حيّ مؤكد بعد 2024 ولا رابط موثّق عندنا."},
    {name:"City for Pi",desc:"تطبيق تجارة محلية، تنويه شرفي هاكاثون Pi Commerce 2024.",category:"دليل متاجر",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير موثّق: لا أثر حيّ مؤكد بعد 2024 ولا رابط موثّق عندنا."},
    {name:"Jara Mart",desc:"سوق إندونيسي قيد البناء لـ Pi.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير مكتمل: مستودعه من نوفمبر 2026 ويقول النسخة الكاملة قريبًا — انتظر الإطلاق."},
    {name:"GEEKSAN",desc:"اسم سوق صيني ظهر في قوائم هاكاثون Pi.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"غير موثّق: لا أثر مؤكد لمتجر يعمل ولا رابط موثّق عندنا."},
    {name:"GCV SHOPPING MALL",desc:"مول ظهر في دليل Pi بشارة T.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"Testnet فقط (شارة T في دليل Pi 2027-01-01) ويسعّر بـ GCV غير الرسمي — لا Pi حقيقي هنا."},
    {name:"BenzConnet",desc:"سوق فاخر مزعوم ظهر في دليل Pi بشارة T.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"Testnet فقط (شارة T) — لا Pi حقيقي، تحقق قبل أي تعامل."},
    {name:"E-marketpi",desc:"سوق رقمي ظهر في دليل Pi بشارة T.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"Testnet فقط (شارة T) — لا Pi حقيقي هنا بعد."},
    {name:"CTF marketplace",desc:"سوق عقارات ومساحات ظهر في دليل Pi بشارة T.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"Testnet فقط (شارة T) — لا Pi حقيقي هنا بعد."},
    {name:"local store",desc:"عروض محلية ظهرت في دليل Pi بشارة T.",category:"دليل متاجر",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"Testnet فقط (شارة T) — لا Pi حقيقي هنا بعد."},
    {name:"تطبيقات علامات مقلّدة (Testnet)",desc:"أسماء مثل SAMSUNG وTOYOTA وBENTLEY وPORSCHE وشركات طيران وبنوك ظهرت في دليل Pi بشارة T.",category:"تسوق",country:"GLOBAL",countryName:"عالمي",city:"",url:"",verified:false,warning:"ليست العلامات الحقيقية: تطبيقات Testnet تنتحل أسماء شركات عالمية — لا ترسل Pi ولا بياناتك."}
  ];
  var stores=SEED_STORES.slice();
  var storesTab="verified";
  function isPinet(u){ try{ return /(^|\.)pinet\.com$/i.test(new URL(u).hostname); }catch(e){ return false; } }
  function copyText(t,msg){
    if(navigator.clipboard&&navigator.clipboard.writeText)
      navigator.clipboard.writeText(t).then(function(){toast(msg);},function(){toast(t);});
    else toast(t);
  }
  document.addEventListener("click",function(e){
    var cu=e.target.closest("[data-copy-url]"), cn=e.target.closest("[data-copy-name]");
    if(cu) copyText(cu.dataset.copyUrl,t('toastCopyUrlPi'));
    if(cn) copyText(cn.dataset.copyName,t('toastCopyStoreName'));
  });

  /* Directory content is ours (not user-authored): translate known stores in FR/EN.
     Unknown/new stores keep their authored text. Canonical names stay for reports/copy. */
  var STORE_I18N = {"خدماتي Khadamati": {"name": {"fr": "Khadamati — services à domicile", "en": "Khadamati — home services"}, "desc": {"fr": "Services à domicile à Oran : électricité, plomberie, peinture, menuiserie et plus — paiement en Pi en deux étapes.", "en": "Home services in Oran: electricity, plumbing, painting, carpentry and more — Pi payment in two stages."}}, "Map of Pi": {"desc": {"fr": "Carte mondiale des boutiques locales qui acceptent Pi — lauréat du hackathon Pi Commerce 2024.", "en": "World map of local stores that accept Pi — Pi Commerce Hackathon 2024 winner."}}, "PyNook": {"desc": {"fr": "Marché mondial aidant les Pionniers à trouver des commerçants qui acceptent Pi — lauréat du hackathon Pi Commerce 2024.", "en": "Global marketplace helping Pioneers find merchants who accept Pi — Pi Commerce Hackathon 2024 winner."}}, "GPM GlobalPiMarket": {"desc": {"fr": "Marché mondial d'achat et de vente en Pi avec protection de l'acheteur — vérifiez le vendeur avant de payer.", "en": "Global Pi buy-and-sell marketplace with buyer protection — verify the seller before paying."}}, "Piketplace (Pi Marketplace)": {"desc": {"fr": "Marché mondial d'achat, de vente et de livraison en Pi uniquement — finaliste du hackathon Pi T1 2023.", "en": "Global marketplace for buying, selling and delivery in Pi only — Pi Q1 2023 Hackathon runner-up."}}, "Daabia Mall": {"desc": {"fr": "Marché en ligne multi-vendeurs de biens et services en Pi — application Mainnet de l'écosystème Pi, basée au Ghana.", "en": "Multi-seller online marketplace for goods and services in Pi — Pi ecosystem Mainnet app based in Ghana."}}, "Watugot": {"desc": {"fr": "Marché local entre particuliers pour acheter et vendre des biens et services proches en Pi.", "en": "Local peer-to-peer marketplace to buy and sell nearby goods and services in Pi."}}, "Starmax": {"desc": {"fr": "Réseau de boutiques participantes acceptant Pi avec récompenses de fidélité — finaliste du hackathon Pi 2025 ; découvrez les boutiques et payez en Pi.", "en": "Network of participating stores accepting Pi with loyalty rewards — Pi Hackathon 2025 runner-up; discover stores and pay in Pi."}}, "Topup Pi": {"desc": {"fr": "Recharges téléphoniques, cartes cadeaux et eSIM en Pi — boutique numérique Mainnet, livraison immédiate.", "en": "Phone top-ups, gift cards and eSIM in Pi — Mainnet digital store, instant delivery."}}, "Servers Pi Hosting": {"desc": {"fr": "Hébergement VPS et mutualisé payable en Pi via le Pi SDK.", "en": "VPS and shared hosting paid in Pi through the Pi SDK."}}, "Zynmart": {"desc": {"fr": "Marché en ligne multi-vendeurs sur Pi Mainnet avec garantie de livraison — nouveau, vérifiez le vendeur et le prix avant de payer.", "en": "Multi-seller online marketplace on Pi Mainnet with delivery guarantee — new, verify seller and price before paying."}}, "KaPioneeR": {"desc": {"fr": "Marché multi-vendeurs et services en Pi depuis les Philippines — Mainnet dans l'annuaire Pi, site en ligne lors de la vérification.", "en": "Multi-seller marketplace and services in Pi from the Philippines — Mainnet in the Pi directory, site live when checked."}}, "boostr.": {"desc": {"fr": "Recharges téléphoniques, cartes cadeaux, eSIM et factures en Pi — Mainnet dans l'annuaire Pi, site en ligne lors de la vérification.", "en": "Phone top-ups, gift cards, eSIM and bills in Pi — Mainnet in the Pi directory, site live when checked."}}, "BSMonPi": {"desc": {"fr": "Marché indien de biens et services en Pi — Mainnet dans l'annuaire Pi le 2027-01-01, ouvrez-le depuis Pi Browser.", "en": "Indian goods and services marketplace in Pi — Mainnet in the Pi directory on 2027-01-01, open it from Pi Browser."}}, "1pi Mall": {"desc": {"fr": "Centre commercial de biens achetables en Pi — Mainnet dans l'annuaire Pi le 2027-01-01, ouvrez-le depuis Pi Browser (aucun lien direct vérifié chez nous).", "en": "Mall of goods bought with Pi — Mainnet in the Pi directory on 2027-01-01, open it from Pi Browser (no verified direct link here)."}}, "MyFestMap": {"desc": {"fr": "Carte d'entreprises locales traitant en Pi — Mainnet dans l'annuaire Pi le 2027-01-01, ouvrez-la depuis Pi Browser.", "en": "Map of local businesses dealing in Pi — Mainnet in the Pi directory on 2027-01-01, open it from Pi Browser."}}, "Indo Digitalpi Indonesia": {"desc": {"fr": "Marché indonésien de biens et services en Pi — Mainnet dans l'annuaire Pi le 2027-01-01, ouvrez-le depuis Pi Browser.", "en": "Indonesian goods and services marketplace in Pi — Mainnet in the Pi directory on 2027-01-01, open it from Pi Browser."}}, "PiChain Mall": {"desc": {"fr": "Était un marché d'achat et de vente en Pi.", "en": "Was a Pi buy-and-sell marketplace."}, "warning": {"fr": "Arrêté : développement stoppé en 2025 à cause des coûts de serveurs — ne vous y fiez pas et n'envoyez pas de Pi.", "en": "Stopped: development ended in 2025 due to server costs — do not rely on it and do not send Pi."}}, "PiBarter Mall": {"desc": {"fr": "Était un marché de troc en Pi.", "en": "Was a Pi barter marketplace."}, "warning": {"fr": "Arrêté et dangereux : développement stoppé en 2025 et site classé à haut risque — aucun lien direct ici, pour votre protection.", "en": "Stopped and dangerous: development ended in 2025 and its site is classified high-risk — no direct link here, for your protection."}}, "Workforce Pool": {"desc": {"fr": "Plateforme de travail indépendant et de services, pas une boutique de biens.", "en": "Freelance work and services platform, not a goods store."}, "warning": {"fr": "Ce n'est pas une boutique : plateforme de travail indépendant, mise en vente depuis novembre 2025.", "en": "Not a store: a freelance platform, listed for sale since November 2025."}}, "YouPi": {"desc": {"fr": "Nom apparu dans d'anciens annuaires Pi.", "en": "A name that appeared in old Pi directories."}, "warning": {"fr": "Non vérifié : anciens annuaires de l'époque Testnet, sans activité en ligne confirmée.", "en": "Unverified: old Testnet-era directories with no confirmed live activity."}}, "Pailot": {"desc": {"fr": "Service de logistique et de livraison lié à Pi.", "en": "Logistics and delivery service linked to Pi."}, "warning": {"fr": "Ce n'est pas une boutique : logistique de livraison, statut Testnet et non Mainnet.", "en": "Not a store: delivery logistics, Testnet status not Mainnet."}}, "PiGoods": {"desc": {"fr": "Nom circulant dans des listes communautaires.", "en": "A name circulating in community lists."}, "warning": {"fr": "Non vérifié : aucune trace confirmée d'une boutique Pi en activité sous ce nom.", "en": "Unverified: no confirmed trace of a working Pi store under this name."}}, "SEVN": {"desc": {"fr": "Marché mondial d'achat et de vente de biens réels en Pi.", "en": "Global marketplace for buying and selling real goods in Pi."}, "warning": {"fr": "Pas encore officiellement ouvert : en examen Pi Mainnet, produits actuels en échantillons non achetables — attendez l'ouverture officielle.", "en": "Not officially open yet: under Pi Mainnet review, current products are samples that cannot be bought — wait for the official opening."}}, "Salla Shop": {"desc": {"fr": "Centre commercial et services quotidiens en Pi, produits et boutiques visibles.", "en": "Mall and daily services in Pi, with visible products and stores."}, "warning": {"fr": "Non vérifié chez nous : solde interne et vente d'une monnaie privée avant cotation, portefeuille Mainnet non confirmé — ne déposez pas de Pi avant vérification.", "en": "Unverified here: internal balance and a private coin sold before listing, Mainnet wallet unconfirmed — do not deposit Pi before verifying."}}, "AfriPiMall": {"desc": {"fr": "Marché africain multi-vendeurs de biens en Pi.", "en": "African multi-seller goods marketplace in Pi."}, "warning": {"fr": "Non vérifié : prix en GCV (314159 dollars pour 1 Pi), un prix non officiel — vérifiez le prix réel avant tout paiement.", "en": "Unverified: prices in GCV (314159 dollars per Pi), an unofficial price — check the real price before any payment."}}, "Zypto": {"desc": {"fr": "Paiement de factures, cartes cadeaux et recharges en Pi selon ses affirmations.", "en": "Bill payment, gift cards and top-ups in Pi according to its claims."}, "warning": {"fr": "Non vérifié chez nous : affirmations contradictoires sur la disponibilité de Pi et vérification KYB en attente — n'importez pas votre portefeuille avant confirmation officielle.", "en": "Unverified here: conflicting claims about Pi availability and pending KYB verification — do not import your wallet before official confirmation."}}, "Pitogo Travel": {"desc": {"fr": "Réservation de voyages, hôtels et voitures en Pi selon ses affirmations.", "en": "Travel, hotel and car booking in Pi according to its claims."}, "warning": {"fr": "Non vérifié chez nous : se décrit comme application Mainnet non vérifiée en cours de contrôle, avec un système social de gains en Pi — vérifiez avant tout paiement.", "en": "Unverified here: describes itself as an unverified Mainnet app under review, with a social Pi-earning system — verify before any payment."}}, "IPM Marketplace": {"desc": {"fr": "Marché indien de biens en Pi.", "en": "Indian goods marketplace in Pi."}, "warning": {"fr": "Pas ouvert en Pi réel : son site dit Beta sur Testnet, produits d'essai en Test Pi uniquement — attendez Mainnet.", "en": "Not open with real Pi: its site says Testnet beta, trial products in Test Pi only — wait for Mainnet."}}, "FCN Mart": {"desc": {"fr": "Marché indonésien multi-vendeurs sur Mainnet.", "en": "Indonesian multi-seller marketplace on Mainnet."}, "warning": {"fr": "Non vérifié : prix en GCV non officiel et application non vérifiée par Pi — vérifiez le prix et le vendeur avant tout paiement.", "en": "Unverified: unofficial GCV pricing and an app not verified by Pi — check price and seller before any payment."}}, "168pi Shopping Mall": {"desc": {"fr": "Centre commercial chinois en Pi apparu dans un hackathon Pi.", "en": "Chinese Pi shopping mall that appeared in a Pi hackathon."}, "warning": {"fr": "Pas encore vérifié : aucun lien direct vérifié chez nous — en attente de son lien depuis Pi Browser.", "en": "Not verified yet: no verified direct link here — waiting for its Pi Browser link."}}, "EasyGoods": {"desc": {"fr": "Application de commerce local, mention honorable au hackathon Pi Commerce 2024.", "en": "Local commerce app, honorable mention at the Pi Commerce Hackathon 2024."}, "warning": {"fr": "Non vérifié : aucune trace en ligne confirmée après 2024 et aucun lien vérifié chez nous.", "en": "Unverified: no confirmed live trace after 2024 and no verified link here."}}, "City for Pi": {"desc": {"fr": "Application de commerce local, mention honorable au hackathon Pi Commerce 2024.", "en": "Local commerce app, honorable mention at the Pi Commerce Hackathon 2024."}, "warning": {"fr": "Non vérifié : aucune trace en ligne confirmée après 2024 et aucun lien vérifié chez nous.", "en": "Unverified: no confirmed live trace after 2024 and no verified link here."}}, "Jara Mart": {"desc": {"fr": "Marché indonésien en construction pour Pi.", "en": "Indonesian marketplace under construction for Pi."}, "warning": {"fr": "Incomplet : son dépôt date de novembre 2026 et annonce la version complète bientôt — attendez le lancement.", "en": "Incomplete: its repository is from November 2026 and says the full version is coming soon — wait for launch."}}, "GEEKSAN": {"desc": {"fr": "Nom de marché chinois apparu dans des listes de hackathons Pi.", "en": "Chinese marketplace name that appeared in Pi hackathon lists."}, "warning": {"fr": "Non vérifié : aucune trace confirmée d'une boutique en activité et aucun lien vérifié chez nous.", "en": "Unverified: no confirmed trace of a working store and no verified link here."}}, "GCV SHOPPING MALL": {"desc": {"fr": "Centre commercial apparu dans l'annuaire Pi avec le badge T.", "en": "Mall that appeared in the Pi directory with a T badge."}, "warning": {"fr": "Testnet uniquement (badge T dans l'annuaire Pi le 2027-01-01) et prix en GCV non officiel — pas de Pi réel ici.", "en": "Testnet only (T badge in the Pi directory on 2027-01-01) and unofficial GCV pricing — no real Pi here."}}, "BenzConnet": {"desc": {"fr": "Marché de luxe présumé apparu dans l'annuaire Pi avec le badge T.", "en": "Alleged luxury marketplace that appeared in the Pi directory with a T badge."}, "warning": {"fr": "Testnet uniquement (badge T) — pas de Pi réel, vérifiez avant tout échange.", "en": "Testnet only (T badge) — no real Pi, verify before any dealing."}}, "E-marketpi": {"desc": {"fr": "Marché numérique apparu dans l'annuaire Pi avec le badge T.", "en": "Digital marketplace that appeared in the Pi directory with a T badge."}, "warning": {"fr": "Testnet uniquement (badge T) — pas de Pi réel ici pour le moment.", "en": "Testnet only (T badge) — no real Pi here yet."}}, "CTF marketplace": {"desc": {"fr": "Marché immobilier et d'espaces apparu dans l'annuaire Pi avec le badge T.", "en": "Property and spaces marketplace that appeared in the Pi directory with a T badge."}, "warning": {"fr": "Testnet uniquement (badge T) — pas de Pi réel ici pour le moment.", "en": "Testnet only (T badge) — no real Pi here yet."}}, "local store": {"desc": {"fr": "Offres locales apparues dans l'annuaire Pi avec le badge T.", "en": "Local offers that appeared in the Pi directory with a T badge."}, "warning": {"fr": "Testnet uniquement (badge T) — pas de Pi réel ici pour le moment.", "en": "Testnet only (T badge) — no real Pi here yet."}}, "تطبيقات علامات مقلّدة (Testnet)": {"name": {"fr": "Applications imitant des marques (Testnet)", "en": "Brand-impersonation apps (Testnet)"}, "desc": {"fr": "Des noms comme SAMSUNG, TOYOTA, BENTLEY, PORSCHE, des compagnies aériennes et des banques, apparus dans l'annuaire Pi avec le badge T.", "en": "Names such as SAMSUNG, TOYOTA, BENTLEY, PORSCHE, airlines and banks that appeared in the Pi directory with a T badge."}, "warning": {"fr": "Ce ne sont pas les vraies marques : applications Testnet usurpant des noms d'entreprises mondiales — n'envoyez ni Pi ni vos données.", "en": "These are not the real brands: Testnet apps impersonating global company names — do not send Pi or your data."}}};
  var STORE_CAT_KEYS = {"خدمات":"storeCatServices","دليل متاجر":"storeCatDirectory","تسوق":"storeCatShopping","مطاعم ومقاهي":"storeCatFood","إلكترونيك":"storeCatElectronics","ملابس":"storeCatClothes","أخرى":"storeCatOther"};
  var COUNTRY_NAMES = {DZ:{fr:"Algérie",en:"Algeria"},GLOBAL:{fr:"Mondial",en:"Global"},GH:{fr:"Ghana",en:"Ghana"},RO:{fr:"Roumanie",en:"Romania"},PH:{fr:"Philippines",en:"Philippines"},IN:{fr:"Inde",en:"India"},ID:{fr:"Indonésie",en:"Indonesia"}};
  var PLACE_NAMES = {"وهران":{fr:"Oran",en:"Oran"},"الجزائر":{fr:"Algérie",en:"Algeria"},"غانا":{fr:"Ghana",en:"Ghana"},"رومانيا":{fr:"Roumanie",en:"Romania"},"الفلبين":{fr:"Philippines",en:"Philippines"},"الهند":{fr:"Inde",en:"India"},"إندونيسيا":{fr:"Indonésie",en:"Indonesia"},"عالمي":{fr:"Mondial",en:"Global"}};
  function storeTr(x){ return (lang !== 'ar' && STORE_I18N[x.name]) ? STORE_I18N[x.name] : null; }
  function storeName(x){ var tr=storeTr(x); return (tr && tr.name && tr.name[lang]) || x.name; }
  function storeDesc(x){ var tr=storeTr(x); return (tr && tr.desc && tr.desc[lang]) || x.desc || ""; }
  function storeWarning(x){ var tr=storeTr(x); return (tr && tr.warning && tr.warning[lang]) || x.warning || ""; }
  function storeCatName(c){ return STORE_CAT_KEYS[c] ? t(STORE_CAT_KEYS[c]) : c; }
  function storeCountryName(x){
    if (lang === 'ar') return x.countryName || x.country || "";
    if (x.country && COUNTRY_NAMES[x.country]) return COUNTRY_NAMES[x.country][lang];
    if (PLACE_NAMES[x.countryName]) return PLACE_NAMES[x.countryName][lang];
    return x.countryName || x.country || "";
  }
  function placeName(v){ return (lang !== 'ar' && PLACE_NAMES[v]) ? PLACE_NAMES[v][lang] : v; }
  function geoLevelName(v){
    if (!v || lang === 'ar') return v || "";
    var m = String(v).match(/^(مدينة|دولة):\s*(.+)$/);
    if (!m) return placeName(v);
    return (m[1] === "مدينة" ? (lang === 'fr' ? "Ville : " : "City: ") : (lang === 'fr' ? "Pays : " : "Country: ")) + placeName(m[2]);
  }
  function buildStoreCountries(){
    var sel=$("store-country"), cur=sel.value, seen={};
    sel.innerHTML='<option value="">'+esc(t('allCountries'))+'</option>';
    stores.forEach(function(x){
      if(!x.country||seen[x.country])return; seen[x.country]=1;
      var o=document.createElement("option"); o.value=x.country;
      o.textContent=storeCountryName(x); sel.appendChild(o);
    });
    sel.value=seen[cur]?cur:"";
  }
  /* Load both sections from API (section=verified + section=unverified); seed is offline fallback only. */
  var storesApiLive = false;
  function loadStores(){
    return Promise.all([
      api('/api/stores?section=verified'),
      api('/api/stores?section=unverified')
    ]).then(function(r){
      storesApiLive = true;
      var all=(r[0].stores||[]).concat(r[1].stores||[]);
      if(all.length){ stores=all; buildStoreCountries(); renderStores(); mapGlobalList(); }
    }).catch(function(){/* keep seed fallback, no fake claim */});
  }
  var reportedStores = {};
  try { reportedStores = JSON.parse(localStorage.getItem('soukdz_store_reports')||'{}'); } catch(e){ reportedStores = {}; }
  function renderStores(){
    var q=$("store-q").value.trim(), co=$("store-country").value, ca=$("store-cat").value;
    var wantVerified=(storesTab==="verified");
    $("tab-stores-verified").classList.toggle("active",wantVerified);
    $("tab-stores-unverified").classList.toggle("active",!wantVerified);
    $("stores-warn-banner").hidden=wantVerified;
    var ql=q.toLowerCase(); var list=stores.filter(function(x){var hay=(x.name+" "+storeName(x)+" "+(x.desc||"")+" "+storeDesc(x)+" "+(x.warning||"")+" "+storeWarning(x)+" "+storeCatName(x.category)).toLowerCase(); return(!!x.verified===wantVerified)&&(!q||hay.indexOf(ql)>-1)&&(!co||x.country===co)&&(!ca||x.category===ca);});
    $("stores-note").textContent=list.length?(list.length+" "+(wantVerified?t('verifiedStoreCount'):t('unverifiedStoreCount'))):"";
    $("stores").innerHTML=list.length?list.map(function(x){
      if(x.verified){
        return '<article class="store-card"><h4><span class="store-name" dir="auto">'+esc(storeName(x))+'</span><span class="verified">'+esc(t('verifiedAcceptsPi'))+'</span></h4>'
        +'<p>'+esc(storeDesc(x))+'</p><div class="meta">'+esc(storeCountryName(x))+(x.city?" · "+esc(placeName(x.city)):"")+" · "+esc(storeCatName(x.category))+'</div>'
        +lastVerifiedHtml(x)
        +(x.url
          ? '<div class="store-actions"><a class="btn btn-primary" style="padding:11px 22px" target="_blank" rel="noopener" href="'+esc(x.url)+'">'+esc(t('openStore'))+'</a>'
            +'<button type="button" class="btn btn-copy" data-copy-url="'+esc(x.url)+'">'+esc(t('copyLink'))+'</button></div>'
            +(isPinet(x.url)?'<p class="pinet-note">'+esc(t('pinetStoreNote'))+'</p>':'')
          : '<div class="warn-reason" style="background:rgba(16,185,129,.1);border-color:var(--line2);color:var(--emerald3)">'+esc(t('noDirectLinkBefore'))+esc(x.name)+esc(t('noDirectLinkAfter'))+'</div>'
            +'<div class="store-actions" style="margin-top:10px"><button type="button" class="btn btn-copy" data-copy-name="'+esc(x.name)+'">'+esc(t('copyStoreName'))+'</button></div>')
        +storeReportHtml(x)+'</article>';
      }
      return '<article class="store-card warn"><h4><span class="store-name" dir="auto">'+esc(storeName(x))+'</span><span class="unverified-badge">'+esc(t('unverifiedStopped'))+'</span></h4>'
      +'<p>'+esc(storeDesc(x))+'</p><div class="meta">'+esc(storeCountryName(x))+(x.city?" · "+esc(placeName(x.city)):"")+" · "+esc(storeCatName(x.category))+'</div>'
      +'<div class="warn-reason">⚠ '+esc(storeWarning(x)||t('unverifiedDefaultWarning'))+'</div>'+storeReportHtml(x)+'</article>';
    }).join(""):'<div class="empty"><h4>'+esc(t('emptyStoresTitle'))+'</h4><p>'+esc(wantVerified?t('emptyStoresVerifiedText'):t('emptyStoresUnverifiedText'))+'</p></div>';
  }
  /* Optional directory rating: shown only after using the directory (browsing/opening a store).
     Voluntary 1-5 stars, dismissible, never gates content, no reward. Average only from real ratings. */
  var dirRatingMine=parseInt(localStorage.getItem('soukdz_dir_rating')||'0',10)||0;
  var dirRatingDismissed=localStorage.getItem('soukdz_dir_rating_dismissed')==='1';
  function paintDirStars(n){
    var btns=$("dir-rating-stars").querySelectorAll(".star");
    btns.forEach(function(b,i){b.classList.toggle("on",i<n);b.setAttribute("aria-checked",i+1===dirRatingMine?"true":"false");});
  }
  function showDirSummary(d){
    var el=$("dir-rating-summary");
    if(d&&d.count>0&&d.average!=null){el.textContent="★ "+d.average+" "+t('dirOf5')+" · "+d.count+" "+t('dirRealRatings');el.hidden=false;}
    else{el.hidden=true;el.textContent="";}
  }
  var dirRatingUses=0, dirRatingTimer=null;
  function maybeShowDirRating(meaningful){
    if(dirRatingDismissed&&!dirRatingMine)return;
    dirRatingUses++;
    if(!meaningful&&dirRatingUses<2)return;
    if(dirRatingTimer)clearTimeout(dirRatingTimer);
    dirRatingTimer=setTimeout(function(){
      if($("view-stores").classList.contains("on"))$("dir-rating").hidden=false;
    },1200);
  }
  (function buildDirStars(){
    var box=$("dir-rating-stars");
    for(var i=1;i<=5;i++){(function(n){
      var b=document.createElement("button");b.type="button";b.className="star";b.textContent="★";
      b.setAttribute("role","radio");b.setAttribute("aria-label",n+" "+(n===1?t('starOne'):t('starMany')));
      b.addEventListener("mouseenter",function(){paintDirStars(n);});
      b.addEventListener("mouseleave",function(){paintDirStars(dirRatingMine);});
      b.addEventListener("click",function(){
        api('/api/directory-rating',{method:'POST',body:JSON.stringify({stars:n})}).then(function(d){
          dirRatingMine=n;try{localStorage.setItem('soukdz_dir_rating',String(n));}catch(e){}
          paintDirStars(n);showDirSummary(d);
          var th=$("dir-rating-thanks");th.textContent=t('dirThanksBefore')+n+t('dirThanksAfter');th.hidden=false;
        }).catch(function(){paintDirStars(dirRatingMine);toast(t('toastRatingFail'));});
      });
      box.appendChild(b);
    })(i);}
    paintDirStars(dirRatingMine);
    if(dirRatingMine){var th2=$("dir-rating-thanks");th2.textContent=t('dirRatedBefore')+dirRatingMine+t('dirRatedAfter');th2.hidden=false;}
    api('/api/directory-rating').then(function(d){
      showDirSummary(d);
      if(d&&d.mine){dirRatingMine=d.mine;paintDirStars(d.mine);}
    }).catch(function(){/* no DB yet: no fake average shown */});
  })();
  $("dir-rating-dismiss").addEventListener("click",function(){
    dirRatingDismissed=true; if(dirRatingTimer)clearTimeout(dirRatingTimer);try{localStorage.setItem('soukdz_dir_rating_dismissed','1');}catch(e){}
    $("dir-rating").hidden=true;
  });
  $("stores").addEventListener("click",function(e){if(e.target.closest("a"))maybeShowDirRating(true);});
  $("tab-stores-verified").addEventListener("click",function(){storesTab="verified";renderStores();maybeShowDirRating();});
  $("tab-stores-unverified").addEventListener("click",function(){storesTab="unverified";renderStores();maybeShowDirRating();});
  ["store-q","store-country","store-cat"].forEach(function(id){$(id).addEventListener("input",function(){renderStores();maybeShowDirRating();});$(id).addEventListener("change",function(){renderStores();maybeShowDirRating();});});
  $("reset-store-filters").addEventListener("click",function(){
    $("store-q").value=""; $("store-country").value=""; $("store-cat").value="";
    storesTab="verified"; renderStores(); toast(t('toastResetStoreFilters'));
  });
  $("store-form").addEventListener("submit",function(e){
    e.preventDefault();
    var form=this;
    var name=$("s-name").value.trim(),url=$("s-url").value.trim(),desc=$("s-desc").value.trim(),err=$("store-error");
    function fail(m){err.textContent=m;err.classList.add("on");}
    if(name.length<2||name.length>80) return fail(t('storeErrName'));
    if(!/^https:\/\/[^\s]+\.[^\s]+$/.test(url)||url.length>300) return fail(t('storeErrUrl'));
    if(!$("s-accepts-pi").checked) return fail(t('storeErrPi'));
    if(desc.length<10) return fail(t('storeErrDesc'));
    var norm=function(v){return String(v||"").trim().toLowerCase().replace(/\/$/,"");};
    var dup=stores.some(function(x){return norm(x.name)===norm(name)||(x.url&&norm(x.url)===norm(url));});
    if(dup) return fail(t('storeErrDup'));
    err.classList.remove("on");
    var payload={name:name,url:url,desc:desc,category:$("s-cat").value,countryName:$("s-country").value.trim()||"الجزائر",city:$("s-city").value.trim(),acceptsPi:true};
    if(!apiLive) return fail(t('storeErrOffline'));
    api('/api/stores',{method:'POST',body:JSON.stringify(payload)})
      .then(function(){ form.reset(); $("s-cat").value="أخرى"; toast(t('toastStoreSuggested')); completeMission('suggest'); })
      .catch(function(ex){
        if(String(ex&&ex.message)==="409") fail(t('storeErrExists'));
        else fail(t('storeErrSend'));
      });
  });
  /* Own world map: Leaflet + OpenStreetMap, lazy-loaded only when opened (weak phones).
     Pins only for verified stores with known city/country coords; global ones listed honestly. */
  var storesMap=null, storesMapLoading=false;
  function mapGlobalList(){
    var noPin=stores.filter(function(x){return x.verified&&!(typeof x.lat==="number"&&typeof x.lng==="number");});
    $("stores-map-global").innerHTML=noPin.length?("<b>"+esc(t('mapGlobalNoPin'))+"</b> "+noPin.map(function(x){return esc(storeName(x));}).join(" · ")):"";
  }
  function initStoresMap(){
    if(storesMap){setTimeout(function(){storesMap.invalidateSize();},60);return;}
    if(storesMapLoading)return; storesMapLoading=true;
    $("stores-map").innerHTML='<p style="padding:16px;color:#4b665c;font-weight:800">'+esc(t('mapLoading'))+'</p>';
    /* Two CDNs: if unpkg is slow/blocked (weak connection, Pi Browser), fall back to jsDelivr. */
    var cdns=["https://unpkg.com/leaflet@1.9.4/dist/","https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/"];
    (function loadLeaflet(i){
      if(i>=cdns.length){storesMapLoading=false;$("stores-map").innerHTML='<p style="padding:16px;color:#4b665c;font-weight:800">'+esc(t('mapLoadFail'))+'</p>';mapGlobalList();return;}
      var css=document.createElement("link");css.rel="stylesheet";css.href=cdns[i]+"leaflet.css";css.integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";css.crossOrigin="anonymous";document.head.appendChild(css);
      var js=document.createElement("script");js.src=cdns[i]+"leaflet.js";js.integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";js.crossOrigin="anonymous";
      js.onload=function(){
        if(typeof L==="undefined"){loadLeaflet(i+1);return;}
        try{ buildStoresMap(); }
        catch(e){ storesMap=null; storesMapLoading=false;
          $("stores-map").innerHTML='<p style="padding:16px;color:#4b665c;font-weight:800">'+esc(t('mapLoadFailShort'))+'</p>';mapGlobalList(); }
      };
      js.onerror=function(){loadLeaflet(i+1);};
      document.head.appendChild(js);
    })(0);
  }
  function buildStoresMap(){
      storesMapLoading=false;
      $("stores-map").innerHTML="";
      storesMap=L.map("stores-map",{scrollWheelZoom:false,zoomControl:false}).setView([22,10],2); L.control.zoom({position:"bottomright"}).addTo(storesMap);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:18,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(storesMap);
      var pts=[];
      stores.filter(function(x){return x.verified&&typeof x.lat==="number"&&typeof x.lng==="number";}).forEach(function(x){
        pts.push([x.lat,x.lng]);
        L.marker([x.lat,x.lng]).addTo(storesMap).bindPopup(
          '<span dir="auto"><b class="store-name">'+esc(storeName(x))+"</b> "+esc(t('verifiedAcceptsPi'))+"<br>"+esc(storeDesc(x))+"<br><b>"+esc(geoLevelName(x.geoLevel)||storeCountryName(x))+"</b> · "+esc(storeCatName(x.category))
          +(x.url?'<br><a href="'+esc(x.url)+'" target="_blank" rel="noopener">'+esc(t('openStore'))+'</a>'+(isPinet(x.url)?'<br>'+esc(t('mapPinetNote')):''):'<br>'+esc(t('mapOpenPiApps')))+'</span>',{maxWidth:260,autoPanPadding:[24,24],keepInView:true});
      });
      if(pts.length>1)storesMap.fitBounds(pts,{padding:[30,30]});
      setTimeout(function(){if(storesMap)storesMap.invalidateSize();},80);
      mapGlobalList(); maybeShowDirRating();
  }
  $("stores-map-toggle").addEventListener("click",function(){
    var card=$("stores-map-card"), open=card.hidden;
    card.hidden=!open; this.setAttribute("aria-expanded",open?"true":"false");
    if(open)initStoresMap();
  });
  buildStoreCountries();
  renderStores();
  loadStores();
  function refreshI18nDynamic(){
    /* category tiles + post-form category options */
    document.querySelectorAll("#cats .cat").forEach(function(tile){
      var c = catById(tile.dataset.cat), label = tile.querySelector(".cat-name");
      if (label) label.textContent = catName(c);
    });
    var fc = $("f-category");
    if (fc) Array.prototype.forEach.call(fc.options, function(o){ o.textContent = catName(catById(o.value)); });
    var wc = $("w-category");
    if (wc) Array.prototype.forEach.call(wc.options, function(o){ o.textContent = catName(catById(o.value)); });
    /* wilaya selects: keep canonical Arabic values, translate display names */
    [["filter-wilaya", true], ["f-wilaya", false], ["ambassador-wilaya", false], ["w-wilaya", false]].forEach(function(pair){
      var sel = $(pair[0]); if (!sel) return;
      Array.prototype.forEach.call(sel.options, function(o){
        if (o.value === "all") o.textContent = t('allWilayas');
        else { var i = WILAYAS.indexOf(o.value); o.textContent = (i+1 < 10 ? "0" : "") + (i+1) + " · " + wilayaName(o.value); }
      });
    });
  }
  function renderCats(){

    var tiles = catsEl.querySelectorAll(".cat");
    for (var i=0;i<tiles.length;i++)
      tiles[i].classList.toggle("active", tiles[i].dataset.cat === activeCategory);
  }

  function fillWilayas(sel, allLabel){
    if (allLabel){
      var o = document.createElement("option"); o.value = "all"; o.textContent = allLabel; sel.appendChild(o);
    }
    WILAYAS.forEach(function(w, i){
      var opt = document.createElement("option");
      opt.value = w;
      opt.textContent = (i+1 < 10 ? "0" : "") + (i+1) + " · " + wilayaName(w);
      sel.appendChild(opt);
    });
  }
  fillWilayas($("filter-wilaya"), t('allWilayas'));
  fillWilayas($("f-wilaya"), null);
  $("f-wilaya").value = "وهران";
  fillWilayas($("ambassador-wilaya"), null);
  $("ambassador-wilaya").value = "وهران";
  CATEGORIES.forEach(function(c){
    var opt = document.createElement("option");
    opt.value = c.id; opt.textContent = catName(c);
    $("f-category").appendChild(opt);
  });
  $("f-category").value = "other"; /* default category: أخرى */
  fillWilayas($("w-wilaya"), null);
  $("w-wilaya").value = "وهران";
  CATEGORIES.forEach(function(c){
    var opt = document.createElement("option");
    opt.value = c.id; opt.textContent = catName(c);
    $("w-category").appendChild(opt);
  });
  $("w-category").value = "other";

  function normAr(x){ return String(x||'').toLowerCase().replace(/[\u064B-\u0652]/g,'').replace(/ة/g,'ه').replace(/[إأآ]/g,'ا').replace(/ى/g,'ي').trim(); }
  function stockBadgeHtml(l){
    var stock = (l.stock == null ? 1 : Number(l.stock));
    if (stock <= 0) return '<span class="stock-badge out">'+esc(t('outStock'))+'</span>';
    if (stock === 1) return '<span class="stock-badge low">🔥 '+esc(t('lastOne'))+' — '+esc(t('leftOnly'))+' 1 '+esc(t('only'))+'</span>';
    if (stock <= 5) return '<span class="stock-badge low">🔥 '+esc(t('leftOnly'))+' '+stock+' '+esc(t('only'))+'</span>';
    return '<span class="stock-badge">'+esc(t('inStock'))+' ×'+stock+'</span>';
  }
  function sellerHtml(l){
    var verified = !!(l.seller || l.sellerVerified);
    var badge = verified
      ? '<span class="seller-badge">'+esc(t('verifiedSeller'))+(l.seller ? ' · @'+esc(l.seller) : '')+'</span>'
      : '<span class="seller-badge unverified">'+esc(t('unverifiedSeller'))+'</span>';
    var stars = (l.sellerRating != null && Number(l.sellerRatingCount) > 0)
      ? '<span class="seller-stars">★ '+Number(l.sellerRating).toFixed(1)+' ('+Number(l.sellerRatingCount)+')</span>'
      : '<span class="seller-stars none">'+esc(t('noRatingYet'))+'</span>';
    var key = sellerKeyOf(l);
    var shopBtn = key ? '<button type="button" class="seller-shop-btn" data-seller-shop="'+esc(key)+'">🏪 '+esc(t('sellerShop'))+'</button>' : '';
    return '<div class="seller-line">'+badge+stars+shopBtn+'</div>';
  }
  function priceDropHtml(l){
    var was = Number(favPrices[l.id]);
    if (!favorites[l.id] || !(was > Number(l.price))) return '';
    return '<div class="price-drop">📉 '+esc(t('priceDrop'))+': '+esc(t('was'))+' <span dir="ltr">'+fmtPrice(was)+'</span> '+esc(t('currency'))+' ← '+esc(t('now'))+' <span dir="ltr">'+fmtPrice(l.price)+'</span> '+esc(t('currency'))+'</div>';
  }
  var priceDropToasted = {};
  function checkPriceDrops(){
    listings.forEach(function(l){
      if (favorites[l.id] && favPrices[l.id] == null){ favPrices[l.id] = Number(l.price); saveFavPrices(); }
      var was = Number(favPrices[l.id]);
      if (favorites[l.id] && was > Number(l.price) && !priceDropToasted[l.id]){
        priceDropToasted[l.id] = true;
        toast('📉 '+t('priceDrop')+': '+l.title+' — '+fmtPrice(was)+' ← '+fmtPrice(l.price)+' '+t('currency'));
      }
    });
  }
  /* Offers: discount only when a real old price above current price was declared. */
  function discountPct(l){
    var oldP = Number(l.oldPrice), cur = Number(l.price);
    if (!(oldP > cur) || !(cur > 0)) return 0;
    return Math.round((1 - cur / oldP) * 100);
  }
  function discountBadgeHtml(l){
    var pct = discountPct(l);
    return pct > 0 ? '<span class="discount-badge">🏷️ '+esc(t('offer'))+' -'+pct+'%</span>' : '';
  }
  function oldPriceHtml(l){
    return discountPct(l) > 0 ? '<span class="old-price" dir="ltr">'+fmtPrice(l.oldPrice)+'</span>' : '';
  }
  /* Reference DZD price -> approximate Pi at the user's MANUAL rate only.
     manualRate() is defined with the converter below (function declaration). */
  function refPiApprox(l){
    var r = manualRate();
    if (!r || !(Number(l.price) > 0)) return null;
    return Math.round((Number(l.price) / r.rate) * 1000000) / 1000000;
  }
  function deliveryHtml(l){
    if (l.isDigital) return '<div class="delivery-meta">💾 '+esc(t('digitalDelivery'))+'</div>';
    var zones = (l.deliveryZones && l.deliveryZones.length) ? esc(t('deliversTo'))+': '+l.deliveryZones.map(esc).join(lang === 'ar' ? '، ' : ', ') : '';
    var fee = (l.deliveryFee == null) ? esc(t('deliveryNotSet'))
      : (Number(l.deliveryFee) === 0 ? '🚚 '+esc(t('deliveryFree'))
      : '🚚 '+esc(t('deliveryFee'))+': <span dir="ltr">'+fmtPrice(l.deliveryFee)+'</span> '+esc(t('currency')));
    return '<div class="delivery-meta">'+fee+(zones ? '<br>📍 '+zones : '')+'</div>';
  }
  /* Local cart only: snapshot on this device, no order/payment in SoukDZ today. */
  function loadCart(){
    try { var c = JSON.parse(localStorage.getItem('soukdz_cart')||'[]');
      return Array.isArray(c) ? c.filter(function(x){ return x && x.id != null && x.qty > 0; }) : []; } catch(e){ return []; }
  }
  function saveCart(list){ try{ localStorage.setItem('soukdz_cart', JSON.stringify(list.slice(0,50))); }catch(e){} }
  function cartCount(){ return loadCart().reduce(function(n,x){ return n + x.qty; }, 0); }
  function addToCart(l){
    if ((l.stock == null ? 1 : Number(l.stock)) <= 0){ toast(t('toastCartOut')); return; }
    var list = loadCart(), item = null;
    list.forEach(function(x){ if (String(x.id) === String(l.id)) item = x; });
    var cap = (l.stock == null ? 99 : Math.max(1, Number(l.stock)));
    if (item) item.qty = Math.min(cap, item.qty + 1);
    else list.push({id:l.id,title:l.title,price:Number(l.price),pricePi:l.pricePi||null,wilaya:l.wilaya,
      isDigital:!!l.isDigital,deliveryFee:(l.deliveryFee==null?null:Number(l.deliveryFee)),stock:cap,qty:1});
    saveCart(list); renderCart(); toast(t('toastCartAdded'));
  }
  function renderCart(){
    var count = $("cart-count"); if (count) count.textContent = cartCount();
    var box = $("cart-list"), totals = $("cart-totals"); if (!box || !totals) return;
    var list = loadCart();
    if (!list.length){
      box.innerHTML = '<div class="empty"><div class="ic"><svg><use href="#i-basket"/></svg></div><h4>'+esc(t('cartEmptyTitle'))+'</h4><p>'+esc(t('cartEmptyText'))+'</p></div>';
      totals.innerHTML = ''; return;
    }
    box.innerHTML = list.map(function(x){
      return '<div class="cart-item"><h4>'+esc(x.title)+(x.isDigital ? ' <span class="digital-badge">💾 '+esc(t('digital'))+'</span>' : '')+'</h4>'
        + '<div class="meta"><span class="wilaya-badge">📍 '+esc(wilayaName(x.wilaya))+'</span> <span dir="ltr">'+fmtPrice(x.price)+'</span> '+esc(t('currency'))+'</div>'
        + '<div class="cart-row"><button type="button" class="qty-btn" data-cart-dec="'+esc(x.id)+'" aria-label="-">−</button><b>'+x.qty+'</b>'
        + '<button type="button" class="qty-btn" data-cart-inc="'+esc(x.id)+'" aria-label="+">+</button>'
        + '<span dir="ltr">'+fmtPrice(x.price * x.qty)+'</span> '+esc(t('currency'))
        + '<button type="button" class="btn btn-report" data-cart-del="'+esc(x.id)+'">'+esc(t('removeFromCart'))+'</button></div></div>';
    }).join('');
    var subtotal = list.reduce(function(n,x){ return n + x.price * x.qty; }, 0);
    var delivery = list.reduce(function(n,x){ return n + (x.isDigital || x.deliveryFee == null ? 0 : x.deliveryFee); }, 0);
    var total = subtotal + delivery, r = manualRate();
    totals.innerHTML = '<div class="cart-totals">'
      + esc(t('cartSubtotal'))+': <span dir="ltr">'+fmtPrice(subtotal)+'</span> '+esc(t('currency'))+'<br>'
      + esc(t('cartDelivery'))+': <span dir="ltr">'+fmtPrice(delivery)+'</span> '+esc(t('currency'))+'<br>'
      + esc(t('cartTotal'))+': <span dir="ltr">'+fmtPrice(total)+'</span> '+esc(t('currency'))
      + (r ? '<br>'+esc(t('cartPiApprox'))+': <span dir="ltr">π '+fmtNum(total / r.rate)+' Pi</span>' : '')
      + '<p style="color:var(--muted);line-height:1.8">⚠ '+esc(t('cartCheckoutNote'))+'</p>'
      + '<button type="button" class="btn btn-report" id="cart-clear">'+esc(t('clearCart'))+'</button></div>';
    box.querySelectorAll("[data-cart-inc]").forEach(function(btn){ btn.addEventListener("click", function(){
      var l2 = loadCart(); l2.forEach(function(x){ if (String(x.id)===btn.dataset.cartInc) x.qty = Math.min(x.stock||99, x.qty+1); });
      saveCart(l2); renderCart(); }); });
    box.querySelectorAll("[data-cart-dec]").forEach(function(btn){ btn.addEventListener("click", function(){
      var l2 = loadCart().map(function(x){ if (String(x.id)===btn.dataset.cartDec) x.qty -= 1; return x; }).filter(function(x){ return x.qty > 0; });
      saveCart(l2); renderCart(); }); });
    box.querySelectorAll("[data-cart-del]").forEach(function(btn){ btn.addEventListener("click", function(){
      saveCart(loadCart().filter(function(x){ return String(x.id) !== btn.dataset.cartDel; }));
      renderCart(); toast(t('toastCartRemoved')); }); });
    var clear = $("cart-clear");
    if (clear) clear.addEventListener("click", function(){ saveCart([]); renderCart(); toast(t('toastCartCleared')); });
  }
  /* Under-X-Pi filter chips (pricePi must exist and be <= chip value). */
  var PI_CHIPS = [1, 5, 10, 50, 100];
  function renderPiChips(){
    var box = $("pi-chips"); if (!box) return;
    box.innerHTML = '<span class="pi-chips-label">π '+esc(t('piChipsLabel'))+'</span>'
      + '<button type="button" class="pi-chip-btn'+(activePiMax === null ? ' active' : '')+'" data-pi-max="">'+esc(t('piAll'))+'</button>'
      + PI_CHIPS.map(function(v){
          return '<button type="button" class="pi-chip-btn'+(activePiMax === v ? ' active' : '')+'" data-pi-max="'+v+'" aria-pressed="'+(activePiMax === v)+'">≤ '+v+' Pi</button>';
        }).join('');
    box.querySelectorAll("[data-pi-max]").forEach(function(btn){
      btn.addEventListener("click", function(){
        var v = btn.dataset.piMax === "" ? null : Number(btn.dataset.piMax);
        activePiMax = (activePiMax === v) ? null : v;
        renderPiChips(); renderListings();
      });
    });
  }
  /* Daily points: local only, no monetary/Pi value, once per calendar day. */
  function todayKey(){ var d = new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  function loadPoints(){
    try { var p = JSON.parse(localStorage.getItem('soukdz_points')||'{}');
      var m = (p.missions && p.missions.date === todayKey() && p.missions.done) ? p.missions.done : {};
      return { total: Math.max(0, parseInt(p.total,10)||0), lastClaim: p.lastClaim || null,
               missions: { date: todayKey(), done: m } };
    } catch(e){ return { total: 0, lastClaim: null, missions: { date: todayKey(), done: {} } }; }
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
    var list = $("missions-list"), prog = $("missions-progress");
    if (!list || !prog) return;
    var done = loadPoints().missions.done, count = 0;
    list.innerHTML = DAILY_MISSIONS.map(function(m){
      var isDone = !!done[m.id]; if (isDone) count++;
      return '<li class="mission'+(isDone ? ' done' : '')+'" data-mission="'+m.id+'">'
        + '<span class="mission-ic" aria-hidden="true">'+m.icon+'</span>'
        + '<span class="mission-name">'+esc(t(m.key))+'</span>'
        + '<span class="mission-pts">+'+m.points+'</span>'
        + '<span class="mission-state">'+esc(t(isDone ? 'missionDone' : 'missionTodo'))+'</span></li>';
    }).join('');
    prog.textContent = t('missionsProgress') + ': ' + count + '/' + DAILY_MISSIONS.length;
  }
  function completeMission(id){
    var m = DAILY_MISSIONS.filter(function(x){ return x.id === id; })[0];
    if (!m) return;
    var p = loadPoints();
    if (p.missions.done[id]) return; /* once per day, no farming */
    p.missions.done[id] = true; p.total += m.points;
    savePoints(p); renderPoints();
    setTimeout(function(){ toast(t('toastMissionDone').replace('{n}', m.points)); }, 1400); /* after the action's own toast */
  }
  function renderPoints(){
    var p = loadPoints(), btn = $("claim-points");
    if ($("stat-points")) $("stat-points").textContent = p.total;
    if (btn){
      var claimed = p.lastClaim === todayKey();
      btn.disabled = claimed;
      btn.textContent = claimed ? t('pointsClaimed') : t('claimPoints');
    }
    renderMissions();
  }
  /* Wilaya ambassador: honest placeholder, interest saved on device only. */
  function renderAmbassador(){
    var sel = $("ambassador-wilaya"), status = $("ambassador-status");
    if (!sel || !status) return;
    var saved = null;
    try { saved = JSON.parse(localStorage.getItem('soukdz_ambassador_interest')||'null'); } catch(e){}
    if (saved && saved.wilaya){
      sel.value = saved.wilaya;
      status.textContent = '📍 ' + t('ambassadorSaved') + ' ' + wilayaName(saved.wilaya) + ' ' + t('ambassadorNotSent');
    } else status.textContent = '';
  }
  function listingUrl(l){ return location.origin + location.pathname + '#listing=' + encodeURIComponent(l.id); }
  function openFromHash(){
    var m = /#listing=([^&]+)/.exec(location.hash || '');
    if (m) { openDetail(decodeURIComponent(m[1])); return; }
    var sm = /#seller=([^&]+)/.exec(location.hash || '');
    if (sm) openSellerShop(decodeURIComponent(sm[1]));
  }
  /* Seller shop pages: group currently loaded listings by opaque sellerKey
     (server hash of seller id; never the raw id/phone). Local fallback:
     mine -> 'me', Pi username -> 'pi:name'. */
  function sellerKeyOf(l){
    if (l.sellerKey) return String(l.sellerKey);
    if (l.mine) return 'me';
    if (l.seller) return 'pi:' + l.seller;
    return null;
  }
  var activeSellerKey = null, sellerQuery = "";
  function sellerListings(key){ return listings.filter(function(l){ return sellerKeyOf(l) === key; }); }
  function sellerName(items){
    var l = items[0] || {};
    if (l.mine) return t('myShop');
    if (l.seller) return '@' + l.seller;
    return t('soukSeller');
  }
  function renderSellerShop(){
    var box = $("seller-shop"); if (!box || !activeSellerKey) return;
    var items = sellerListings(activeSellerKey);
    var q = normAr(sellerQuery);
    var shown = items.filter(function(l){
      if (!q) return true;
      var c = catById(l.category);
      return normAr(l.title + " " + l.desc + " " + c.names.ar + " " + c.names.fr + " " + c.names.en + " " + l.wilaya + " " + wilayaName(l.wilaya)).indexOf(q) !== -1;
    });
    var wilayas = {}, cats = {};
    items.forEach(function(l){ wilayas[l.wilaya] = 1; cats[l.category] = 1; });
    var name = sellerName(items);
    var initial = esc((name.replace(/^@/, '').charAt(0) || 'π').toUpperCase());
    box.innerHTML =
      '<section class="shop-head"><div class="shop-avatar" aria-hidden="true">' + initial + '</div>'
      + '<h3>🏪 ' + esc(name) + '</h3>'
      + (items[0] ? sellerHtml(items[0]) : '')
      + '<p>' + esc(t('shopNote')) + '</p>'
      + '<div class="shop-stats">'
      +   '<div class="stat"><b>' + items.length + '</b><span>' + esc(t('sellerListings')) + '</span></div>'
      +   '<div class="stat"><b>' + Object.keys(wilayas).length + '</b><span>' + esc(t('sellerWilayas')) + '</span></div>'
      +   '<div class="stat"><b>' + Object.keys(cats).length + '</b><span>' + esc(t('sellerCats')) + '</span></div>'
      + '</div></section>'
      + '<div class="shop-search"><input id="seller-search" type="text" autocomplete="off" placeholder="' + esc(t('shopSearchPh')) + '" aria-label="' + esc(t('shopSearchPh')) + '" value="' + esc(sellerQuery) + '"></div>'
      + '<div id="seller-listings">'
      + (shown.length ? '<div class="grid">' + shown.map(cardHtml).join("") + '</div>'
                      : emptyHtml(t('shopEmptyTitle'), t('shopEmptyText')))
      + '</div>';
    var inp = $("seller-search");
    inp.addEventListener("input", function(){
      sellerQuery = this.value;
      var pos = this.selectionStart;
      renderSellerShop();
      var again = $("seller-search"); again.focus();
      try { again.setSelectionRange(pos, pos); } catch(e){}
    });
    bindCards(box);
  }
  function openSellerShop(key){
    if (!key) return;
    activeSellerKey = key; sellerQuery = "";
    closeDetail();
    renderSellerShop();
    showView("seller");
  }
  function cardHtml(l){
    var c = catById(l.category);
    var cardPhotos = safePhotos(l);
    var photo = cardPhotos.length
      ? '<img src="'+esc(cardPhotos[0])+'" alt="'+esc(l.title)+'">'
      : '<svg><use href="#'+c.icon+'"/></svg>';
    var price = '<span dir="ltr">' + fmtPrice(l.price) + '</span> <small>' + esc(t('currency')) + (l.negotiable ? " · " + esc(t('negotiable')) : "") + '</small>';
    var stockBadge = stockBadgeHtml(l);
    var boostBadge = l.featured ? '<span class="boost-badge">🚀 Boost</span>' : '';
    var approxPi = (!l.pricePi) ? refPiApprox(l) : null;
    var piPrice = l.pricePi ? '<div class="price-pi" dir="ltr">π ' + esc(l.pricePi) + ' Pi</div>'
      : (approxPi ? '<div class="price-pi" dir="ltr">≈ π ' + esc(approxPi) + ' Pi</div><div class="meta">'+esc(t('approxPiFromRef'))+'</div>' : '');
    var totalPhotos = l.photoCount || (l.photos ? l.photos.length : 0);
    var photoCount = (totalPhotos > 1) ? '<span class="photo-count">📷 ' + totalPhotos + '</span>' : '';
    return '<article class="card">'
      + '<div class="badges">'+boostBadge+discountBadgeHtml(l)+stockBadge+(l.isDigital?'<span class="digital-badge">💾 '+esc(t('digital'))+'</span>':'')+(l.sellerPledge?'<span class="pledge-badge">'+esc(t('pledgedSeller'))+'</span>':'')+'</div>' + photoCount
      + '<button type="button" class="fav-btn'+(favorites[l.id] ? ' on' : '')+'" data-fav="'+l.id+'" aria-label="'+esc(t('favAria'))+'" aria-pressed="'+(!!favorites[l.id])+'"><svg><use href="#i-heart"/></svg></button>'
      + '<button type="button" class="photo" data-open="'+l.id+'" aria-label="'+esc(t('openListingAria'))+'">'+photo+'</button>'
      + '<div class="body">'
      +   '<div class="price">'+price+oldPriceHtml(l)+'</div>' + piPrice
      +   '<button type="button" class="title" data-open="'+l.id+'">'+esc(l.title)+'</button>'
      +   '<div class="meta"><span class="wilaya-badge">📍 '+esc(wilayaName(l.wilaya))+(l.city?' · '+esc(l.city):'')+'</span><span class="cond-badge'+(l.condition === "مستعمل" ? ' used' : '')+'">'+esc(condName(l.condition))+'</span><span>'+esc(catName(c))+'</span></div>'
      +   deliveryHtml(l)
      +   sellerHtml(l) + priceDropHtml(l)
      +   '<div class="meta">📞 '+(l.phoneMasked ? esc(l.phoneMasked) : esc(t('phoneInDetails')))+'</div>'
      +   '<div class="actions"><button type="button" class="btn btn-call" data-open="'+l.id+'">'+esc(t('details'))+'</button><button type="button" class="btn btn-primary" data-add-cart="'+l.id+'">🛒 '+esc(t('addToCart'))+'</button>' + (l.mine && !l.featured ? '<button type="button" class="btn btn-boost" data-boost="'+l.id+'">🚀 Boost</button>' : '') + '</div>'
      +   (l.mine ? '<button type="button" class="btn-del" data-del="'+l.id+'">'+esc(t('deleteListing'))+'</button>' : '')
      + '</div></article>';
  }
  function emptyHtml(title, text){
    return '<div class="empty"><div class="ic"><svg><use href="#i-basket"/></svg></div>'
      + '<h4>'+esc(title)+'</h4><p>'+esc(text)+'</p>'
      + '<button type="button" class="btn btn-primary" data-goto-post>'+esc(t('postYourListing'))+'</button></div>';
  }
  function toggleFav(id){
    var adding = !favorites[id];
    var target = listings.filter(function(x){ return String(x.id) === String(id); })[0];
    if (adding){ favorites[id] = true; if (target) favPrices[id] = Number(target.price); }
    else { delete favorites[id]; delete favPrices[id]; }
    saveFavPrices();
    try{ localStorage.setItem('soukdz_favs', JSON.stringify(favorites)); }catch(e){}
    toast(adding ? t('toastFavAdded') : t('toastFavRemoved'));
    if (adding) completeMission('favorite');
    if (apiLive) api('/api/favorites', {method: adding?'POST':'DELETE', body: JSON.stringify({listingId:id})}).catch(function(){});
    renderListings(); renderMine();
  }
  function bindCards(container){
    container.querySelectorAll("[data-fav]").forEach(function(el){
      el.addEventListener("click", function(){ toggleFav(el.dataset.fav); });
    });
    container.querySelectorAll("[data-open]").forEach(function(el){
      el.addEventListener("click", function(){ openDetail(el.dataset.open); });
    });
    container.querySelectorAll("[data-seller-shop]").forEach(function(el){
      el.addEventListener("click", function(){ openSellerShop(el.dataset.sellerShop); });
    });
    container.querySelectorAll("[data-add-cart]").forEach(function(el){
      el.addEventListener("click", function(){
        var target = listings.filter(function(x){ return String(x.id) === el.dataset.addCart; })[0];
        if (target) addToCart(target);
      });
    });
    container.querySelectorAll("[data-boost]").forEach(function(el){
      el.addEventListener("click", function(){ toast(t('boostSoon')); });
    });
    container.querySelectorAll("[data-goto-post]").forEach(function(el){
      el.addEventListener("click", function(){ showView("post"); });
    });
    container.querySelectorAll("[data-del]").forEach(function(el){
      el.addEventListener("click", function(){
        if (el.dataset.armed){
          var delId = el.dataset.del;
          var target = listings.filter(function(l){ return String(l.id) === delId; })[0];
          var title = target ? target.title : "";
          var done = function(){
            listings = listings.filter(function(l){ return String(l.id) !== delId; });
            delete favorites[delId]; delete favPrices[delId]; saveFavPrices();
            mineTab = "mine"; showView("mine"); renderListings(); renderMine();
            var tab = $("tab-mine"); tab.classList.add("flash");
            setTimeout(function(){ tab.classList.remove("flash"); }, 1800);
            toast(t('toastDeleted') + title);
          };
          if (apiLive) api('/api/listings/'+encodeURIComponent(delId), {method:'DELETE'})
            .then(done).catch(function(){ toast(t('toastDeleteFail')); });
          else done();
        } else {
          el.dataset.armed = "1"; el.textContent = t('confirmDelete');
          el.classList.add("confirm");
          setTimeout(function(){ if (el.isConnected){ delete el.dataset.armed; el.textContent = t('deleteListing'); el.classList.remove("confirm"); } }, 3500);
        }
      });
    });
  }

  function filtered(){
    var q = normAr($("search-input").value);
    var w = $("filter-wilaya").value;
    var sort = $("filter-sort").value;
    var min = parseFloat($("filter-min").value), max = parseFloat($("filter-max").value);
    var out = listings.filter(function(l){
      if (activeCategory !== "all" && l.category !== activeCategory) return false;
      if (w !== "all" && l.wilaya !== w) return false;
      if (!isNaN(min) && l.price < min) return false;
      if (!isNaN(max) && l.price > max) return false;
      if (activePiMax !== null && !(l.pricePi != null && Number(l.pricePi) <= activePiMax)) return false;
      var typeF = $("filter-type") ? $("filter-type").value : "all";
      if (typeF === "digital" && !l.isDigital) return false;
      if (typeF === "physical" && l.isDigital) return false;
      var cc = catById(l.category);
      if (q && normAr(l.title + " " + l.desc + " " + cc.names.ar + " " + cc.names.fr + " " + cc.names.en + " " + l.wilaya + " " + wilayaName(l.wilaya)).indexOf(q) === -1) return false;
      return true;
    });
    if (sort === "cheap") out.sort(function(a,b){ return a.price - b.price; });
    else if (sort === "expensive") out.sort(function(a,b){ return b.price - a.price; });
    else out.sort(function(a,b){ return b.id - a.id; });
    return out;
  }

  function renderListings(){
    var box = $("listings");
    var minEl=$("filter-min"),maxEl=$("filter-max"),minV=parseFloat(minEl.value),maxV=parseFloat(maxEl.value);
    var priceInvalid=(minEl.value&&(!isFinite(minV)||minV<0))||(maxEl.value&&(!isFinite(maxV)||maxV<0))||(minEl.value&&maxEl.value&&minV>maxV);
    [minEl,maxEl].forEach(function(el){el.classList.toggle("field-invalid",!!priceInvalid);el.setAttribute("aria-invalid",priceInvalid?"true":"false");});
    var perr=$("price-filter-error"); if(perr){perr.hidden=!priceInvalid;perr.textContent=priceInvalid?t('priceRangeInvalid'):"";}
    var items = priceInvalid ? [] : filtered();
    var filtering = activeCategory !== "all" || $("filter-wilaya").value !== "all" || $("search-input").value.trim()
      || $("filter-min").value || $("filter-max").value || activePiMax !== null || $("filter-type").value !== "all";
    $("results-note").textContent = items.length ? countLabel(items.length) : "";
    if (!items.length){
      box.innerHTML = filtering
        ? emptyHtml(t('emptyNoMatchTitle'), t('emptyNoMatchText'))
        : emptyHtml(t('emptyNoListingsTitle'), t('emptyNoListingsText'));
    } else {
      box.innerHTML = '<div class="grid">' + items.map(cardHtml).join("") + '</div>';
    }
    bindCards(box);
    $("load-more").hidden = !(listingsHasMore && items.length);
  }
  function renderMine(){
    var box = $("my-listings");
    $("tab-mine").classList.toggle("active", mineTab === "mine");
    $("tab-favs").classList.toggle("active", mineTab === "favs");
    var favCount = listings.filter(function(l){ return favorites[l.id]; }).length;
    $("stat-mine").textContent = listings.filter(function(l){ return l.mine; }).length;
    $("stat-favs").textContent = favCount;
    var myStars = parseInt(localStorage.getItem('soukdz_dir_rating')||'0',10)||0;
    $("stat-rating").textContent = myStars ? myStars + " ★" : "—";
    renderPoints(); renderAmbassador();
    $("tab-favs").textContent = t('favorites') + " ♥" + (favCount ? " (" + favCount + ")" : "");
    var items = (mineTab === "favs")
      ? listings.filter(function(l){ return favorites[l.id]; })
      : listings.filter(function(l){ return l.mine; });
    items.sort(function(a,b){ return b.id - a.id; });
    $("mine-note").textContent = items.length ? countLabel(items.length) : "";
    if (!items.length){
      box.innerHTML = (mineTab === "favs")
        ? emptyHtml(t('emptyFavsTitle'), t('emptyFavsText'))
        : emptyHtml(t('emptyMineTitle'), t('emptyMineText'));
    } else {
      box.innerHTML = '<div class="grid">' + items.map(cardHtml).join("") + '</div>';
    }
    bindCards(box);
  }
  $("tab-mine").addEventListener("click", function(){ mineTab = "mine"; renderMine(); });
  $("tab-favs").addEventListener("click", function(){ mineTab = "favs"; renderMine(); });

  function openDetail(id){
    var found=null; listings.forEach(function(x){ if(String(x.id)===String(id)) found=x; });
    if(found && apiLive && (!found.phone || (found.photoCount || 0) > (found.photos ? found.photos.length : 0))){
      api('/api/listings/'+encodeURIComponent(id)).then(function(d){
        if(d.listing){ Object.assign(found, d.listing); }
        renderDetail(id);
      }).catch(function(){ renderDetail(id); });
      return;
    }
    renderDetail(id);
  }
  function similarHtml(l){
    var sims = listings.filter(function(x){ return String(x.id) !== String(l.id) && x.category === l.category; });
    sims.sort(function(a,b){
      var aw = (a.wilaya === l.wilaya ? 0 : 1), bw = (b.wilaya === l.wilaya ? 0 : 1);
      if (aw !== bw) return aw - bw;
      return Math.abs(a.price - l.price) - Math.abs(b.price - l.price);
    });
    sims = sims.slice(0,4);
    if (!sims.length) return '<div class="similar"><h5>'+esc(t('similar'))+'</h5><p class="meta">'+esc(t('noSimilar'))+'</p></div>';
    return '<div class="similar"><h5>'+esc(t('similar'))+'</h5><div class="similar-grid">'
      + sims.map(function(x){ return '<button type="button" class="similar-card" data-similar="'+x.id+'"><b>'+esc(x.title)+'</b><span dir="ltr">'+fmtPrice(x.price)+'</span> '+esc(t('currency'))+oldPriceHtml(x)+' · '+esc(wilayaName(x.wilaya))+stockBadgeHtml(x)+'</button>'; }).join('')
      + '</div></div>';
  }
  function renderDetail(id){
    var l = null;
    listings.forEach(function(x){ if (String(x.id) === String(id)) l = x; });
    if (!l) return;
    var c = catById(l.category);
    var photos = safePhotos(l);
    var thumbs = photos.length > 1
      ? '<div class="thumbs">' + photos.map(function(p, i){
          return '<button type="button" data-thumb="'+i+'" class="'+(i === 0 ? 'active' : '')+'" aria-label="'+esc(t('photoAria'))+' '+(i+1)+'"><img src="'+p+'" alt=""></button>';
        }).join("") + '</div>'
      : '';
    $("sheet").innerHTML =
      '<button type="button" class="close" id="sheet-close" aria-label="'+esc(t('closeAria'))+'">✕</button>'
      + '<button type="button" class="fav-btn'+(favorites[l.id] ? ' on' : '')+'" id="sheet-fav" style="top:12px;inset-inline-end:64px" aria-label="'+esc(t('favAria'))+'"><svg><use href="#i-heart"/></svg></button>'
      + '<div class="photo" id="sheet-photo">' + (photos.length ? '<img src="'+esc(photos[0])+'" alt="'+esc(l.title)+'">' : '<svg><use href="#'+c.icon+'"/></svg>') + '</div>'
      + thumbs
      + '<div class="body">'
      +   '<div class="price"><span dir="ltr">' + fmtPrice(l.price) + '</span> ' + esc(t('currency')) + oldPriceHtml(l) + (l.negotiable ? ' <small style="font-size:15px;color:var(--muted);font-family:Tajawal">· ' + esc(t('negotiable')) + '</small>' : '') + '</div>'
      +   (l.pricePi ? '<div class="price-pi" dir="ltr">π ' + esc(l.pricePi) + ' Pi</div>' + piApproxHtml(l) : (refPiApprox(l) ? '<div class="price-pi" dir="ltr">≈ π ' + esc(refPiApprox(l)) + ' Pi</div><div class="meta">'+esc(t('approxPiFromRef'))+'</div>' : ''))
      +   '<div class="meta">' + (l.featured ? '<span class="boost-badge">🚀 Boost</span>' : '') + discountBadgeHtml(l) + stockBadgeHtml(l) + (l.isDigital?'<span class="digital-badge">💾 '+esc(t('digital'))+'</span>':'') + (l.sellerPledge?'<span class="pledge-badge">'+esc(t('pledgedSeller'))+'</span>':'') + '</div>'
      +   sellerHtml(l) + priceDropHtml(l)
      +   '<h4>' + esc(l.title) + '</h4>'
      +   '<div class="meta"><span class="wilaya-badge">📍 ' + esc(wilayaName(l.wilaya)) + (l.city?' · '+esc(l.city):'') + '</span><span class="cond-badge'+(l.condition === "مستعمل" ? ' used' : '')+'">'+esc(condName(l.condition))+'</span><span>' + esc(catName(c)) + '</span></div>'
      +   deliveryHtml(l)
      +   (l.sellerPledge ? '<p class="delivery-meta">🤝 '+esc(t('sellerPledge'))+': '+esc(t('sellerPledgeText'))+'</p>' : '')
      +   (l.desc ? '<p class="desc">' + esc(l.desc) + '</p>' : '<div style="height:18px"></div>')
      +   (l.phone
            ? '<div class="actions">'
              + '<a class="btn btn-call" href="tel:'+esc(String(l.phone).replace(/\s/g,""))+'"><svg><use href="#i-call"/></svg>'+esc(t('callSeller'))+'</a>'
              + '<a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/'+waNumber(l.phone)+'?text='+encodeURIComponent(t('waListingMsg') + l.title)+'"><svg><use href="#i-wa"/></svg>WhatsApp</a>'
              + '</div><p class="meta" style="margin-top:8px">📞 <span dir="ltr">'+esc(l.phone)+'</span></p>'
            : '<p class="meta">'+esc(t('phoneUnavailable'))+'</p>')
      +   '<div class="sub-actions">'
      +     '<button type="button" class="btn btn-primary" id="sheet-add-cart">🛒 '+esc(t('addToCart'))+'</button>'
      +     '<button type="button" class="btn btn-share" id="sheet-share"><svg><use href="#i-share"/></svg>'+esc(t('shareListing'))+'</button>'
      +     '<button type="button" class="btn btn-share" id="sheet-copy-link">🔗 '+esc(t('copyLink'))+'</button>'
      +   '</div>'
      +   (l.mine
            ? '<p class="meta" style="margin-top:12px">'+esc(t('ownListingReport'))+'</p>'
            : '<div class="report-box"><select id="report-reason" aria-label="'+esc(t('reportReasonAria'))+'">'
              + '<option value="">'+esc(t('reportReasonChoose'))+'</option>'
              + '<option value="fraud">'+esc(t('reportFraud'))+'</option>'
              + '<option value="prohibited">'+esc(t('reportProhibited'))+'</option>'
              + '<option value="misleading_price">'+esc(t('reportMisleading'))+'</option>'
              + '<option value="duplicate">'+esc(t('reportDuplicate'))+'</option>'
              + '<option value="other">'+esc(t('reportOther'))+'</option></select>'
              + '<button type="button" class="btn btn-report'+(reported[l.id] ? ' done' : '')+'" id="sheet-report"><svg><use href="#i-flag"/></svg>'+(reported[l.id] ? esc(t('reported')) : esc(t('reportListing')))+'</button></div>')
      +   similarHtml(l)
      +   '<div class="safety">'+t('safetyTips')+'</div>'
      + '</div>';
    $("sheet-back").classList.add("on"); document.body.classList.add("sheet-open");
    $("sheet-close").addEventListener("click", closeDetail);
    $("sheet").querySelectorAll("[data-thumb]").forEach(function(btn){
      btn.addEventListener("click", function(){
        $("sheet-photo").innerHTML = '<img src="'+esc(photos[+btn.dataset.thumb])+'" alt="'+esc(l.title)+'">';
        $("sheet").querySelectorAll("[data-thumb]").forEach(function(b){ b.classList.toggle("active", b === btn); });
      });
    });
    $("sheet-fav").addEventListener("click", function(){
      toggleFav(l.id);
      this.classList.toggle("on", !!favorites[l.id]);
    });
    $("sheet").querySelectorAll("[data-similar]").forEach(function(btn){
      btn.addEventListener("click", function(){ openDetail(btn.dataset.similar); $("sheet").scrollTop = 0; });
    });
    $("sheet").querySelectorAll("[data-seller-shop]").forEach(function(btn){
      btn.addEventListener("click", function(){ openSellerShop(btn.dataset.sellerShop); });
    });
    $("sheet-add-cart").addEventListener("click", function(){ addToCart(l); });
    $("sheet-share").addEventListener("click", function(){
      var url = listingUrl(l);
      var text = l.title + " — " + fmtPrice(l.price) + " " + t('currency') + " — " + wilayaName(l.wilaya) + " (SoukDZ International)";
      if (navigator.share){
        navigator.share({title: l.title, text: text, url: url}).catch(function(){});
      } else if (navigator.clipboard && navigator.clipboard.writeText){
        navigator.clipboard.writeText(text + "\n" + url).then(
          function(){ toast(t('linkCopied')); },
          function(){ toast(url); });
      } else toast(url);
    });
    $("sheet-copy-link").addEventListener("click", function(){ copyText(listingUrl(l), t('linkCopied')); });
    var reportBtn = $("sheet-report");
    if (reportBtn) reportBtn.addEventListener("click", function(){
      if (reported[l.id] || l.mine) return;
      var reason = $("report-reason").value;
      if (!reason){ toast(t('toastChooseReportReason')); $("report-reason").focus(); return; }
      if (!reportBtn.dataset.armed){
        reportBtn.dataset.armed = "1";
        reportBtn.textContent = t('reportConfirm');
        setTimeout(function(){ if(reportBtn.isConnected && !reported[l.id]){ delete reportBtn.dataset.armed; reportBtn.textContent = t('reportListing'); } }, 4000);
        return;
      }
      var done = function(){
        reported[l.id] = true;
        reportBtn.textContent = t('reported'); reportBtn.classList.add("done");
        toast(t('toastReportSent'));
      };
      if (apiLive) api('/api/reports', {method:'POST', body: JSON.stringify({listingId:l.id, reason:reason})})
        .then(done).catch(function(){ toast(t('toastReportFail')); });
      else done();
    });
  }
  function closeDetail(){ $("sheet-back").classList.remove("on"); document.body.classList.remove("sheet-open"); }
  $("sheet-back").addEventListener("click", function(e){ if (e.target === this) closeDetail(); });
  document.addEventListener("keydown", function(e){ if (e.key === "Escape") closeDetail(); });

  function showView(name){ document.body.dataset.view=name;
    ["home","post","mine","stores","seller","cart","trust"].forEach(function(v){
      $("view-" + v).classList.toggle("on", v === name);
    });
    $("seller-back").addEventListener("click", function(){ showView("home"); });
  document.querySelectorAll("nav.bottom button").forEach(function(b){
      b.classList.toggle("active", b.dataset.nav === name);
    });
    window.scrollTo({top:0, behavior:"smooth"});
    if (name === "stores") completeMission('browse');
    if (name === "mine") renderMine();
    if (name === "cart") renderCart();
  }
  $("cart-fab").addEventListener("click", function(){ showView("cart"); });
  document.addEventListener("focusin",function(e){ if(e.target.matches("input,textarea,select"))document.body.classList.add("typing"); });
  document.addEventListener("focusout",function(){ setTimeout(function(){ if(!document.activeElement||!document.activeElement.matches("input,textarea,select"))document.body.classList.remove("typing"); },0); });
  document.addEventListener("click", function(e){
    if (e.target.closest("[data-open-trust]")) showView("trust");
    if (e.target.closest("[data-open-trust-back]")) showView("home");
  });
  document.querySelectorAll("nav.bottom button").forEach(function(b){
    b.addEventListener("click", function(){
      if (b.dataset.nav === "search"){
        showView("home");
        setTimeout(function(){ $("search-input").focus(); }, 250);
      } else showView(b.dataset.nav);
    });
  });

  $("reset-filters").addEventListener("click", function(){
    activeCategory = "all"; renderCats();
    $("search-input").value = ""; $("filter-wilaya").value = "all";
    $("filter-sort").value = "new"; $("filter-min").value = ""; $("filter-max").value = ""; $("filter-type").value = "all";
    activePiMax = null; renderPiChips();
    renderListings(); toast(t('toastResetFilters'));
  });
  $("load-more").addEventListener("click", function(){ loadListings(true); });
  $("search-form").addEventListener("submit", function(e){
    e.preventDefault();
    if ($("search-input").value.trim().length >= 2) completeMission('search');
    renderListings();
    $("listings").scrollIntoView({behavior:"smooth", block:"start"});
  });
  $("filter-wilaya").addEventListener("change", renderListings);
  $("filter-sort").addEventListener("change", renderListings);
  $("filter-min").addEventListener("input", renderListings);
  $("filter-max").addEventListener("input", renderListings);
  $("filter-type").addEventListener("change", renderListings);

  /* instant search suggestions: matching listing titles + categories (Arabic-normalized) */
  function renderSuggest(){
    var raw = $("search-input").value.trim();
    var q = normAr(raw);
    var box = $("suggest");
    var titles = [];
    if (q){
      listings.forEach(function(l){
        if (normAr(l.title).indexOf(q) !== -1 && titles.indexOf(l.title) === -1) titles.push(l.title);
      });
      titles = titles.slice(0,6);
    }
    var matches = CATEGORIES.filter(function(c){ return !q || normAr(c.names.ar + " " + c.names.fr + " " + c.names.en).indexOf(q) !== -1; });
    if (!titles.length && !matches.length){ box.classList.remove("on"); box.innerHTML = ""; return; }
    box.innerHTML = '<p>'+esc(t('suggestions'))+'</p>'
      + (titles.length ? '<div class="suggest-list">' + titles.map(function(title){
          return '<button type="button" class="suggest-item" data-suggest-title="'+esc(title)+'">🔎 '+esc(title)+'</button>';
        }).join("") + '</div>' : '')
      + (matches.length ? '<div class="chips">'
        + matches.map(function(c){ return '<button type="button" data-suggest="'+c.id+'">'+c.emoji+' '+esc(catName(c))+'</button>'; }).join("")
        + '</div>' : '');
    box.classList.add("on");
    box.querySelectorAll("[data-suggest-title]").forEach(function(btn){
      btn.addEventListener("click", function(){
        $("search-input").value = btn.dataset.suggestTitle;
        box.classList.remove("on");
        renderListings();
        $("listings").scrollIntoView({behavior:"smooth", block:"start"});
      });
    });
    box.querySelectorAll("[data-suggest]").forEach(function(btn){
      btn.addEventListener("click", function(){
        activeCategory = btn.dataset.suggest;
        $("search-input").value = "";
        box.classList.remove("on");
        renderCats(); renderListings();
        $("listings").scrollIntoView({behavior:"smooth", block:"start"});
      });
    });
  }
  $("search-input").addEventListener("input", function(){ if (this.value.trim().length >= 2) completeMission('search'); renderListings(); renderSuggest(); });
  $("search-input").addEventListener("focus", renderSuggest);
  $("search-input").addEventListener("blur", function(){
    setTimeout(function(){ $("suggest").classList.remove("on"); }, 200);
  });

  var negBtn = $("f-negotiable");
  negBtn.addEventListener("click", function(){
    negBtn.setAttribute("aria-pressed", negBtn.getAttribute("aria-pressed") !== "true" ? "true" : "false");
  });

  function resetPhotoDrop(){
    photoDataUrls = [];
    $("photo-drop").innerHTML = '<svg><use href="#i-camera"/></svg><span>'+esc(t('addPhotos'))+'</span>'
      + '<input id="f-photo" type="file" accept="image/*" multiple>';
  }
  $("photo-drop").addEventListener("click", function(e){
    if (e.target.tagName === "INPUT") return;
    var input = this.querySelector("input");
    if (input) input.click();
  });
  $("photo-drop").addEventListener("keydown", function(e){
    if (e.key === "Enter" || e.key === " "){
      e.preventDefault();
      var input = this.querySelector("input");
      if (input) input.click();
    }
  });
  $("photo-drop").addEventListener("change", function(e){
    var files = e.target.files ? Array.prototype.slice.call(e.target.files, 0, 8) : [];
    if (!files.length) return;
    photoDataUrls = [];
    var done = 0;
    files.forEach(function(file, i){
      var reader = new FileReader();
      reader.onload = function(){
        var img = new Image();
        img.onload = function(){
          var scale = Math.min(1, 1280 / Math.max(img.width, img.height));
          var cv = document.createElement('canvas');
          cv.width = Math.round(img.width*scale); cv.height = Math.round(img.height*scale);
          cv.getContext('2d').drawImage(img,0,0,cv.width,cv.height);
          photoDataUrls[i] = cv.toDataURL('image/jpeg', 0.72);
          done++;
          if (done === files.length){
            photoDataUrls = photoDataUrls.filter(Boolean);
            $("photo-drop").innerHTML = '<span class="photo-previews">'
              + photoDataUrls.map(safePhoto).filter(Boolean).map(function(p){ return '<img src="'+p+'" alt="'+esc(t('photoAlt'))+'">'; }).join("")
              + '</span><span>' + photoDataUrls.length + ' ' + (photoDataUrls.length === 1 ? esc(t('photoOne')) : esc(t('photoMany'))) + ' — ' + esc(t('photoChange')) + '</span>'
              + '<input id="f-photo" type="file" accept="image/*" multiple>';
          }
        };
        img.onerror = function(){ done++; };
        img.src = String(reader.result || "");
        return;
      };
      reader.readAsDataURL(file);
    });
  });

  function updatePiApprox(){
    var box = $("f-pi-approx"); if (!box) return;
    var rateInput = $("f-manual-rate"), r = manualRate();
    if (rateInput && document.activeElement !== rateInput) rateInput.value = r ? r.rate : "";
    var price = parseFloat($("f-price").value);
    if (!r){ box.textContent = '⚠ ' + t('noManualRate'); return; }
    box.textContent = (price > 0)
      ? t('approxPiFromRef') + ': ≈ π ' + fmtNum(price / r.rate) + ' Pi (1 Pi = ' + fmtPrice(r.rate) + ' ' + t('currency') + ')'
      : t('approxPiFromRef') + ' (1 Pi = ' + fmtPrice(r.rate) + ' ' + t('currency') + ')';
  }
  $("f-manual-rate").addEventListener("input", function(){
    var v = parseDecimal(this.value);
    try{
      if (v > 0) localStorage.setItem('soukdz_pi_rate', JSON.stringify({rate:v, savedAt:todayKey()}));
      else localStorage.removeItem('soukdz_pi_rate');
    }catch(e){}
    updatePiApprox(); renderConverter();
  });
  $("f-price").addEventListener("input", updatePiApprox);
  $("f-digital").addEventListener("change", function(){
    $("f-delivery-zones").disabled = this.checked;
    $("f-delivery-fee").disabled = this.checked;
    /* keep typed zones/fee when toggling; submit ignores them for digital */
  });
  $("post-form").addEventListener("submit", function(e){
    e.preventDefault();
    var title = $("f-title").value.trim();
    var price = parseFloat($("f-price").value);
    var phone = $("f-phone").value.trim();
    var err = $("form-error");
    var problems = [];
    if (title.length < 3) problems.push(t('postErrTitle'));
    if (!(price > 0)) problems.push(t('postErrPrice'));
    var oldPrice = parseFloat($("f-old-price").value);
    if ($("f-old-price").value && !(oldPrice > price)) problems.push(t('oldPriceError'));
    if (phone.replace(/\D/g,"").length < 9) problems.push(t('postErrPhone'));
    var optNumsBad = [["f-price-pi",parseFloat($("f-price-pi").value)],["f-stock",parseFloat($("f-stock").value)],["f-delivery-fee",parseFloat($("f-delivery-fee").value)]].some(function(pair){return $(pair[0]).value!==""&&(!isFinite(pair[1])||pair[1]<0);});
    var zonesCount = $("f-digital").checked ? 0 : $("f-delivery-zones").value.split(/[,،;]/).map(function(z){return z.trim();}).filter(Boolean).length;
    if (optNumsBad || zonesCount>10) problems.push(t('postErrOptionalNumbers'));
    if (!$("f-pledge").checked) problems.push(t('pledgeRequired'));
    [["f-title",title.length<3],["f-price",!(price>0)],["f-old-price",!!($("f-old-price").value&&!(oldPrice>price))],["f-phone",phone.replace(/\D/g,"").length<9],["f-price-pi",$("f-price-pi").value!==""&&!(parseFloat($("f-price-pi").value)>=0)],["f-stock",$("f-stock").value!==""&&!(parseFloat($("f-stock").value)>=0)],["f-delivery-fee",$("f-delivery-fee").value!==""&&!(parseFloat($("f-delivery-fee").value)>=0)],["f-delivery-zones",zonesCount>10],["f-pledge",!$("f-pledge").checked]].forEach(function(pair){var el=$(pair[0]);if(el){el.classList.toggle("field-invalid",pair[1]);el.setAttribute("aria-invalid",pair[1]?"true":"false");}});
    if (problems.length){
      err.textContent = t('sellCheckFields')+" "+problems.join(" "); toast(t('sellCheckFields'));
      err.classList.add("on");
      err.scrollIntoView({behavior:"smooth", block:"center"});
      return;
    }
    err.classList.remove("on");
    var newListing = {
      id: nextId++,
      title: title,
      category: $("f-category").value,
      wilaya: $("f-wilaya").value,
      condition: $("f-condition").value,
      price: price,
      oldPrice: oldPrice > price ? oldPrice : null,
      pricePi: parseFloat($("f-price-pi").value) > 0 ? parseFloat($("f-price-pi").value) : refPiApprox({price:price}),
      isDigital: $("f-digital").checked,
      deliveryZones: $("f-digital").checked ? [] : $("f-delivery-zones").value.split(/[,،;]/).map(function(z){ return z.trim(); }).filter(function(z){ return z.length >= 2; }).slice(0,10),
      deliveryFee: (!$("f-digital").checked && $("f-delivery-fee").value !== "") ? Math.max(0, parseFloat($("f-delivery-fee").value) || 0) : null,
      sellerPledge: $("f-pledge").checked,
      stock: Math.max(0, parseInt($("f-stock").value,10) || 0),
      negotiable: negBtn.getAttribute("aria-pressed") === "true",
      phone: phone,
      desc: $("f-desc").value.trim(),
      photos: photoDataUrls.slice(),
      mine: true
    };
    listings.push(newListing);
    if (apiLive) api('/api/listings', {method:'POST', body: JSON.stringify(newListing)})
      .then(function(d){ if(d.listing){ newListing.id = d.listing.id; newListing.mine = true; newListing.oldPrice = d.listing.oldPrice; newListing.pricePi = d.listing.pricePi; newListing.stock = d.listing.stock; newListing.featured = d.listing.featured; newListing.isDigital = d.listing.isDigital; newListing.deliveryZones = d.listing.deliveryZones; newListing.deliveryFee = d.listing.deliveryFee; newListing.sellerPledge = d.listing.sellerPledge; renderListings(); renderMine(); } toast(t('toastPostedSaved')); })
      .catch(function(){ toast(t('toastPostFail')); });
    $("f-title").value = ""; $("f-price").value = ""; $("f-old-price").value = ""; $("f-price-pi").value = ""; $("f-stock").value = "1"; $("f-desc").value = "";
    $("f-digital").checked = false; $("f-delivery-zones").value = ""; $("f-delivery-zones").disabled = false;
    $("f-delivery-fee").value = ""; $("f-delivery-fee").disabled = false; $("f-pledge").checked = false; updatePiApprox();
    negBtn.setAttribute("aria-pressed","false");
    resetPhotoDrop();
    activeCategory = "all"; renderCats();
    $("search-input").value = ""; $("filter-wilaya").value = "all";
    $("f-category").value = "other";
    renderListings();
    mineTab = "mine"; showView("mine");
    if (!apiLive) toast(t('toastPosted'));
  });

  $("account-boost").addEventListener("click", function(){ toast(t('boostSoon')); });

  /* ---- Pi login, Testnet only: username scope only, no payment scope.
     Deployed Pi Browser app: sandbox:false; the Testnet network comes from
     the Pi app registration/domain. The access token is sent once to our
     server for /v2/me verification and is never stored on the device. ---- */
  var piLoginState = { configured:null, linked:false, username:localStorage.getItem('soukdz_pi_username') || null, busy:false };
  var piInitPromise = null;
  function isPiTestnetHost(){
    return location.hostname === 'soukdz-testnet-khadamati2.vercel.app' ||
      location.hostname === 'soukdz-git-testnet-khadamati2.vercel.app' ||
      /\.pinet\.com$/.test(location.hostname);
  }
  function renderPiLogin(){
    var btn = $("pi-login-btn"), status = $("pi-login-status");
    if (!btn || !status) return;
    btn.disabled = piLoginState.busy || piLoginState.configured === false || !isPiTestnetHost();
    btn.textContent = piLoginState.busy ? t('piLoginLoading') : (piLoginState.linked ? t('piLoginAgain') : t('piLoginBtn'));
    var topBtn = $("top-pi-login-btn"), topLabel = $("top-pi-login-label");
    if (topBtn && topLabel){
      topBtn.disabled = piLoginState.busy || (piLoginState.configured === false && !piLoginState.linked);
      topLabel.textContent = piLoginState.busy ? t('piLoginLoading') : (piLoginState.linked && piLoginState.username ? '@' + piLoginState.username : t('piLoginTop'));
    }
    if (piLoginState.linked && piLoginState.username) status.textContent = t('piLoginLinked') + piLoginState.username;
    else if (piLoginState.configured === false) status.textContent = t('piLoginNotConfigured');
    else if (!isPiTestnetHost()) status.textContent = t('piLoginOutside');
    else status.textContent = t('piLoginReady');
  }
  function loadPiLoginStatus(){
    return api('/api/pi-auth').then(function(d){
      piLoginState.configured = !!d.configured;
      piLoginState.linked = !!d.linked;
      piLoginState.username = d.username || null;
      try{
        if (piLoginState.username) localStorage.setItem('soukdz_pi_username', piLoginState.username);
        else localStorage.removeItem('soukdz_pi_username');
      }catch(e){}
      renderPiLogin();
    }).catch(function(){ renderPiLogin(); });
  }
  function onIncompletePiPayment(){
    /* Username-only login creates no payment and must not complete/cancel
       an unknown payment. Payment recovery belongs to the payment step. */
  }
  function startPiLogin(){
    if (piLoginState.busy) return;
    if (!isPiTestnetHost() || !window.Pi || typeof window.Pi.authenticate !== 'function'){
      toast(t('piLoginOutside')); renderPiLogin(); return;
    }
    piLoginState.busy = true; renderPiLogin();
    if (!piInitPromise) piInitPromise = Promise.resolve(window.Pi.init({ version:"2.0", sandbox:false })).catch(function(e){ piInitPromise = null; throw e; });
    piInitPromise.then(function(){
      return window.Pi.authenticate(["username"], onIncompletePiPayment);
    }).then(function(auth){
      if (!auth || !auth.accessToken) throw new Error('missing_access_token');
      return tokenReady.then(function(){
        return fetch('/api/pi-auth', {
          method:'POST',
          headers:{'Content-Type':'application/json','x-device-token':deviceToken,'Authorization':'Bearer ' + auth.accessToken},
          body:'{}'
        });
      }).then(function(r){
        return r.json().catch(function(){ return {}; }).then(function(d){
          if (!r.ok){ var e = new Error(d.error || ('http_' + r.status)); e.code = d.error; throw e; }
          return d;
        });
      });
    }).then(function(d){
      piLoginState.configured = true;
      piLoginState.linked = true;
      piLoginState.username = d.username || null;
      try{ if (piLoginState.username) localStorage.setItem('soukdz_pi_username', piLoginState.username); }catch(e){}
      toast(t('piLoginSuccess'));
      return loadListings();
    }).catch(function(e){
      if (e && e.code === 'pi_account_conflict') toast(t('piLoginConflict'));
      else if (e && e.code === 'pi_auth_not_configured'){ piLoginState.configured = false; toast(t('piLoginNotConfigured')); }
      else toast(t('piLoginFailed'));
    }).then(function(){
      piLoginState.busy = false; renderPiLogin();
    });
  }
  $("pi-login-btn").addEventListener("click", startPiLogin);
  $("top-pi-login-btn").addEventListener("click", function(){
    if (piLoginState.linked && piLoginState.username){ showView("mine"); return; }
    startPiLogin();
  });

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
    if (expiry && expiry < todayKey()) return false;
    return !existing.some(function(x){ return x.code === code; });
  }
  function renderCoupons(){
    var box = $("coupon-list"); if (!box) return;
    var list = loadCoupons();
    if (!list.length){ box.innerHTML = '<div class="coupon-empty">🎟️ ' + esc(t('couponEmpty')) + '</div>'; return; }
    box.innerHTML = '<div class="coupon-grid">' + list.map(function(c){
      var expired = c.expiry && c.expiry < todayKey();
      return '<div class="coupon-ticket">'
        + '<div class="coupon-off"><span dir="ltr">-' + esc(c.discount) + '%</span> <small>' + esc(t('couponOff')) + '</small></div>'
        + '<div class="coupon-code" dir="ltr">' + esc(c.code) + '</div>'
        + (c.note ? '<p>' + esc(c.note) + '</p>' : '')
        + '<p>' + (expired ? '⚠ ' + esc(t('couponExpired')) + ' · ' : '')
        + (c.expiry ? esc(t('couponValidUntil')) + ' <span dir="ltr">' + esc(c.expiry) + '</span>' : esc(t('couponNoExpiry'))) + '</p>'
        + '<div class="coupon-actions"><button type="button" class="btn btn-primary" data-coupon-copy="' + esc(c.code) + '">🎟️ ' + esc(t('couponCopy')) + '</button>'
        + '<button type="button" class="btn btn-report" data-coupon-del="' + esc(c.code) + '">' + esc(t('couponDelete')) + '</button></div></div>';
    }).join('') + '</div>';
    box.querySelectorAll("[data-coupon-copy]").forEach(function(btn){
      btn.addEventListener("click", function(){ copyText(btn.dataset.couponCopy, t('toastCouponCopied')); });
    });
    box.querySelectorAll("[data-coupon-del]").forEach(function(btn){
      btn.addEventListener("click", function(){
        saveCoupons(loadCoupons().filter(function(x){ return x.code !== btn.dataset.couponDel; }));
        renderCoupons(); toast(t('toastCouponDeleted'));
      });
    });
  }
  $("coupon-form").addEventListener("submit", function(e){
    e.preventDefault();
    var code = $("coupon-code").value.trim().toUpperCase();
    var discount = Number($("coupon-discount").value);
    var note = $("coupon-note").value.trim().slice(0,80);
    var expiry = $("coupon-expiry").value || "";
    var list = loadCoupons(), err = $("coupon-error");
    if (!validCoupon(code, discount, expiry, list)){
      err.textContent = t('couponError'); err.classList.add("on"); return;
    }
    err.classList.remove("on");
    list.unshift({code:code, discount:discount, note:note, expiry:expiry, createdAt:todayKey()});
    saveCoupons(list); this.reset(); renderCoupons(); toast(t('toastCouponCreated'));
  });

  $("claim-points").addEventListener("click", function(){
    var p = loadPoints();
    if (p.lastClaim === todayKey()){ renderPoints(); return; }
    p.total += 10; p.lastClaim = todayKey();
    savePoints(p);
    renderPoints(); toast(t('toastPoints'));
  });
  $("ambassador-interest").addEventListener("click", function(){
    try{ localStorage.setItem('soukdz_ambassador_interest', JSON.stringify({wilaya:$("ambassador-wilaya").value, savedAt:todayKey()})); }catch(e){}
    renderAmbassador();
  });

  /* ---- Store trust: last-verified date + report store ---- */
  function fmtVerifiedDate(v){
    var m=String(v||"").match(/^(\d{4})-(\d{2})-(\d{2})/); if(!m)return "";
    var d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));
    if(isNaN(d.getTime()))return "";
    try{return new Intl.DateTimeFormat(lang==='fr'?'fr-FR':lang==='en'?'en-GB':'ar-DZ',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'}).format(d);}
    catch(e){return m[3]+'/'+m[2]+'/'+m[1];}
  }
  function lastVerifiedHtml(x){
    var shown=fmtVerifiedDate(x.lastVerified);
    if (!shown) return '<p class="last-verified stale">🗓 '+esc(t('lastVerifiedNone'))+'</p>';
    var days = Math.floor((Date.now() - new Date(String(x.lastVerified).slice(0,10) + 'T00:00:00Z').getTime()) / 86400000);
    var stale = days > 90;
    return '<p class="last-verified'+(stale ? ' stale' : '')+'">🗓 '+esc(t('lastVerified'))+': <span dir="ltr">'+esc(shown)+'</span>'
      + (stale ? ' — '+esc(t('lastVerifiedStale')) : '') + '</p>';
  }
  function storeReportHtml(x){
    if (reportedStores[x.name]) return '<div class="store-report"><button type="button" class="btn btn-report done" disabled>'+esc(t('reportStoreDone'))+'</button></div>';
    return '<div class="store-report"><select data-store-report-reason aria-label="'+esc(t('reportStore'))+'">'
      + '<option value="">'+esc(t('reportStoreReason'))+'</option>'
      + '<option value="not_accepting_pi">'+esc(t('rsNotAccepting'))+'</option>'
      + '<option value="scam">'+esc(t('rsScam'))+'</option>'
      + '<option value="closed">'+esc(t('rsClosed'))+'</option>'
      + '<option value="wrong_link">'+esc(t('rsWrongLink'))+'</option>'
      + '<option value="other">'+esc(t('rsOther'))+'</option></select>'
      + '<button type="button" class="btn btn-report" data-store-report="'+esc(x.name)+'">🚩 '+esc(t('reportStore'))+'</button></div>';
  }
  $("stores").addEventListener("click", function(e){
    var btn = e.target.closest("[data-store-report]");
    if (!btn) return;
    var name = btn.dataset.storeReport;
    var wrap = btn.closest(".store-report");
    var sel = wrap ? wrap.querySelector("[data-store-report-reason]") : null;
    var reason = sel ? sel.value : "";
    if (!reason){ toast(t('toastChooseReportReason')); if (sel) sel.focus(); return; }
    if (!btn.dataset.armed){
      btn.dataset.armed = "1"; btn.textContent = t('reportStoreConfirm');
      setTimeout(function(){ if (btn.isConnected && !reportedStores[name]){ delete btn.dataset.armed; btn.textContent = '🚩 ' + t('reportStore'); } }, 4000);
      return;
    }
    if (!storesApiLive){ toast(t('toastStoreReportFail')); return; }
    api('/api/store-reports', {method:'POST', body: JSON.stringify({storeName:name, reason:reason})})
      .then(function(){
        reportedStores[name] = true;
        try{ localStorage.setItem('soukdz_store_reports', JSON.stringify(reportedStores)); }catch(err){}
        toast(t('toastStoreReported')); renderStores();
      })
      .catch(function(ex){
        if (String(ex && ex.message) === "409"){
          reportedStores[name] = true;
          try{ localStorage.setItem('soukdz_store_reports', JSON.stringify(reportedStores)); }catch(err){}
          toast(t('toastStoreReportAlready')); renderStores();
        } else toast(t('toastStoreReportFail'));
      });
  });

  /* ---- «أبحث عن…» reverse demand (API + honest local fallback) ---- */
  var wanted = [];
  var wantedRevealed = {};
  function localWanted(){
    try { return JSON.parse(localStorage.getItem('soukdz_wanted_local')||'[]'); } catch(e){ return []; }
  }
  function saveLocalWanted(list){
    try{ localStorage.setItem('soukdz_wanted_local', JSON.stringify(list)); }catch(e){}
  }
  function maskPhoneUi(phone){
    var d = String(phone||'').replace(/\D/g,'');
    return d.length < 5 ? '•••' : d.slice(0,2) + '••••••' + d.slice(-2);
  }
  function loadWanted(){
    return api('/api/wanted?limit=50').then(function(d){
      var server = d.wanted || [];
      var serverIds = {};
      server.forEach(function(w){ serverIds[w.id] = true; });
      wanted = localWanted().filter(function(w){ return !serverIds[w.id]; }).concat(server);
      renderWanted();
    }).catch(function(){ wanted = localWanted(); renderWanted(); });
  }
  function wantedCardHtml(w){
    var c = catById(w.category);
    var budget = [];
    if (w.budgetDzd) budget.push('<span dir="ltr">'+fmtPrice(w.budgetDzd)+'</span> '+esc(t('currency')));
    if (w.budgetPi) budget.push('<span dir="ltr">π '+esc(w.budgetPi)+' Pi</span>');
    var phone = w.phone || wantedRevealed[w.id] || null;
    var actions;
    if (phone){
      actions = '<a class="btn btn-call" href="tel:'+esc(String(phone).replace(/\s/g,""))+'"><svg><use href="#i-call"/></svg>'+esc(t('wantedContact'))+'</a>'
        + '<a class="btn btn-wa" target="_blank" rel="noopener" href="https://wa.me/'+waNumber(phone)+'?text='+encodeURIComponent(t('waWantedMsg') + w.title)+'"><svg><use href="#i-wa"/></svg>WhatsApp</a>';
    } else {
      actions = '<button type="button" class="btn btn-call" data-wanted-contact="'+esc(w.id)+'">'+esc(t('wantedContact'))+'</button>';
    }
    return '<article class="wanted-card">'
      + '<h4>🔎 '+esc(w.title)+'</h4>'
      + (w.desc ? '<p>'+esc(w.desc)+'</p>' : '')
      + '<div class="wanted-budget">'+(budget.length ? esc(t('wantedBudget'))+': '+budget.join(' · ') : esc(t('wantedNoBudget')))+'</div>'
      + '<div class="wanted-meta">'+c.emoji+' '+esc(catName(c))+' · '+esc(wilayaName(w.wilaya))
      + (w.mine ? ' · '+esc(t('wantedMine')) : '') + (w.local ? ' · ⚠ '+esc(t('wantedLocal')) : '')
      + ' · 📞 '+esc(w.phoneMasked || maskPhoneUi(w.phone))+'</div>'
      + '<div class="wanted-actions">'+actions+'</div>'
      + (w.mine ? '<button type="button" class="btn-del" data-wanted-del="'+esc(w.id)+'">'+esc(t('wantedDelete'))+'</button>' : '')
      + '</article>';
  }
  function renderWanted(){
    var box = $("wanted-list"); if (!box) return;
    box.innerHTML = wanted.length
      ? '<div class="wanted-grid">' + wanted.map(wantedCardHtml).join("") + '</div>'
      : '<div class="empty"><div class="ic"><svg><use href="#i-search"/></svg></div><h4>'+esc(t('wantedEmptyTitle'))+'</h4><p>'+esc(t('wantedEmptyText'))+'</p></div>';
  }
  $("wanted-list").addEventListener("click", function(e){
    var contact = e.target.closest("[data-wanted-contact]");
    if (contact){
      var id = contact.dataset.wantedContact;
      api('/api/wanted?id=' + encodeURIComponent(id)).then(function(d){
        if (d.wanted && d.wanted.phone){ wantedRevealed[id] = d.wanted.phone; renderWanted(); }
      }).catch(function(){ toast(t('toastWantedFail')); });
      return;
    }
    var del = e.target.closest("[data-wanted-del]");
    if (!del) return;
    if (!del.dataset.armed){
      del.dataset.armed = "1"; del.textContent = t('wantedConfirmDelete'); del.classList.add("confirm");
      setTimeout(function(){ if (del.isConnected){ delete del.dataset.armed; del.textContent = t('wantedDelete'); del.classList.remove("confirm"); } }, 3500);
      return;
    }
    var delId = del.dataset.wantedDel;
    var target = wanted.filter(function(w){ return String(w.id) === delId; })[0];
    var done = function(){
      wanted = wanted.filter(function(w){ return String(w.id) !== delId; });
      saveLocalWanted(localWanted().filter(function(w){ return String(w.id) !== delId; }));
      renderWanted(); toast(t('toastWantedDeleted'));
    };
    if (target && target.local) done();
    else api('/api/wanted?id=' + encodeURIComponent(delId), {method:'DELETE'}).then(done)
      .catch(function(){ toast(t('toastWantedFail')); });
  });
  $("wanted-form").addEventListener("submit", function(e){
    e.preventDefault();
    var title = $("w-title").value.trim(), phone = $("w-phone").value.trim(), err = $("wanted-error");
    var problems = [];
    if (title.length < 3) problems.push(t('wantedTitlePh'));
    if (phone.replace(/\D/g,"").length < 9) problems.push(t('wantedPhone'));
    if (problems.length){ err.textContent = problems.join(" · "); err.classList.add("on"); return; }
    err.classList.remove("on");
    var payload = { title:title, category:$("w-category").value, wilaya:$("w-wilaya").value,
      budgetDzd: parseFloat($("w-budget-dzd").value) > 0 ? parseFloat($("w-budget-dzd").value) : null,
      budgetPi: parseFloat($("w-budget-pi").value) > 0 ? parseFloat($("w-budget-pi").value) : null,
      phone:phone, desc:$("w-desc").value.trim() };
    var form = this;
    var saveLocal = function(){
      var post = Object.assign({}, payload, { id:'local-'+Date.now().toString(36), mine:true, local:true,
        phoneMasked: maskPhoneUi(phone) });
      var list = localWanted(); list.unshift(post); saveLocalWanted(list);
      wanted.unshift(post); renderWanted(); form.reset(); $("w-category").value = "other"; $("w-wilaya").value = "وهران";
      toast(t('toastWantedLocal')); completeMission('wanted');
    };
    api('/api/wanted', {method:'POST', body: JSON.stringify(payload)})
      .then(function(d){
        if (d.wanted) wanted.unshift(d.wanted);
        renderWanted(); form.reset(); $("w-category").value = "other"; $("w-wilaya").value = "وهران";
        toast(t('toastWantedPosted')); completeMission('wanted');
      })
      .catch(function(ex){
        if (String(ex && ex.message) === "429"){ err.textContent = t('wantedTooMany'); err.classList.add("on"); return; }
        if (String(ex && ex.message) === "400"){ err.textContent = t('wantedTitlePh'); err.classList.add("on"); return; }
        saveLocal();
      });
  });

  /* ---- Pi ⇄ DZD converter: MANUAL rate only, no default, no GCV, saved on device ---- */
  function manualRate(){
    try { var r = JSON.parse(localStorage.getItem('soukdz_pi_rate')||'null');
      return (r && Number(r.rate) > 0) ? { rate:Number(r.rate), savedAt:r.savedAt || null } : null;
    } catch(e){ return null; }
  }
  function parseDecimal(v){
    var txt=String(v==null?"":v).trim()
      .replace(/[٠-٩]/g,function(d){return "٠١٢٣٤٥٦٧٨٩".indexOf(d);})
      .replace(/[۰-۹]/g,function(d){return "۰۱۲۳۴۵۶۷۸۹".indexOf(d);})
      .replace(/[\s\u00a0]/g,"").replace(",",".");
    if(!/^\d*(\.\d*)?$/.test(txt)||txt===""||txt===".") return NaN;
    return parseFloat(txt);
  }
  function fmtNum(n){
    if (!isFinite(n)) return "";
    var v = Math.round(n * 100) / 100;
    return String(v);
  }
  function renderConverter(){
    var r = manualRate(), note = $("conv-note");
    if ($("conv-rate") && document.activeElement !== $("conv-rate"))
      $("conv-rate").value = r ? r.rate : "";
    if (note) note.textContent = r
      ? '⚠ ' + t('converterSaved') + ' ' + (r.savedAt || '') + ' — 1 Pi = ' + fmtPrice(r.rate) + ' ' + t('currency')
      : '⚠ ' + t('converterNoRate');
  }
  function convertFrom(source){
    var r = manualRate();
    if (!r){ renderConverter(); if(source==='pi') $('conv-dzd').value=''; else $('conv-pi').value=''; return; }
    if (source === 'pi'){
      var pi = parseDecimal($("conv-pi").value);
      $("conv-dzd").value = isNaN(pi) ? "" : fmtNum(pi * r.rate);
    } else {
      var dzd = parseDecimal($("conv-dzd").value);
      $("conv-pi").value = isNaN(dzd) ? "" : fmtNum(dzd / r.rate);
    }
  }
  $("conv-rate").addEventListener("input", function(){
    var v = parseFloat(this.value);
    try{
      if (v > 0) localStorage.setItem('soukdz_pi_rate', JSON.stringify({rate:v, savedAt:todayKey()}));
      else localStorage.removeItem('soukdz_pi_rate');
    }catch(e){}
    renderConverter(); convertFrom('pi'); updatePiApprox(); renderListings(); renderCart();
  });
  $("conv-pi").addEventListener("input", function(){ convertFrom('pi'); });
  $("conv-dzd").addEventListener("input", function(){ convertFrom('dzd'); });
  function piApproxHtml(l){
    var r = manualRate();
    if (!r || !(Number(l.pricePi) > 0)) return '';
    return '<div class="meta">≈ <span dir="ltr">'+fmtPrice(Number(l.pricePi) * r.rate)+'</span> '+esc(t('currency'))
      +' ('+esc(t('converterApprox'))+')</div>';
  }

  /* ---- Optional dark mode: LIGHT on every load (market needs light).
     Dark only by explicit toggle in the current session; it is never
     persisted, so the next visit always opens on the cream background. ---- */
  function renderThemeBtn(){
    var dark = document.documentElement.dataset.theme === 'dark';
    var btn = $("theme-toggle");
    btn.textContent = dark ? '☀️' : '🌙';
    btn.setAttribute('aria-label', dark ? t('lightMode') : t('darkMode'));
    btn.setAttribute('aria-pressed', dark ? 'true' : 'false');
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', dark ? '#0c1a14' : '#fff8ec');
    var scheme = document.querySelector('meta[name="color-scheme"]');
    if (scheme) scheme.setAttribute('content', dark ? 'dark' : 'light');
  }
  $("theme-toggle").addEventListener("click", function(){
    var dark = document.documentElement.dataset.theme !== 'dark';
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    try{
      sessionStorage.setItem('soukdz_theme_session', dark ? 'dark' : 'light');
      localStorage.setItem('soukdz_theme', 'light'); /* never persist dark */
    }catch(e){}
    renderThemeBtn();
  });

  /* ---- PWA: install prompt + service worker (API never cached, see sw.js) ---- */
  var deferredInstall = null;
  function renderInstall(){
    var btn = $("install-btn"); if (!btn) return;
    btn.hidden = !deferredInstall;
    var manual = $("install-manual");
    if (manual) manual.hidden = !!deferredInstall;
  }
  window.addEventListener('beforeinstallprompt', function(e){
    e.preventDefault(); deferredInstall = e; renderInstall();
  });
  window.addEventListener('appinstalled', function(){
    deferredInstall = null; renderInstall(); toast(t('toastInstalled'));
  });
  $("install-btn").addEventListener("click", function(){
    if (!deferredInstall){ toast(t('installUnavailable')); return; }
    var promptEvent=deferredInstall; deferredInstall=null; renderInstall();
    promptEvent.prompt();
    promptEvent.userChoice.then(function(choice){ toast(choice&&choice.outcome==="accepted"?t('installAccepted'):t('installDismissed')); }).catch(function(){ toast(t('installUnavailable')); });
  });
  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')){
    window.addEventListener('load', function(){
      navigator.serviceWorker.register('/sw.js').catch(function(){/* PWA optional, app works without it */});
    });
  }

  function loadEconomicNews(){
    fetch('/api/news').then(function(r){ return r.ok ? r.json() : null; }).then(function(d){
      if (!d || !Array.isArray(d.items) || !d.items.length) return;
      var safe = d.items.filter(function(it){ try { var u = new URL(it.url); return u.protocol === 'https:' && !u.username && !u.password; } catch(e){ return false; } });
      if (!safe.length) return;
      var make = function(dup){ return safe.map(function(it){
        return '<a href="' + esc(it.url) + '" target="_blank" rel="noopener noreferrer"' + (dup ? ' tabindex="-1" aria-hidden="true"' : '') + '><b>' + esc(it.source) + ':</b> ' + esc(it.title) + '</a>';
      }).join(''); };
      $("news-ticker-move").innerHTML = make(false) + make(true);
    }).catch(function(){/* keep SoukDZ fallback headlines */});
  }

  applyLang();
  renderPiChips();
  renderWanted();
  loadWanted();
  renderConverter();
  renderThemeBtn();
  renderInstall();
  renderCoupons();
  renderCart();
  updatePiApprox();
  renderCats();
  renderListings();
  renderMine();
  renderPiLogin();
  loadPiLoginStatus();
  loadEconomicNews();
  loadListings();
})();
