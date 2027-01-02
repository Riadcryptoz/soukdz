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
    ar:{tagline:"سوق الثقة — بيع واشري في الجزائر، من ولايتك لولايتك",piSoon:"Pi قريباً",heroTitle:"واش راك تحوس؟<br>تلقاه في <em>السوق</em>",heroSub:"سيارات، هواتف، عقارات، ملابس وأثاث — إعلانات من 58 ولاية، والتواصل مباشرة مع البائع بالهاتف ولا واتساب.",search:"ابحث",categories:"التصنيفات",tapFilter:"اضغط باش تصفّي",boostTitle:"إعلان مميز بـ Pi — Boost",soon:"قريباً",boostSub:"إعلانك يظهر في الأول قدام الناس كامل — الخدمة تجي مع ربط Pi، والدفع يكون بـ Pi من داخل التطبيق.",latest:"آخر الإعلانات",pricePi:"السعر بـ Pi (اختياري)",pricePiHint:"يظهر في بطاقة المنتج بجانب سعر الدينار.",stock:"المخزون (الكمية المتوفرة)",stockHint:"0 = نفدت الكمية.",account:"حسابي",accountSub:"إعلاناتك ومفضلتك وتقييمك في مكان واحد. دخول Pi مفعّل على Testnet داخل Pi Browser، ويُربط بحساب هذا الجهاز بعد التحقق.",piLoginTitle:"دخول Pi — Testnet",piLoginSub:"سجّل باسم مستخدم Pi فقط. لا دفع ولا صلاحية دفع في هذه الخطوة، والتحقق يتم على الخادم.",piLoginBtn:"تسجيل الدخول بـ Pi",piLoginTop:"دخول Pi",newsTickerLabel:"أخبار اقتصادية",newsTicker1:"دخول Pi على Testnet متاح الآن من زر «دخول Pi» أعلى الصفحة",newsTicker2:"دليل متاجر Pi: 17 متجرًا موثّقًا و24 في قسم التحذير",newsTicker3:"لا ترسل Pi إلى متجر غير موثّق اعتمادًا على الدليل",newsTicker4:"المزادات وحماية المشتري وEscrow غير مفعّلة بعد",piLoginAgain:"إعادة التحقق بـ Pi",piLoginLoading:"جارٍ التحقق…",piLoginLinked:"✓ مربوط بـ Pi: @",piLoginReady:"افتح SoukDZ Testnet داخل Pi Browser ثم اضغط تسجيل الدخول.",piLoginOutside:"دخول Pi يعمل داخل Pi Browser على رابط Testnet فقط.",piLoginNotConfigured:"دخول Pi غير مهيأ على هذا النشر بعد.",piLoginFailed:"تعذر تسجيل الدخول بـ Pi. أعد المحاولة مرة واحدة.",piLoginConflict:"هذا الجهاز مربوط بحساب Pi آخر، أو حساب Pi مربوط بجهاز آخر بتعارض. لم يُغيّر شيء.",piLoginSuccess:"تم ربط حساب Pi بنجاح ✓",myListings:"إعلاناتي",favorites:"المفضلة",myRating:"تقييمي للدليل",boostCta:"Boost إعلانك — قريباً بـ Pi",home:"الرئيسية",post:"بيع +",piStores:"متاجر Pi",inStock:"متوفر",lastOne:"آخر قطعة",outStock:"نفدت الكمية",details:"عرض التفاصيل والرقم",boostSoon:"Boost قريباً مع ربط Pi — لم يُخصم شيء",searchPh:"ابحث: هاتف، سيارة، شقة…",leftOnly:"بقي",only:"فقط",verifiedSeller:"✓ بائع موثّق بـ Pi",unverifiedSeller:"بائع غير موثّق بعد",noRatingYet:"☆ لا تقييم بعد",similar:"منتجات مشابهة",shareListing:"شارك الإعلان",copyLink:"انسخ الرابط",linkCopied:"نُسخ رابط الإعلان",priceDrop:"انخفض السعر",was:"كان",now:"صار",suggestions:"اقتراحات فورية",wilaya:"الولاية",category:"التصنيف",condition:"حالة السلعة",used:"مستعمل",newCond:"جديد",filterByWilaya:"صفّي حسب الولاية",sort:"الترتيب",sortListings:"ترتيب الإعلانات",sortNew:"الأحدث أولاً",sortCheap:"الأرخص أولاً",sortExpensive:"الأغلى أولاً",priceFrom:"السعر من (دج)",priceTo:"السعر إلى (دج)",noLimit:"بلا حد",resetFilters:"إعادة تعيين الفلاتر",allWilayas:"كل الولايات (58)",loadMore:"عرض المزيد من الإعلانات",listingOne:"إعلان",listingMany:"إعلانات",currency:"دج",negotiable:"قابل للتفاوض",phoneInDetails:"الرقم يظهر في التفاصيل",deleteListing:"حذف الإعلان",confirmDelete:"متأكد؟ اضغط مرة أخرى للحذف",postYourListing:"انشر إعلانك",emptyNoMatchTitle:"ما لقينا حتى إعلان",emptyNoMatchText:"بدّل كلمة البحث ولا نحّي التصنيف والولاية، ولا انشر أنت الإعلان اللي راك تحوس عليه.",emptyNoListingsTitle:"لا إعلانات بعد — كن أول من ينشر إعلانك",emptyNoListingsText:"السوق جديد وفارغ. انشر أول إعلان، وخلي الناس تلقاك.",emptyFavsTitle:"المفضلة فارغة",emptyFavsText:"اضغط على القلب في أي إعلان يعجبك، وتلقاه هنا.",emptyMineTitle:"ما عندك حتى إعلان بعد",emptyMineText:"انشر أول إعلان ليك: صورة، سعر، ورقم الهاتف — والمشترين يتواصلو معاك مباشرة.",emptyStoresTitle:"لا نتائج مطابقة",emptyStoresVerifiedText:"الدليل ينمو بالمتاجر الموثّقة فقط. اقترح متجرًا حقيقيًا يقبل Pi في الأسفل.",emptyStoresUnverifiedText:"لا أسماء غير موثّقة مطابقة لبحثك.",noSimilar:"لا منتجات مشابهة بعد في هذا التصنيف.",toastCopyUrlPi:"نُسخ الرابط — الصقه في Pi Browser",toastCopyStoreName:"نُسخ اسم المتجر — ابحث عنه في Pi Apps",toastRatingFail:"تعذّر تسجيل التقييم — حاول مرة أخرى",toastResetStoreFilters:"أُعيد تعيين فلاتر المتاجر",toastStoreSuggested:"وصل اقتراحك — يُنشر بعد المراجعة والتحقق",toastStoreLoadFail:"تعذّر تحميل دليل المتاجر — تحقق من الاتصال وحاول مرة أخرى",toastExtrasLoadFail:"تعذّر تحميل السلة والنقاط — تحقق من الاتصال وحاول مرة أخرى",toastFavAdded:"أُضيف إلى المفضلة ♥",toastFavRemoved:"حُذف من المفضلة",toastDeleted:"حُذف الإعلان: ",toastDeleteFail:"تعذّر حذف الإعلان — حاول مرة أخرى",toastChooseReportReason:"اختر سبب التبليغ أولًا",toastReportSent:"وصلنا التبليغ — شكرًا، سنراجع الإعلان",toastReportFail:"تعذّر إرسال التبليغ — حاول مرة أخرى",toastResetFilters:"أُعيد تعيين الفلاتر",toastPostedSaved:"نُشر إعلانك وحُفظ في قاعدة البيانات — بالتوفيق!",toastPostFail:"تعذّر حفظ الإعلان في الخادم — تحقق من الاتصال وحاول مرة أخرى",toastPosted:"نُشر إعلانك — بالتوفيق!",oldPrice:"السعر قبل الخصم (دج، اختياري)",oldPriceHint:"فقط إن كان سعرًا حقيقيًا سابقًا أعلى من السعر الحالي — تظهر شارة خصم.",oldPriceError:"السعر قبل الخصم يجب أن يكون أعلى من السعر الحالي.",offer:"عرض",piChipsLabel:"حتى سعر Pi:",piAll:"الكل",dailyPoints:"نقاطي اليومية",dailyPointsTitle:"نقاط الحضور اليومي",dailyPointsSub:"+10 نقاط مرة في اليوم على هذا الجهاز فقط. النقاط بلا قيمة مالية ولا تُستبدل بـ Pi ولا بسلع.",claimPoints:"اجمع نقاط اليوم (+10)",pointsClaimed:"جمعت نقاط اليوم ✓ عد غدًا",toastPoints:"+10 نقاط حضور — بلا قيمة مالية",missionsTitle:"مهام اليوم",missionsSub:"كل مهمة مرة واحدة في اليوم. النقاط محلية على هذا الجهاز فقط، بلا قيمة مالية، ولا تُستبدل بـ Pi ولا بسلع ولا بخصومات — ولا شراء مطلوب.",missionBrowse:"تصفّح دليل متاجر Pi",missionSearch:"ابحث عن سلعة في السوق",missionFavorite:"أضف إعلانًا إلى المفضلة",missionWanted:"انشر طلب «أبحث عن…»",missionSuggest:"اقترح متجرًا يقبل Pi للمراجعة",missionDone:"منجزة ✓",missionTodo:"لم تُنجز بعد",missionsProgress:"أنجزت اليوم",toastMissionDone:"🎯 مهمة منجزة +{n} — نقاط محلية بلا قيمة مالية",ambassadorTitle:"سفير الولاية — قريبًا",ambassadorSub:"لا سفراء معيّنين بعد ولا طلبات مفتوحة. يمكنك حفظ اهتمامك على هذا الجهاز فقط — هذا ليس طلبًا مرسلًا.",ambassadorInterest:"احفظ اهتمامي محليًا",ambassadorSaved:"اهتمام محفوظ على هذا الجهاز لولاية",ambassadorNotSent:"— لم يُرسل أي طلب بعد.",laterTitle:"قادم لاحقًا — بعد ربط Pi",laterNote:"غير مفعّل الآن",laterIntro:"هذه الخدمات تحتاج دخول Pi ودفع Pi داخل التطبيق والتحقق من الهوية وقواعد نزاع واضحة. لا مزايدات ولا ودائع ولا حماية مشتري مفعّلة اليوم — لا ترسل Pi اعتمادًا عليها.",laterAuctions:"مزادات حية",laterAuctionsSub:"مزايدة بعدّاد تنازلي بعد دخول Pi والدفع داخل التطبيق — غير متاحة الآن.",laterProtection:"حماية المشتري",laterProtectionSub:"ضمان استرداد لفترة محددة بعد دفع Pi داخل التطبيق وقواعد نزاع منشورة — غير متاحة الآن.",laterEscrow:"Escrow — وسيط ضمان",laterEscrowSub:"حجز Pi عند وسيط حتى تأكيد الاستلام، بعد ربط Pi والدفع — غير متاح الآن، ولا وسيط حاليًا.",laterDisabled:"غير مفعّل بعد",wantedTitle:"أبحث عن…",wantedSub:"طلبات شراء: قل واش تحوس، والبائع يتواصل معاك",wantedPost:"انشر طلبك — أبحث عن",wantedTitlePh:"مثال: أبحث عن هاتف Samsung بحالة مليحة",wantedBudgetDzd:"الميزانية بالدينار (اختياري)",wantedBudgetPi:"الميزانية بـ Pi (اختياري)",wantedPhone:"رقم الهاتف / واتساب",wantedDesc:"تفاصيل الطلب",wantedSubmit:"انشر الطلب",wantedEmptyTitle:"لا طلبات بعد — كن أول من يطلب",wantedEmptyText:"اكتب واش راك تحوس عليه تحت، والبائعون يشوفو طلبك ويتواصلو معاك.",wantedBudget:"الميزانية",wantedNoBudget:"الميزانية: حسب العرض",wantedContact:"تواصل مع الطالب",wantedMine:"طلبك أنت",wantedLocal:"محفوظ على جهازك فقط — لم يُنشر بعد",wantedDelete:"حذف الطلب",wantedConfirmDelete:"متأكد؟ اضغط مرة أخرى لحذف الطلب",toastWantedPosted:"نُشر طلبك — بالتوفيق!",toastWantedLocal:"تعذّر النشر في الخادم — حُفظ طلبك على جهازك فقط",toastWantedDeleted:"حُذف الطلب",toastWantedFail:"تعذّر حذف الطلب — حاول مرة أخرى",wantedTooMany:"عندك 5 طلبات نشطة — احذف طلبًا قبل نشر جديد",wantedPhoneHint:"رقمك لا يظهر في القائمة — يظهر فقط لمن يضغط «تواصل» على طلبك. الطلب يبقى 30 يومًا.",converterTitle:"محوّل Pi ⇄ دينار (سعر يدوي)",converterSub:"أدخل أنت سعر Pi بالدينار كما تعرفه من السوق. هذا ليس سعرًا رسميًا ولا حيًا من عندنا — سعر Pi يتبدل في السوق، وسعر GCV غير رسمي فلا تستعمله. يُحفظ سعرك على جهازك فقط.",converterRate:"سعر 1 Pi بالدينار (يدوي)",converterRatePh:"اكتب السعر الذي تعرفه",converterPiAmount:"المبلغ بـ Pi",converterDzdAmount:"المبلغ بالدينار",converterNoRate:"أدخل سعرًا يدويًا أولًا — لا سعر افتراضي عندنا.",converterSaved:"سعرك اليدوي المحفوظ على جهازك بتاريخ",converterApprox:"تقريبًا بسعرك اليدوي",darkMode:"الوضع الليلي",lightMode:"الوضع الفاتح",installTitle:"ثبّت SoukDZ على شاشتك",installSub:"تثبيت اختياري كتطبيق (PWA) من المتصفح، بلا متجر تطبيقات. قد لا يدعمه Pi Browser — جرّب من Chrome.",installBtn:"ثبّت التطبيق",installManual:"إن لم يظهر زر التثبيت: من قائمة المتصفح اختر «تثبيت التطبيق» أو «إضافة إلى الشاشة الرئيسية».",toastInstalled:"ثُبّت SoukDZ على شاشتك ✓",lastVerified:"آخر تحقق",lastVerifiedNone:"تاريخ آخر تحقق غير مسجل بعد — تحقق بنفسك قبل الدفع",lastVerifiedStale:"تحقق قديم — تأكد من جديد قبل الدفع",reportStore:"بلّغ على المتجر",reportStoreReason:"سبب البلاغ عن المتجر…",reportStoreConfirm:"تأكيد البلاغ؟ اضغط مرة أخرى",reportStoreDone:"تم البلاغ ✓",toastStoreReported:"وصل بلاغك عن المتجر — سنراجعه، شكرًا",toastStoreReportFail:"تعذّر إرسال البلاغ — حاول مرة أخرى",toastStoreReportAlready:"بلّغت على هذا المتجر من قبل",rsNotAccepting:"لا يقبل Pi فعلًا",rsScam:"احتيال أو نصب",rsClosed:"متوقف أو مغلق",rsWrongLink:"رابط خاطئ أو مقلّد",rsOther:"سبب آخر",couponsTitle:"كوبونات البائعين",couponsSub:"البائع ينشئ كود خصم خاصًا به ويشاركه مع زبائنه. الكوبونات هنا محفوظة على هذا الجهاز فقط ولم تُنشر بعد — الخصم لا يُطبق تلقائيًا، بل يطبّقه البائع بنفسه عند التواصل إن وافق. لا رصيد داخلي ولا عملة خاصة.",couponCode:"كود الكوبون",couponCodePh:"مثال: ORAN10",couponDiscount:"الخصم %",couponNote:"على ماذا؟ (اختياري)",couponNotePh:"مثال: على كل الهواتف",couponExpiry:"ينتهي في (اختياري)",couponCreate:"أنشئ كوبوني على هذا الجهاز",couponEmpty:"لا كوبونات على هذا الجهاز بعد — إن كنت بائعًا، أنشئ كودك في الأسفل وشاركه مع زبائنك بنفسك.",couponOff:"خصم",couponValidUntil:"صالح حتى",couponNoExpiry:"بلا تاريخ انتهاء محدد",couponExpired:"منتهي الصلاحية",couponCopy:"انسخ الكود",couponDelete:"حذف",couponError:"الكود 3–24 حرفًا إنجليزيًا أو رقمًا أو - أو _، والخصم بين 1 و90٪، والتاريخ إن وُجد لا يكون ماضيًا، والكود غير مكرر.",toastCouponCreated:"أُنشئ كوبونك على هذا الجهاز فقط — شاركه بنفسك مع زبائنك",toastCouponCopied:"نُسخ كود الكوبون",toastCouponDeleted:"حُذف الكوبون من هذا الجهاز",ordersTitle:"طلباتي — تتبع الطلب وكود الاستلام",ordersSub:"قادم مع ربط Pi: دخول Pi ودفع Pi داخل التطبيق وحماية المشتري وقواعد نزاع منشورة. لا طلبات حقيقية ولا تتبع ولا أكواد استلام مفعّلة اليوم — لا ترسل Pi اعتمادًا على هذه الواجهة.",orderStepPlaced:"تم الطلب",orderStepConfirmed:"تأكيد البائع",orderStepDelivery:"التوصيل / الاستلام",orderStepCode:"كود الاستلام",orderStepDone:"اكتمل الطلب",orderNumberPh:"رقم الطلب — غير مفعّل بعد",deliveryCodePh:"كود الاستلام — غير مفعّل بعد",trackOrder:"تتبّع الطلب — قادم مع Pi",ordersWarning:"عند تفعيله مستقبلًا: لا تعطِ كود الاستلام للبائع أو الموصّل قبل أن تستلم السلعة فعلًا وتفحصها.",sellerShop:"متجر البائع",sellerBack:"← عودة إلى السوق",myShop:"متجري",soukSeller:"بائع SoukDZ",sellerListings:"إعلانات البائع",sellerWilayas:"ولايات يبيع فيها",sellerCats:"تصنيفات",shopSearchPh:"ابحث داخل متجر هذا البائع…",shopEmptyTitle:"لا نتائج في هذا المتجر",shopEmptyText:"بدّل كلمة البحث — هذه إعلانات هذا البائع المحمّلة حاليًا فقط.",shopNote:"صفحة تجمع إعلانات هذا البائع الظاهرة في السوق حاليًا. التواصل والدفع خارج SoukDZ اليوم — افحص السلعة قبل الدفع.",khadamatiTitle:"خدماتي Khadamati — خدمات منزلية في وهران",khadamatiSub:"تطبيقنا الثاني: حرفيون في وهران وضواحيها. هذا رابط خارجي إلى تطبيق خدماتي — يفتح داخل Pi Browser، وفي كروم قد تظهر صفحة «حمّل Pi Browser». الطلب والدفع يتمّان هناك، لا هنا في SoukDZ.",khadamatiOpen:"افتح خدماتي في Pi Browser",khadamatiCopy:"انسخ رابط خدماتي",khadamatiWarn:"⚠ رابط pinet.com: الصقه داخل Pi Browser إن لم يفتح من هنا. لا تدفع لأي رابط آخر يدّعي أنه خدماتي.",notifTitle:"الإشعارات",notifSub:"قادم مع ربط Pi: تنبيه عند طلب جديد، انخفاض سعر مفضلة، ومتجر جديد في الدليل. لا إشعارات مفعّلة اليوم ولا إذن إشعارات يُطلب منك الآن.",notifBtn:"فعّل الإشعارات — قادم مع Pi",disputeTitle:"الدعم والنزاع",disputeSub:"قادم مع دفع Pi داخل التطبيق وحماية المشتري وقواعد نزاع منشورة: فتح نزاع، أدلة، ومهلة واضحة قبل تحرير الدفع. اليوم لا نزاع ولا استرداد داخل SoukDZ — للتبليغ عن إعلان أو متجر استعمل زر البلاغ، وقابل البائع وافحص السلعة قبل أي دفع خارج التطبيق.",disputeBtn:"افتح نزاعًا — قادم مع Pi",productType:"نوع المنتج",allTypes:"الكل",physical:"سلعة مادية",digital:"منتج رقمي",digitalHint:"تسليم رقمي بلا توصيل مادي — تُخفى مناطق ورسوم التوصيل.",referencePrice:"السعر المرجعي بالدينار (دج)",referencePriceHint:"هذا هو السعر المرجعي. سعر Pi التقريبي يُحسب منه بسعرك اليدوي فقط — ليس سعرًا رسميًا ولا حيًا.",manualRate:"سعر 1 Pi بالدينار (يدوي، اختياري)",approxPiFromRef:"≈ سعر Pi تقريبي من السعر المرجعي بسعرك اليدوي",noManualRate:"لا سعر يدوي محفوظ — اكتبه هنا أو في المحوّل ليظهر سعر Pi التقريبي. لا سعر رسمي عندنا.",deliveryZones:"مناطق التوصيل (اختياري)",deliveryZonesPh:"مثال: وهران، مستغانم، عين تموشنت",deliveryZonesHint:"افصل بين المناطق بفاصلة، حتى 10 مناطق.",deliveryFee:"رسوم التوصيل (دج، اختياري)",deliveryFeeHint:"0 = توصيل مجاني. اتركه فارغًا إن لم يُحدد بعد.",deliveryFree:"توصيل مجاني",deliveryNotSet:"رسوم التوصيل غير محددة — اسأل البائع",deliversTo:"يوصل إلى",digitalDelivery:"تسليم رقمي — بلا توصيل مادي",sellerPledge:"تعهد البائع",sellerPledgeText:"أتعهد أن الوصف والصور والسعر صادقة، وأن أسلّم السلعة كما اتفقنا. هذا تعهدي أنا، وليس ضمانًا من SoukDZ ولا حماية مشتري مفعّلة.",pledgeRequired:"وافق على تعهد البائع قبل النشر.",pledgedSeller:"🤝 بائع متعهد",addToCart:"أضف إلى السلة",inCart:"في السلة",cart:"السلة",cartLocal:"محفوظة على هذا الجهاز فقط",cartEmptyTitle:"السلة فارغة",cartEmptyText:"أضف منتجات من السوق وتلقاها هنا. السلة محلية فقط — لا طلب ولا دفع داخل SoukDZ اليوم.",cartSubtotal:"المجموع الفرعي",cartDelivery:"رسوم التوصيل المعلنة",cartTotal:"المجموع",cartPiApprox:"≈ المجموع بـ Pi بسعرك اليدوي",cartCheckoutNote:"لا إتمام شراء ولا دفع داخل SoukDZ اليوم — تواصل مع كل بائع من إعلانه، وافحص السلعة قبل الدفع. رسوم التوصيل كما أعلنها البائع وقد تتغير حسب المنطقة.",removeFromCart:"حذف",clearCart:"فرّغ السلة",toastCartAdded:"أُضيف إلى السلة 🛒",toastCartRemoved:"حُذف من السلة",toastCartCleared:"فُرّغت السلة",toastCartOut:"نفدت الكمية — لا يمكن إضافته إلى السلة",sellNow:"بيع +",pageTitle:"SoukDZ International — سوق الثقة",metaDesc:"SoukDZ International — سوق الثقة: بيع واشري في الجزائر، ودليل متاجر Pi الموثّقة مع تحذير من غير الموثّقة.",language:"اللغة",searchAria:"ابحث في الإعلانات",svcElectricity:"⚡ كهرباء",svcPlumbing:"🔧 سباكة",svcPainting:"🎨 دهان وديكور",svcCarpentry:"🪚 نجارة",svcCctv:"📹 كاميرات",svcAc:"❄️ تكييف",svcBuilding:"🧱 بناء وترميم",example:"مثال:",wantedDescPh:"الحالة المطلوبة، المدينة، وقت الاستلام…",postTitle:"انشر إعلانك",postSub:"عمّر المعلومات، حط صورة مليحة، وخلي رقمك باش المشترين يعيطولك ولا يبعثولك واتساب.",listingTitle:"عنوان الإعلان",listingTitlePh:"مثال: هاتف Samsung Galaxy A54 — حالة ممتازة",phoneWhatsapp:"رقم الهاتف / واتساب",phoneHint:"يظهر في إعلانك باش الناس تتواصل معاك.",description:"الوصف",descPh:"اكتب حالة السلعة، واش فيها، وين التوصيل ولا الاستلام…",listingPhotos:"صور الإعلان",addPhotosAria:"زيد صور للإعلان",addPhotos:"اضغط باش تزيد صور — تقدر تختار بزاف",publishListing:"انشر الإعلان",publishNote:"إعلانك يُحفظ في قاعدة البيانات ويظهر للزوار، ويبقى منشورًا 30 يومًا. رقمك لا يظهر في القائمة العامة — يظهر فقط عند فتح تفاصيل الإعلان.",mineFavsAria:"إعلاناتي والمفضلة",storesTitle:"دليل متاجر Pi",storesSub:"موثّقة تقبل Pi — وغير موثّقة بتحذير واضح",whereSpendPi:"أين تنفق Pi؟",storesIntro:"قسم «موثّقة» متاجر تحققنا منها بمصدر. قسم «غير موثّقة / متوقفة» أسماء مشهورة لم تثبت أو توقفت — معروضة للتحذير فقط، بلا روابط مباشرة. لا قوائم وهمية.",mapOfPiBtn:"📍 ابحث عن متجر قريب منك على Map of Pi",pinetNoteMap:"⚠ روابط pinet.com تُفتح داخل Pi Browser — في كروم قد تظهر صفحة «حمّل Pi Browser».",copyMapOfPi:"انسخ رابط Map of Pi",storesMapToggle:"🗺️ خريطة متاجر SoukDZ International حول العالم",storesMapTitle:"خريطة متاجر Pi الموثّقة",storesMapWarn:"⚠ خريطة غير مكتملة: الدبابيس للمتاجر الموثّقة ذات الموقع المعروف فقط (6 من 17 حاليًا، مدينة أو دولة) — باقي المتاجر عالمية بلا موقع محدد وتظهر في القائمة أسفل الخريطة، لا مواقع مخترعة. اضغط الدبوس لمعلومات المتجر.",storesMapAria:"خريطة عالمية لمتاجر Pi الموثّقة",verifiedUnverifiedAria:"موثّقة أو غير موثّقة",verifiedTab:"✓ موثّقة",unverifiedTab:"⚠ غير موثّقة / متوقفة",storesWarnBanner:"⚠ تحذير: هذه الأسماء غير موثّقة أو متوقفة. لا ترسل Pi لأيٍّ منها اعتمادًا على هذا الدليل، ولا روابط مباشرة لها هنا حمايةً لك.",storeSearchPh:"اسم المتجر…",country:"الدولة",allCountries:"كل الدول",resetStoreFilters:"↺ إعادة تعيين فلاتر المتاجر",allCategories:"كل الفئات",storeCatServices:"خدمات",storeCatDirectory:"دليل متاجر",storeCatShopping:"تسوق",storeCatFood:"مطاعم ومقاهي",storeCatElectronics:"إلكترونيك",storeCatClothes:"ملابس",storeCatOther:"أخرى",storesHeading:"المتاجر",dismissRating:"إخفاء طلب التقييم",dirRatingTitle:"هل أفادك دليل المتاجر؟ قيّمنا",dirRatingSub:"اختياري تمامًا — قيّم بصدق من نجمة إلى خمس نجوم. لا مقابل، ولا يُحجب أي محتوى إن لم تقيّم.",dirRatingAria:"قيّم دليل متاجر Pi من نجمة إلى خمس",suggestStore:"اقترح متجرًا يقبل Pi",suggestStoreSub:"يُراجع قبل النشر. لازم يكون متجرًا حقيقيًا يقبل Pi فعلًا.",storeName:"اسم المتجر",storeNamePh:"مثال: مقهى النور",storeUrl:"رابط المتجر",city:"المدينة",countryPh:"الجزائر",cityPh:"وهران",acceptsPiConfirm:"أؤكد أن هذا المتجر يقبل الدفع بـ Pi فعلًا",shortDesc:"وصف قصير",shortDescPh:"واش يبيع؟ وكيفاش يقبل Pi؟",sendReview:"أرسل للمراجعة",footerText:"SoukDZ International · سوق الثقة — سوق الجزائريين، من 58 ولاية",footerPi:"الدفع بـ Pi للإعلانات المميزة يجي مع ربط Pi.",sheetAria:"تفاصيل الإعلان",mainNavAria:"التنقل الرئيسي",verifiedStoreCount:"متجر موثّق",unverifiedStoreCount:"اسم غير موثّق / متوقف",verifiedAcceptsPi:"✓ موثّق يقبل Pi",openStore:"افتح المتجر",pinetStoreNote:"⚠ رابط PiNet: يُفتح داخل Pi Browser — في كروم قد لا يعمل. انسخ الرابط والصقه في Pi Browser.",noDirectLinkBefore:"لا رابط مباشر موثّق عندنا. لفتحه: افتح Pi Browser ← Pi Apps ← ابحث عن «",noDirectLinkAfter:"» ← افتحه من هناك.",copyStoreName:"انسخ اسم المتجر",unverifiedStopped:"⚠ غير موثّق / متوقف",unverifiedDefaultWarning:"غير موثّق — لا ترسل Pi.",dirOf5:"من 5",dirRealRatings:"تقييم حقيقي",starOne:"نجمة",starMany:"نجوم",dirThanksBefore:"شكرًا! سُجّل تقييمك ",dirThanksAfter:" من 5 — يمكنك تغييره في أي وقت.",dirRatedBefore:"قيّمت الدليل ",dirRatedAfter:" من 5 — يمكنك تغيير تقييمك.",storeErrName:"اكتب اسم متجر صحيحًا (حرفان على الأقل).",storeErrUrl:"اكتب رابطًا صحيحًا يبدأ بـ https://",storeErrPi:"أكّد أن المتجر يقبل الدفع بـ Pi فعلًا — الدليل للمتاجر التي تقبل Pi فقط.",storeErrDesc:"اكتب وصفًا قصيرًا: ماذا يبيع؟ وكيف يقبل Pi؟",storeErrDup:"هذا المتجر موجود في الدليل أصلًا — لا داعي لاقتراحه مرة أخرى.",storeErrOffline:"تعذّر الإرسال الآن — تحقق من الاتصال وحاول لاحقًا. لم يُرسل اقتراحك بعد.",storeErrExists:"هذا المتجر مقترح أو موجود أصلًا.",storeErrSend:"تعذّر الإرسال — حاول لاحقًا. لم يُرسل اقتراحك بعد.",mapGlobalNoPin:"متاجر عالمية بلا موقع محدد (لا دبوس):",mapLoading:"جارٍ تحميل الخريطة…",mapLoadFail:"الخريطة ما تحمّلتش — تحقق من الاتصال واضغط الزر مرة أخرى. قائمة المتاجر تحت تعمل عادي.",mapLoadFailShort:"الخريطة ما تحمّلتش — اضغط الزر مرة أخرى. قائمة المتاجر تحت تعمل عادي.",mapPinetNote:"⚠ رابط PiNet يُفتح داخل Pi Browser",mapOpenPiApps:"افتحه من Pi Browser ← Pi Apps وابحث عن الاسم",favAria:"أضف إلى المفضلة",openListingAria:"افتح الإعلان",photoAria:"صورة",closeAria:"سكر",callSeller:"اتصال بالبائع",waListingMsg:"سلام، شفت إعلانك في SoukDZ International: ",waWantedMsg:"سلام، شفت طلبك في SoukDZ International: ",phoneUnavailable:"تعذّر عرض رقم البائع الآن — حاول فتح الإعلان مرة أخرى.",ownListingReport:"هذا إعلانك — لا يمكنك التبليغ عنه.",reportReasonAria:"سبب التبليغ",reportReasonChoose:"اختر سبب التبليغ…",reportFraud:"احتيال أو نصب",reportProhibited:"سلعة ممنوعة",reportMisleading:"سعر مضلّل",reportDuplicate:"إعلان مكرر",reportOther:"سبب آخر",reported:"تم التبليغ",reportListing:"بلّغ على الإعلان",reportConfirm:"تأكيد التبليغ؟ اضغط مرة أخرى",safetyTips:"<b>نصائح الأمان:</b> قابل البائع في مكان عام، شوف السلعة بعينيك قبل ما تخلص، وما تبعثش دراهم قبل ما تشوف السلعة. SoukDZ International ما يطلبش منك تخلص برا التطبيق.",photoAlt:"صورة الإعلان",photoOne:"صورة",photoMany:"صور",photoChange:"اضغط باش تبدلهم",postErrTitle:"اكتب عنوان الإعلان.",postErrPrice:"اكتب السعر بالدينار.",postErrPhone:"اكتب رقم هاتف صحيح باش الناس تتواصل معاك.",trustTitle:"🛡️ صفحة الثقة — من نحن، القواعد، البلاغات",trustOpen:"🛡️ صفحة الثقة: من نحن · القواعد · البلاغات",trustIntro:"هذه الصفحة تقول بصراحة ما هو SoukDZ International اليوم، وما ليس هو بعد — حتى لا يبني أحد قراره على وهم.",trustAboutTitle:"من نحن",trustAbout1:"SoukDZ International — سوق الثقة: سوق بيع وشراء جزائري من 58 ولاية، مع دليل متاجر Pi موثّقة وتحذير واضح من غير الموثّقة أو المتوقفة. علامتنا هي الثقة: إعلانات حقيقية، تقييمات حقيقية، ولا أرقام مخترعة.",trustAbout2:"اليوم التواصل والدفع يتمّان خارج SoukDZ مباشرة مع البائع. دخول Pi مفعّل على Testnet باسم المستخدم فقط، أما الدفع بـ Pi داخل التطبيق وحماية المشتري والمزادات والوسيط (Escrow) فليست مفعّلة اليوم، ولا ترسل Pi اعتمادًا على أي واجهة «قادم». النقاط اليومية والكوبونات محلية على جهازك وبلا قيمة مالية.",trustRulesTitle:"القواعد",trustRule1:"إعلان حقيقي فقط: صورة حقيقية، وصف صادق، وسعر حقيقي. لا نسخ إعلانات من مواقع أخرى ولا إعلانات وهمية.",trustRule2:"لا احتيال، لا سلع ممنوعة، لا أسعار مضلّلة، ولا تكرار لنفس الإعلان.",trustRule3:"التقييم يكون من الزبون بحرية بعد تعامل حقيقي — لا تقييمات مشتراة ولا مفروضة ولا مقابل خدمة.",trustRule4:"تعهد البائع التزام منه هو، وليس ضمانًا من SoukDZ ولا حماية مشتري مفعّلة اليوم.",trustRule5:"رقم الهاتف لا يظهر في القائمة العامة — يظهر فقط عند فتح تفاصيل الإعلان أو الضغط على «تواصل» في طلب شراء.",trustRule6:"في دليل المتاجر: «موثّقة» تعني تحققنا منها بمصدر وتاريخ آخر تحقق ظاهر. «غير موثّقة / متوقفة» للتحذير فقط وبلا روابط مباشرة — لا ترسل Pi اعتمادًا عليها.",trustReportsTitle:"البلاغات",trustReport1:"إعلان مشبوه؟ افتح تفاصيله، اختر سبب التبليغ (احتيال، سلعة ممنوعة، سعر مضلّل، مكرر، آخر) ثم أكّد بضغطة ثانية. لا يمكنك التبليغ عن إعلانك.",trustReport2:"متجر في الدليل لم يعد يقبل Pi، أو احتيال، أو مغلق، أو رابطه مقلّد؟ استعمل زر «بلّغ على المتجر» في بطاقته واختر السبب. البلاغ يذهب للمراجعة ولا يحذف المتجر تلقائيًا.",trustReport3:"اقتراح متجر جديد يُراجع قبل النشر، ولازم يكون متجرًا حقيقيًا يقبل Pi فعلًا — لا نشر تلقائي.",trustReport4:"اليوم لا نزاع ولا استرداد داخل SoukDZ. قابل البائع في مكان عام، افحص السلعة بعينيك قبل الدفع، ولا تبعث دراهم قبل ما تشوف السلعة. SoukDZ لا يطلب منك الدفع خارج التطبيق ولا يطلب عبارة استرداد محفظتك أبدًا.",trustUpdated:"آخر تحديث لهذه الصفحة: 2027-01-01",chinaShipTitle:"شحن سيارات الصين إلى الجزائر",chinaShipSub:"شركات ظهرت في بحثنا عن شحن وتصدير السيارات من الصين إلى الجزائر. فحصناها بتاريخ 2027-01-01: لا واحدة تستوفي عندنا شروط «موثّقة»، لذلك كلها هنا تحت تحذير أو غير موثّقة، وبلا روابط دفع أو روابط مباشرة.",chinaShipBanner:"⚠ «غير موثّقة» لا تعني نصابة: تعني أننا لم نجد دليلًا مستقلًا كافيًا — لا سجل نقل أو أرشيف شحنات أو مراجعات مستقلة تثبت خدمتها على أرض الواقع. لا تدفع اعتمادًا على هذا القسم.",chinaShipWarnBadge:"⚠ تحذير — غير موثّقة عندنا",chinaShipUnverifiedBadge:"⚠ غير موثّقة عندنا",chinaSinoReason:"تدّعي العمل منذ 2016 و30,000 سيارة، بلا رقم تسجيل صيني USCC أو رخصة منشورة، وعنوانان مختلفان ورقم هاتف تجريبي، ونطاقها أُنشئ في 2026-10-15. تدّعي وصولًا إلى أفريقيا في 18–35 يومًا، بلا سعر شحن منشور للجزائر.",chinaQansunReason:"بلا اسم قانوني أو عنوان أو تسجيل منشور، والتواصل عبر Gmail، ونطاقها أُنشئ في 2026-08-29. تعرض التسليم FOB فقط من قوانغتشو/شنتشن — أي أن الشحن البحري عليك — بلا سعر أو مدة منشورة للجزائر.",chinaCargrationReason:"الرخصة المعروضة لكيان تأسس في 2025-05-21، بينما تدّعي العمل منذ 2019 و12,400 سيارة سنويًا، مع اختلاف العناوين، ونطاقها أُنشئ في 2026-07-07. تدّعي شنتشن ← الجزائر في 22–30 يومًا ودفع 30% ثم 70%، بلا سعر شحن منشور.",chinaPalmierReason:"بلا سجل تجاري RC أو رقم جبائي NIF منشور، واحتمال وجود كيانين بالاسم نفسه، وتعليقات في ديسمبر 2026 عن انتظار منذ يوليو. لم نجد شكوى احتيال موثقة. تدّعي شحن RoRo في 35 يومًا.",chinaSeawayReason:"تدّعي مكتبًا بميناء جدة وترخيصًا، بلا سجل أو رقم رخصة أو عنوان وحدة منشور، وتقييمها 4.9 من 184 على موقعها نفسه، ونطاقها أُنشئ في 2026-11-16. تذكر موانئ جزائرية ومدة 24–32 يومًا لشمال أفريقيا، بلا سعر منشور.",chinaCheckTitle:"✅ قائمة التحقق قبل أي دفع",chinaCheck1:"الاسم القانوني الكامل ورقم التسجيل (USCC في الصين، أو RC/NIF في الجزائر) — وتحقق منه في سجل رسمي، لا في صورة يبعثها البائع.",chinaCheck2:"رخصة تصدير السيارة باسم الشركة، وتأكيد خدمة ما بعد البيع من المصنّع إن كانت السيارة مرقّمة منذ 180 يومًا أو أقل.",chinaCheck3:"عقد مكتوب: رقم الهيكل VIN، العداد، السعر النهائي شامل الشحن CIF إلى ميناء الوصول، الأجل، وشروط الاسترداد عند التأخير أو الإلغاء.",chinaCheck4:"الدفع بتحويل بنكي إلى حساب الشركة بنفس اسمها القانوني فقط — لا نقدًا، لا لحساب شخصي، لا بعملة رقمية.",chinaCheck5:"فحص مستقل وصور وفيديو ورقم الهيكل قبل دفع الباقي، لا صور إعلانية جاهزة.",chinaCheck6:"الوثائق قبل الدفع الأخير: بوليصة الشحن B/L، الفاتورة باسمك، شهادة المنشأ، شهادة الترقيم، ومراقبة تقنية عمرها أقل من 3 أشهر.",chinaCheck7:"وسيط جمركي جزائري يؤكد كتابيًا أهلية السيارة وملفها قبل أن تدفع — لا بعد وصولها.",chinaCheck8:"تأمين بحري مكتوب، ومن يتحمل التأخير والتلف ورسوم التخزين في الميناء.",chinaRulesTitle:"📋 ملخص قواعد الاستيراد للفرد",chinaRule1:"للمقيم: سيارة أقل من 3 سنوات، بنزين أو هجين أو كهرباء — لا ديزل — مقود يسار، واحدة كل 3 سنوات للاستعمال الشخصي وبعملتك الأجنبية الخاصة.",chinaRule2:"للتجارة: السيارات الجديدة للوكلاء المعتمدين فقط، والمستعملة للبيع ليست في مسار الفرد. لا تستورد باسم غيرك للالتفاف على القانون.",chinaRule3:"البيع قبل 36 شهرًا يوجب رد الميزة الضريبية: كاملة في السنة الأولى، 66% في الثانية، 33% في الثالثة. بعدها البيع حر.",chinaRule4:"تخفيض الحقوق والضرائب تقريبًا: 80% للكهربائية، 50% للبنزين/الهجين حتى 1800 سم³، 20% فوق ذلك — والحساب النهائي عند الوسيط الجمركي حسب قيمة CIF والمحرك.",chinaRule5:"الأوراق: المصدّر الصيني يتكفل برخصة التصدير والفحص والشطب وبوليصة الشحن، والوسيط الجمركي في الجزائر بالتصريح والخلاص والترقيم، وأنت ببطاقة التعريف وإثبات الدفع البنكي وتوقيع العقد.",chinaRule6:"القواعد تتبدل: أكّد مع الجمارك الجزائرية والوسيط قبل أي دفع. هذا ملخص إرشادي، ليس استشارة قانونية ولا جمركية.",chinaAskEach:"📩 اطلب منها قبل أي دفع: رخصة التصدير، عقدًا مكتوبًا، سعر CIF النهائي إلى وهران، والتأمين البحري — ثم قارن بين الشركات.",chinaShipNote:"آخر فحص لهذه الشركات: 2027-01-01. أسعار الشحن إلى الجزائر غير منشورة عند أي منها — كلها بعرض سعر. إن قدّمت شركة دليلًا رسميًا قابلًا للتحقق، نعيد تصنيفها.",priceRangeInvalid:"السعر من يجب أن يكون أقل من أو يساوي السعر إلى، وبأرقام غير سالبة.",installUnavailable:"التثبيت غير متاح هنا — جرّب قائمة Chrome: تثبيت التطبيق.",installDismissed:"أُلغي التثبيت — يمكنك المحاولة لاحقًا من قائمة المتصفح.",installAccepted:"جارٍ تثبيت SoukDZ…",sellCheckFields:"راجع الحقول المحددة ثم حاول مرة أخرى.",postErrOptionalNumbers:"سعر Pi والمخزون ورسوم التوصيل لا تكون سالبة، ومناطق التوصيل حتى 10."},
  };
  var lang = localStorage.getItem('soukdz_lang') || 'ar';
  if (['ar','fr','en'].indexOf(lang) < 0) lang = 'ar';
  /* Lazy modules: FR/EN translations and heavy sections load on first use only. */
  var scriptCache = {};
  function loadScript(src){
    if (scriptCache[src]) return scriptCache[src];
    scriptCache[src] = new Promise(function(resolve, reject){
      var sc = document.createElement('script'); sc.src = src;
      sc.onload = function(){ resolve(); };
      sc.onerror = function(){ delete scriptCache[src]; reject(new Error(src)); };
      document.head.appendChild(sc);
    });
    return scriptCache[src];
  }
  window.SoukDZI18n = function(l, dict){ I18N[l] = dict; };
  function ensureLang(l){ return (l === 'ar' || I18N[l]) ? Promise.resolve() : loadScript('/i18n-' + l + '.js'); }
  var lazyApis = {};
  window.SoukDZRegister = function(name, factory){ lazyApis[name] = factory(SDZ); };
  function loadModule(name){
    if (lazyApis[name]) return Promise.resolve(lazyApis[name]);
    return loadScript('/' + name + '.js').then(function(){ return lazyApis[name]; });
  }
  var SDZ = { $: $, esc: esc, t: t, api: api, toast: toast,
    getLang: function(){ return lang; }, isApiLive: function(){ return apiLive; },
    completeMission: function(id){ completeMission(id); },
    copyText: function(txt, msg){ copyText(txt, msg); },
    wilayaName: wilayaName, fmtPrice: fmtPrice, manualRate: function(){ return manualRate(); },
    fmtNum: function(n){ return fmtNum(n); }, todayKey: function(){ return todayKey(); } };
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
  function refreshAfterLang(){
    $("toast").classList.remove("on"); document.querySelectorAll(".form-error.on").forEach(function(el){el.classList.remove("on");el.textContent="";}); applyLang(); renderPiLogin(); renderPiChips(); renderPoints(); renderAmbassador(); renderListings(); renderMine(); renderStores(); renderWanted(); renderConverter(); renderThemeBtn(); renderInstall(); renderCoupons(); renderCart(); updatePiApprox(); if (lazyApis.stores) lazyApis.stores.refreshAfterLang(); if (activeSellerKey) renderSellerShop();
  }
  $("lang-select").addEventListener('change', function(){
    lang = this.value;
    ensureLang(lang).then(refreshAfterLang).catch(function(){ refreshAfterLang(); });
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

  /* Pi stores directory lives in stores.js, lazy-loaded on first opening the stores view. */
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

  function renderStores(){ if (lazyApis.stores) lazyApis.stores.renderStores(); }
  function buildStoreCountries(){ if (lazyApis.stores) lazyApis.stores.buildStoreCountries(); }
  function openStores(){ loadModule('stores').catch(function(){ toast(t('toastStoreLoadFail')); }); }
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
  function todayKey(){ var d = new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  /* Cart/coupons/points live in extras.js, lazy-loaded on first use (idle prefetch below). */
  function openExtras(){ return loadModule('extras').catch(function(){ toast(t('toastExtrasLoadFail')); }); }
  function renderCart(){
    if (lazyApis.extras){ lazyApis.extras.renderCart(); return; }
    try { var c = JSON.parse(localStorage.getItem('soukdz_cart')||'[]');
      var n = Array.isArray(c) ? c.reduce(function(k,x){ return k + ((x && x.qty > 0) ? x.qty : 0); }, 0) : 0;
      if ($('cart-count')) $('cart-count').textContent = n;
    } catch(e){}
  }
  function addToCart(l){ openExtras().then(function(a){ if (a) a.addToCart(l); }); }
  function renderCoupons(){ if (lazyApis.extras) lazyApis.extras.renderCoupons(); }
  function renderPoints(){ if (lazyApis.extras) lazyApis.extras.renderPoints(); }
  function completeMission(id){ loadModule('extras').then(function(a){ if (a) a.completeMission(id); }).catch(function(){}); }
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
    if (name === "stores"){ openStores(); completeMission('browse'); }
    if (name === "mine"){ renderMine(); openExtras().then(function(a){ if (a) a.renderPoints(); }); }
    if (name === "cart") openExtras().then(function(a){ if (a) a.renderCart(); });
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

  $("ambassador-interest").addEventListener("click", function(){
    try{ localStorage.setItem('soukdz_ambassador_interest', JSON.stringify({wilaya:$("ambassador-wilaya").value, savedAt:todayKey()})); }catch(e){}
    renderAmbassador();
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

  /* Coupon form is on the home view: guard submit until extras.js binds its handler. */
  $("coupon-form").addEventListener("submit", function(e){
    if (lazyApis.extras) return;
    e.preventDefault();
    var form = this;
    openExtras().then(function(a){ if (a && form.requestSubmit) form.requestSubmit(); });
  });
  /* Prefetch extras when idle or when the coupons section approaches the viewport. */
  window.addEventListener('load', function(){
    var prefetch = function(){ loadModule('extras').catch(function(){}); };
    if ('requestIdleCallback' in window) requestIdleCallback(prefetch, {timeout: 3000});
    else setTimeout(prefetch, 2500);
  });
  if ('IntersectionObserver' in window){
    var couponBox = document.querySelector('.coupons-box');
    if (couponBox){
      var couponObs = new IntersectionObserver(function(entries){
        if (entries.some(function(en){ return en.isIntersecting; })){ couponObs.disconnect(); loadModule('extras').catch(function(){}); }
      }, {rootMargin: '400px'});
      couponObs.observe(couponBox);
    }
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
  if (lang !== 'ar') ensureLang(lang).then(refreshAfterLang).catch(function(){});
})();
