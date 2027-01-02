/* SoukDZ Pi stores directory + world map + store trust (lazy: loaded on first opening the stores view). */
window.SoukDZRegister('stores', function(S){
  "use strict";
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
  /* Directory content is ours (not user-authored): translate known stores in FR/EN.
     Unknown/new stores keep their authored text. Canonical names stay for reports/copy. */
  var STORE_I18N = {"خدماتي Khadamati": {"name": {"fr": "Khadamati — services à domicile", "en": "Khadamati — home services"}, "desc": {"fr": "Services à domicile à Oran : électricité, plomberie, peinture, menuiserie et plus — paiement en Pi en deux étapes.", "en": "Home services in Oran: electricity, plumbing, painting, carpentry and more — Pi payment in two stages."}}, "Map of Pi": {"desc": {"fr": "Carte mondiale des boutiques locales qui acceptent Pi — lauréat du hackathon Pi Commerce 2024.", "en": "World map of local stores that accept Pi — Pi Commerce Hackathon 2024 winner."}}, "PyNook": {"desc": {"fr": "Marché mondial aidant les Pionniers à trouver des commerçants qui acceptent Pi — lauréat du hackathon Pi Commerce 2024.", "en": "Global marketplace helping Pioneers find merchants who accept Pi — Pi Commerce Hackathon 2024 winner."}}, "GPM GlobalPiMarket": {"desc": {"fr": "Marché mondial d'achat et de vente en Pi avec protection de l'acheteur — vérifiez le vendeur avant de payer.", "en": "Global Pi buy-and-sell marketplace with buyer protection — verify the seller before paying."}}, "Piketplace (Pi Marketplace)": {"desc": {"fr": "Marché mondial d'achat, de vente et de livraison en Pi uniquement — finaliste du hackathon Pi T1 2023.", "en": "Global marketplace for buying, selling and delivery in Pi only — Pi Q1 2023 Hackathon runner-up."}}, "Daabia Mall": {"desc": {"fr": "Marché en ligne multi-vendeurs de biens et services en Pi — application Mainnet de l'écosystème Pi, basée au Ghana.", "en": "Multi-seller online marketplace for goods and services in Pi — Pi ecosystem Mainnet app based in Ghana."}}, "Watugot": {"desc": {"fr": "Marché local entre particuliers pour acheter et vendre des biens et services proches en Pi.", "en": "Local peer-to-peer marketplace to buy and sell nearby goods and services in Pi."}}, "Starmax": {"desc": {"fr": "Réseau de boutiques participantes acceptant Pi avec récompenses de fidélité — finaliste du hackathon Pi 2025 ; découvrez les boutiques et payez en Pi.", "en": "Network of participating stores accepting Pi with loyalty rewards — Pi Hackathon 2025 runner-up; discover stores and pay in Pi."}}, "Topup Pi": {"desc": {"fr": "Recharges téléphoniques, cartes cadeaux et eSIM en Pi — boutique numérique Mainnet, livraison immédiate.", "en": "Phone top-ups, gift cards and eSIM in Pi — Mainnet digital store, instant delivery."}}, "Servers Pi Hosting": {"desc": {"fr": "Hébergement VPS et mutualisé payable en Pi via le Pi SDK.", "en": "VPS and shared hosting paid in Pi through the Pi SDK."}}, "Zynmart": {"desc": {"fr": "Marché en ligne multi-vendeurs sur Pi Mainnet avec garantie de livraison — nouveau, vérifiez le vendeur et le prix avant de payer.", "en": "Multi-seller online marketplace on Pi Mainnet with delivery guarantee — new, verify seller and price before paying."}}, "KaPioneeR": {"desc": {"fr": "Marché multi-vendeurs et services en Pi depuis les Philippines — Mainnet dans l'annuaire Pi, site en ligne lors de la vérification.", "en": "Multi-seller marketplace and services in Pi from the Philippines — Mainnet in the Pi directory, site live when checked."}}, "boostr.": {"desc": {"fr": "Recharges téléphoniques, cartes cadeaux, eSIM et factures en Pi — Mainnet dans l'annuaire Pi, site en ligne lors de la vérification.", "en": "Phone top-ups, gift cards, eSIM and bills in Pi — Mainnet in the Pi directory, site live when checked."}}, "BSMonPi": {"desc": {"fr": "Marché indien de biens et services en Pi — Mainnet dans l'annuaire Pi le 2027-01-01, ouvrez-le depuis Pi Browser.", "en": "Indian goods and services marketplace in Pi — Mainnet in the Pi directory on 2027-01-01, open it from Pi Browser."}}, "1pi Mall": {"desc": {"fr": "Centre commercial de biens achetables en Pi — Mainnet dans l'annuaire Pi le 2027-01-01, ouvrez-le depuis Pi Browser (aucun lien direct vérifié chez nous).", "en": "Mall of goods bought with Pi — Mainnet in the Pi directory on 2027-01-01, open it from Pi Browser (no verified direct link here)."}}, "MyFestMap": {"desc": {"fr": "Carte d'entreprises locales traitant en Pi — Mainnet dans l'annuaire Pi le 2027-01-01, ouvrez-la depuis Pi Browser.", "en": "Map of local businesses dealing in Pi — Mainnet in the Pi directory on 2027-01-01, open it from Pi Browser."}}, "Indo Digitalpi Indonesia": {"desc": {"fr": "Marché indonésien de biens et services en Pi — Mainnet dans l'annuaire Pi le 2027-01-01, ouvrez-le depuis Pi Browser.", "en": "Indonesian goods and services marketplace in Pi — Mainnet in the Pi directory on 2027-01-01, open it from Pi Browser."}}, "PiChain Mall": {"desc": {"fr": "Était un marché d'achat et de vente en Pi.", "en": "Was a Pi buy-and-sell marketplace."}, "warning": {"fr": "Arrêté : développement stoppé en 2025 à cause des coûts de serveurs — ne vous y fiez pas et n'envoyez pas de Pi.", "en": "Stopped: development ended in 2025 due to server costs — do not rely on it and do not send Pi."}}, "PiBarter Mall": {"desc": {"fr": "Était un marché de troc en Pi.", "en": "Was a Pi barter marketplace."}, "warning": {"fr": "Arrêté et dangereux : développement stoppé en 2025 et site classé à haut risque — aucun lien direct ici, pour votre protection.", "en": "Stopped and dangerous: development ended in 2025 and its site is classified high-risk — no direct link here, for your protection."}}, "Workforce Pool": {"desc": {"fr": "Plateforme de travail indépendant et de services, pas une boutique de biens.", "en": "Freelance work and services platform, not a goods store."}, "warning": {"fr": "Ce n'est pas une boutique : plateforme de travail indépendant, mise en vente depuis novembre 2025.", "en": "Not a store: a freelance platform, listed for sale since November 2025."}}, "YouPi": {"desc": {"fr": "Nom apparu dans d'anciens annuaires Pi.", "en": "A name that appeared in old Pi directories."}, "warning": {"fr": "Non vérifié : anciens annuaires de l'époque Testnet, sans activité en ligne confirmée.", "en": "Unverified: old Testnet-era directories with no confirmed live activity."}}, "Pailot": {"desc": {"fr": "Service de logistique et de livraison lié à Pi.", "en": "Logistics and delivery service linked to Pi."}, "warning": {"fr": "Ce n'est pas une boutique : logistique de livraison, statut Testnet et non Mainnet.", "en": "Not a store: delivery logistics, Testnet status not Mainnet."}}, "PiGoods": {"desc": {"fr": "Nom circulant dans des listes communautaires.", "en": "A name circulating in community lists."}, "warning": {"fr": "Non vérifié : aucune trace confirmée d'une boutique Pi en activité sous ce nom.", "en": "Unverified: no confirmed trace of a working Pi store under this name."}}, "SEVN": {"desc": {"fr": "Marché mondial d'achat et de vente de biens réels en Pi.", "en": "Global marketplace for buying and selling real goods in Pi."}, "warning": {"fr": "Pas encore officiellement ouvert : en examen Pi Mainnet, produits actuels en échantillons non achetables — attendez l'ouverture officielle.", "en": "Not officially open yet: under Pi Mainnet review, current products are samples that cannot be bought — wait for the official opening."}}, "Salla Shop": {"desc": {"fr": "Centre commercial et services quotidiens en Pi, produits et boutiques visibles.", "en": "Mall and daily services in Pi, with visible products and stores."}, "warning": {"fr": "Non vérifié chez nous : solde interne et vente d'une monnaie privée avant cotation, portefeuille Mainnet non confirmé — ne déposez pas de Pi avant vérification.", "en": "Unverified here: internal balance and a private coin sold before listing, Mainnet wallet unconfirmed — do not deposit Pi before verifying."}}, "AfriPiMall": {"desc": {"fr": "Marché africain multi-vendeurs de biens en Pi.", "en": "African multi-seller goods marketplace in Pi."}, "warning": {"fr": "Non vérifié : prix en GCV (314159 dollars pour 1 Pi), un prix non officiel — vérifiez le prix réel avant tout paiement.", "en": "Unverified: prices in GCV (314159 dollars per Pi), an unofficial price — check the real price before any payment."}}, "Zypto": {"desc": {"fr": "Paiement de factures, cartes cadeaux et recharges en Pi selon ses affirmations.", "en": "Bill payment, gift cards and top-ups in Pi according to its claims."}, "warning": {"fr": "Non vérifié chez nous : affirmations contradictoires sur la disponibilité de Pi et vérification KYB en attente — n'importez pas votre portefeuille avant confirmation officielle.", "en": "Unverified here: conflicting claims about Pi availability and pending KYB verification — do not import your wallet before official confirmation."}}, "Pitogo Travel": {"desc": {"fr": "Réservation de voyages, hôtels et voitures en Pi selon ses affirmations.", "en": "Travel, hotel and car booking in Pi according to its claims."}, "warning": {"fr": "Non vérifié chez nous : se décrit comme application Mainnet non vérifiée en cours de contrôle, avec un système social de gains en Pi — vérifiez avant tout paiement.", "en": "Unverified here: describes itself as an unverified Mainnet app under review, with a social Pi-earning system — verify before any payment."}}, "IPM Marketplace": {"desc": {"fr": "Marché indien de biens en Pi.", "en": "Indian goods marketplace in Pi."}, "warning": {"fr": "Pas ouvert en Pi réel : son site dit Beta sur Testnet, produits d'essai en Test Pi uniquement — attendez Mainnet.", "en": "Not open with real Pi: its site says Testnet beta, trial products in Test Pi only — wait for Mainnet."}}, "FCN Mart": {"desc": {"fr": "Marché indonésien multi-vendeurs sur Mainnet.", "en": "Indonesian multi-seller marketplace on Mainnet."}, "warning": {"fr": "Non vérifié : prix en GCV non officiel et application non vérifiée par Pi — vérifiez le prix et le vendeur avant tout paiement.", "en": "Unverified: unofficial GCV pricing and an app not verified by Pi — check price and seller before any payment."}}, "168pi Shopping Mall": {"desc": {"fr": "Centre commercial chinois en Pi apparu dans un hackathon Pi.", "en": "Chinese Pi shopping mall that appeared in a Pi hackathon."}, "warning": {"fr": "Pas encore vérifié : aucun lien direct vérifié chez nous — en attente de son lien depuis Pi Browser.", "en": "Not verified yet: no verified direct link here — waiting for its Pi Browser link."}}, "EasyGoods": {"desc": {"fr": "Application de commerce local, mention honorable au hackathon Pi Commerce 2024.", "en": "Local commerce app, honorable mention at the Pi Commerce Hackathon 2024."}, "warning": {"fr": "Non vérifié : aucune trace en ligne confirmée après 2024 et aucun lien vérifié chez nous.", "en": "Unverified: no confirmed live trace after 2024 and no verified link here."}}, "City for Pi": {"desc": {"fr": "Application de commerce local, mention honorable au hackathon Pi Commerce 2024.", "en": "Local commerce app, honorable mention at the Pi Commerce Hackathon 2024."}, "warning": {"fr": "Non vérifié : aucune trace en ligne confirmée après 2024 et aucun lien vérifié chez nous.", "en": "Unverified: no confirmed live trace after 2024 and no verified link here."}}, "Jara Mart": {"desc": {"fr": "Marché indonésien en construction pour Pi.", "en": "Indonesian marketplace under construction for Pi."}, "warning": {"fr": "Incomplet : son dépôt date de novembre 2026 et annonce la version complète bientôt — attendez le lancement.", "en": "Incomplete: its repository is from November 2026 and says the full version is coming soon — wait for launch."}}, "GEEKSAN": {"desc": {"fr": "Nom de marché chinois apparu dans des listes de hackathons Pi.", "en": "Chinese marketplace name that appeared in Pi hackathon lists."}, "warning": {"fr": "Non vérifié : aucune trace confirmée d'une boutique en activité et aucun lien vérifié chez nous.", "en": "Unverified: no confirmed trace of a working store and no verified link here."}}, "GCV SHOPPING MALL": {"desc": {"fr": "Centre commercial apparu dans l'annuaire Pi avec le badge T.", "en": "Mall that appeared in the Pi directory with a T badge."}, "warning": {"fr": "Testnet uniquement (badge T dans l'annuaire Pi le 2027-01-01) et prix en GCV non officiel — pas de Pi réel ici.", "en": "Testnet only (T badge in the Pi directory on 2027-01-01) and unofficial GCV pricing — no real Pi here."}}, "BenzConnet": {"desc": {"fr": "Marché de luxe présumé apparu dans l'annuaire Pi avec le badge T.", "en": "Alleged luxury marketplace that appeared in the Pi directory with a T badge."}, "warning": {"fr": "Testnet uniquement (badge T) — pas de Pi réel, vérifiez avant tout échange.", "en": "Testnet only (T badge) — no real Pi, verify before any dealing."}}, "E-marketpi": {"desc": {"fr": "Marché numérique apparu dans l'annuaire Pi avec le badge T.", "en": "Digital marketplace that appeared in the Pi directory with a T badge."}, "warning": {"fr": "Testnet uniquement (badge T) — pas de Pi réel ici pour le moment.", "en": "Testnet only (T badge) — no real Pi here yet."}}, "CTF marketplace": {"desc": {"fr": "Marché immobilier et d'espaces apparu dans l'annuaire Pi avec le badge T.", "en": "Property and spaces marketplace that appeared in the Pi directory with a T badge."}, "warning": {"fr": "Testnet uniquement (badge T) — pas de Pi réel ici pour le moment.", "en": "Testnet only (T badge) — no real Pi here yet."}}, "local store": {"desc": {"fr": "Offres locales apparues dans l'annuaire Pi avec le badge T.", "en": "Local offers that appeared in the Pi directory with a T badge."}, "warning": {"fr": "Testnet uniquement (badge T) — pas de Pi réel ici pour le moment.", "en": "Testnet only (T badge) — no real Pi here yet."}}, "تطبيقات علامات مقلّدة (Testnet)": {"name": {"fr": "Applications imitant des marques (Testnet)", "en": "Brand-impersonation apps (Testnet)"}, "desc": {"fr": "Des noms comme SAMSUNG, TOYOTA, BENTLEY, PORSCHE, des compagnies aériennes et des banques, apparus dans l'annuaire Pi avec le badge T.", "en": "Names such as SAMSUNG, TOYOTA, BENTLEY, PORSCHE, airlines and banks that appeared in the Pi directory with a T badge."}, "warning": {"fr": "Ce ne sont pas les vraies marques : applications Testnet usurpant des noms d'entreprises mondiales — n'envoyez ni Pi ni vos données.", "en": "These are not the real brands: Testnet apps impersonating global company names — do not send Pi or your data."}}};
  var STORE_CAT_KEYS = {"خدمات":"storeCatServices","دليل متاجر":"storeCatDirectory","تسوق":"storeCatShopping","مطاعم ومقاهي":"storeCatFood","إلكترونيك":"storeCatElectronics","ملابس":"storeCatClothes","أخرى":"storeCatOther"};
  var COUNTRY_NAMES = {DZ:{fr:"Algérie",en:"Algeria"},GLOBAL:{fr:"Mondial",en:"Global"},GH:{fr:"Ghana",en:"Ghana"},RO:{fr:"Roumanie",en:"Romania"},PH:{fr:"Philippines",en:"Philippines"},IN:{fr:"Inde",en:"India"},ID:{fr:"Indonésie",en:"Indonesia"}};
  var PLACE_NAMES = {"وهران":{fr:"Oran",en:"Oran"},"الجزائر":{fr:"Algérie",en:"Algeria"},"غانا":{fr:"Ghana",en:"Ghana"},"رومانيا":{fr:"Roumanie",en:"Romania"},"الفلبين":{fr:"Philippines",en:"Philippines"},"الهند":{fr:"Inde",en:"India"},"إندونيسيا":{fr:"Indonésie",en:"Indonesia"},"عالمي":{fr:"Mondial",en:"Global"}};
  function storeTr(x){ return (S.getLang() !== 'ar' && STORE_I18N[x.name]) ? STORE_I18N[x.name] : null; }
  function storeName(x){ var tr=storeTr(x); return (tr && tr.name && tr.name[S.getLang()]) || x.name; }
  function storeDesc(x){ var tr=storeTr(x); return (tr && tr.desc && tr.desc[S.getLang()]) || x.desc || ""; }
  function storeWarning(x){ var tr=storeTr(x); return (tr && tr.warning && tr.warning[S.getLang()]) || x.warning || ""; }
  function storeCatName(c){ return STORE_CAT_KEYS[c] ? S.t(STORE_CAT_KEYS[c]) : c; }
  function storeCountryName(x){
    if (S.getLang() === 'ar') return x.countryName || x.country || "";
    if (x.country && COUNTRY_NAMES[x.country]) return COUNTRY_NAMES[x.country][S.getLang()];
    if (PLACE_NAMES[x.countryName]) return PLACE_NAMES[x.countryName][S.getLang()];
    return x.countryName || x.country || "";
  }
  function placeName(v){ return (S.getLang() !== 'ar' && PLACE_NAMES[v]) ? PLACE_NAMES[v][S.getLang()] : v; }
  function geoLevelName(v){
    if (!v || S.getLang() === 'ar') return v || "";
    var m = String(v).match(/^(مدينة|دولة):\s*(.+)$/);
    if (!m) return placeName(v);
    return (m[1] === "مدينة" ? (S.getLang() === 'fr' ? "Ville : " : "City: ") : (S.getLang() === 'fr' ? "Pays : " : "Country: ")) + placeName(m[2]);
  }
  function buildStoreCountries(){
    var sel=S.$("store-country"), cur=sel.value, seen={};
    sel.innerHTML='<option value="">'+S.esc(S.t('allCountries'))+'</option>';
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
      S.api('/api/stores?section=verified'),
      S.api('/api/stores?section=unverified')
    ]).then(function(r){
      storesApiLive = true;
      var all=(r[0].stores||[]).concat(r[1].stores||[]);
      if(all.length){ stores=all; buildStoreCountries(); renderStores(); mapGlobalList(); }
    }).catch(function(){/* keep seed fallback, no fake claim */});
  }
  var reportedStores = {};
  try { reportedStores = JSON.parse(localStorage.getItem('soukdz_store_reports')||'{}'); } catch(e){ reportedStores = {}; }
  function renderStores(){
    var q=S.$("store-q").value.trim(), co=S.$("store-country").value, ca=S.$("store-cat").value;
    var wantVerified=(storesTab==="verified");
    S.$("tab-stores-verified").classList.toggle("active",wantVerified);
    S.$("tab-stores-unverified").classList.toggle("active",!wantVerified);
    S.$("stores-warn-banner").hidden=wantVerified;
    var ql=q.toLowerCase(); var list=stores.filter(function(x){var hay=(x.name+" "+storeName(x)+" "+(x.desc||"")+" "+storeDesc(x)+" "+(x.warning||"")+" "+storeWarning(x)+" "+storeCatName(x.category)).toLowerCase(); return(!!x.verified===wantVerified)&&(!q||hay.indexOf(ql)>-1)&&(!co||x.country===co)&&(!ca||x.category===ca);});
    S.$("stores-note").textContent=list.length?(list.length+" "+(wantVerified?S.t('verifiedStoreCount'):S.t('unverifiedStoreCount'))):"";
    S.$("stores").innerHTML=list.length?list.map(function(x){
      if(x.verified){
        return '<article class="store-card"><h4><span class="store-name" dir="auto">'+S.esc(storeName(x))+'</span><span class="verified">'+S.esc(S.t('verifiedAcceptsPi'))+'</span></h4>'
        +'<p>'+S.esc(storeDesc(x))+'</p><div class="meta">'+S.esc(storeCountryName(x))+(x.city?" · "+S.esc(placeName(x.city)):"")+" · "+S.esc(storeCatName(x.category))+'</div>'
        +lastVerifiedHtml(x)
        +(x.url
          ? '<div class="store-actions"><a class="btn btn-primary" style="padding:11px 22px" target="_blank" rel="noopener" href="'+S.esc(x.url)+'">'+S.esc(S.t('openStore'))+'</a>'
            +'<button type="button" class="btn btn-copy" data-copy-url="'+S.esc(x.url)+'">'+S.esc(S.t('copyLink'))+'</button></div>'
            +(isPinet(x.url)?'<p class="pinet-note">'+S.esc(S.t('pinetStoreNote'))+'</p>':'')
          : '<div class="warn-reason" style="background:rgba(16,185,129,.1);border-color:var(--line2);color:var(--emerald3)">'+S.esc(S.t('noDirectLinkBefore'))+S.esc(x.name)+S.esc(S.t('noDirectLinkAfter'))+'</div>'
            +'<div class="store-actions" style="margin-top:10px"><button type="button" class="btn btn-copy" data-copy-name="'+S.esc(x.name)+'">'+S.esc(S.t('copyStoreName'))+'</button></div>')
        +storeReportHtml(x)+'</article>';
      }
      return '<article class="store-card warn"><h4><span class="store-name" dir="auto">'+S.esc(storeName(x))+'</span><span class="unverified-badge">'+S.esc(S.t('unverifiedStopped'))+'</span></h4>'
      +'<p>'+S.esc(storeDesc(x))+'</p><div class="meta">'+S.esc(storeCountryName(x))+(x.city?" · "+S.esc(placeName(x.city)):"")+" · "+S.esc(storeCatName(x.category))+'</div>'
      +'<div class="warn-reason">⚠ '+S.esc(storeWarning(x)||S.t('unverifiedDefaultWarning'))+'</div>'+storeReportHtml(x)+'</article>';
    }).join(""):'<div class="empty"><h4>'+S.esc(S.t('emptyStoresTitle'))+'</h4><p>'+S.esc(wantVerified?S.t('emptyStoresVerifiedText'):S.t('emptyStoresUnverifiedText'))+'</p></div>';
  }
  /* Optional directory rating: shown only after using the directory (browsing/opening a store).
     Voluntary 1-5 stars, dismissible, never gates content, no reward. Average only from real ratings. */
  var dirRatingMine=parseInt(localStorage.getItem('soukdz_dir_rating')||'0',10)||0;
  var dirRatingDismissed=localStorage.getItem('soukdz_dir_rating_dismissed')==='1';
  function paintDirStars(n){
    var btns=S.$("dir-rating-stars").querySelectorAll(".star");
    btns.forEach(function(b,i){b.classList.toggle("on",i<n);b.setAttribute("aria-checked",i+1===dirRatingMine?"true":"false");});
  }
  function showDirSummary(d){
    var el=S.$("dir-rating-summary");
    if(d&&d.count>0&&d.average!=null){el.textContent="★ "+d.average+" "+S.t('dirOf5')+" · "+d.count+" "+S.t('dirRealRatings');el.hidden=false;}
    else{el.hidden=true;el.textContent="";}
  }
  var dirRatingUses=0, dirRatingTimer=null;
  function maybeShowDirRating(meaningful){
    if(dirRatingDismissed&&!dirRatingMine)return;
    dirRatingUses++;
    if(!meaningful&&dirRatingUses<2)return;
    if(dirRatingTimer)clearTimeout(dirRatingTimer);
    dirRatingTimer=setTimeout(function(){
      if(S.$("view-stores").classList.contains("on"))S.$("dir-rating").hidden=false;
    },1200);
  }
  (function buildDirStars(){
    var box=S.$("dir-rating-stars");
    for(var i=1;i<=5;i++){(function(n){
      var b=document.createElement("button");b.type="button";b.className="star";b.textContent="★";
      b.setAttribute("role","radio");b.setAttribute("aria-label",n+" "+(n===1?S.t('starOne'):S.t('starMany')));
      b.addEventListener("mouseenter",function(){paintDirStars(n);});
      b.addEventListener("mouseleave",function(){paintDirStars(dirRatingMine);});
      b.addEventListener("click",function(){
        S.api('/api/directory-rating',{method:'POST',body:JSON.stringify({stars:n})}).then(function(d){
          dirRatingMine=n;try{localStorage.setItem('soukdz_dir_rating',String(n));}catch(e){}
          paintDirStars(n);showDirSummary(d);
          var th=S.$("dir-rating-thanks");th.textContent=S.t('dirThanksBefore')+n+S.t('dirThanksAfter');th.hidden=false;
        }).catch(function(){paintDirStars(dirRatingMine);S.toast(S.t('toastRatingFail'));});
      });
      box.appendChild(b);
    })(i);}
    paintDirStars(dirRatingMine);
    if(dirRatingMine){var th2=S.$("dir-rating-thanks");th2.textContent=S.t('dirRatedBefore')+dirRatingMine+S.t('dirRatedAfter');th2.hidden=false;}
    S.api('/api/directory-rating').then(function(d){
      showDirSummary(d);
      if(d&&d.mine){dirRatingMine=d.mine;paintDirStars(d.mine);}
    }).catch(function(){/* no DB yet: no fake average shown */});
  })();
  S.$("dir-rating-dismiss").addEventListener("click",function(){
    dirRatingDismissed=true; if(dirRatingTimer)clearTimeout(dirRatingTimer);try{localStorage.setItem('soukdz_dir_rating_dismissed','1');}catch(e){}
    S.$("dir-rating").hidden=true;
  });
  S.$("stores").addEventListener("click",function(e){if(e.target.closest("a"))maybeShowDirRating(true);});
  S.$("tab-stores-verified").addEventListener("click",function(){storesTab="verified";renderStores();maybeShowDirRating();});
  S.$("tab-stores-unverified").addEventListener("click",function(){storesTab="unverified";renderStores();maybeShowDirRating();});
  ["store-q","store-country","store-cat"].forEach(function(id){S.$(id).addEventListener("input",function(){renderStores();maybeShowDirRating();});S.$(id).addEventListener("change",function(){renderStores();maybeShowDirRating();});});
  S.$("reset-store-filters").addEventListener("click",function(){
    S.$("store-q").value=""; S.$("store-country").value=""; S.$("store-cat").value="";
    storesTab="verified"; renderStores(); S.toast(S.t('toastResetStoreFilters'));
  });
  S.$("store-form").addEventListener("submit",function(e){
    e.preventDefault();
    var form=this;
    var name=S.$("s-name").value.trim(),url=S.$("s-url").value.trim(),desc=S.$("s-desc").value.trim(),err=S.$("store-error");
    function fail(m){err.textContent=m;err.classList.add("on");}
    if(name.length<2||name.length>80) return fail(S.t('storeErrName'));
    if(!/^https:\/\/[^\s]+\.[^\s]+$/.test(url)||url.length>300) return fail(S.t('storeErrUrl'));
    if(!S.$("s-accepts-pi").checked) return fail(S.t('storeErrPi'));
    if(desc.length<10) return fail(S.t('storeErrDesc'));
    var norm=function(v){return String(v||"").trim().toLowerCase().replace(/\/$/,"");};
    var dup=stores.some(function(x){return norm(x.name)===norm(name)||(x.url&&norm(x.url)===norm(url));});
    if(dup) return fail(S.t('storeErrDup'));
    err.classList.remove("on");
    var payload={name:name,url:url,desc:desc,category:S.$("s-cat").value,countryName:S.$("s-country").value.trim()||"الجزائر",city:S.$("s-city").value.trim(),acceptsPi:true};
    if(!S.isApiLive()) return fail(S.t('storeErrOffline'));
    S.api('/api/stores',{method:'POST',body:JSON.stringify(payload)})
      .then(function(){ form.reset(); S.$("s-cat").value="أخرى"; S.toast(S.t('toastStoreSuggested')); S.completeMission('suggest'); })
      .catch(function(ex){
        if(String(ex&&ex.message)==="409") fail(S.t('storeErrExists'));
        else fail(S.t('storeErrSend'));
      });
  });
  /* Own world map: Leaflet + OpenStreetMap, lazy-loaded only when opened (weak phones).
     Pins only for verified stores with known city/country coords; global ones listed honestly. */
  var storesMap=null, storesMapLoading=false;
  function mapGlobalList(){
    var noPin=stores.filter(function(x){return x.verified&&!(typeof x.lat==="number"&&typeof x.lng==="number");});
    S.$("stores-map-global").innerHTML=noPin.length?("<b>"+S.esc(S.t('mapGlobalNoPin'))+"</b> "+noPin.map(function(x){return S.esc(storeName(x));}).join(" · ")):"";
  }
  function initStoresMap(){
    if(storesMap){setTimeout(function(){storesMap.invalidateSize();},60);return;}
    if(storesMapLoading)return; storesMapLoading=true;
    S.$("stores-map").innerHTML='<p style="padding:16px;color:#4b665c;font-weight:800">'+S.esc(S.t('mapLoading'))+'</p>';
    /* Two CDNs: if unpkg is slow/blocked (weak connection, Pi Browser), fall back to jsDelivr. */
    var cdns=["https://unpkg.com/leaflet@1.9.4/dist/","https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/"];
    (function loadLeaflet(i){
      if(i>=cdns.length){storesMapLoading=false;S.$("stores-map").innerHTML='<p style="padding:16px;color:#4b665c;font-weight:800">'+S.esc(S.t('mapLoadFail'))+'</p>';mapGlobalList();return;}
      var css=document.createElement("link");css.rel="stylesheet";css.href=cdns[i]+"leaflet.css";css.integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY=";css.crossOrigin="anonymous";document.head.appendChild(css);
      var js=document.createElement("script");js.src=cdns[i]+"leaflet.js";js.integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo=";js.crossOrigin="anonymous";
      js.onload=function(){
        if(typeof L==="undefined"){loadLeaflet(i+1);return;}
        try{ buildStoresMap(); }
        catch(e){ storesMap=null; storesMapLoading=false;
          S.$("stores-map").innerHTML='<p style="padding:16px;color:#4b665c;font-weight:800">'+S.esc(S.t('mapLoadFailShort'))+'</p>';mapGlobalList(); }
      };
      js.onerror=function(){loadLeaflet(i+1);};
      document.head.appendChild(js);
    })(0);
  }
  function buildStoresMap(){
      storesMapLoading=false;
      S.$("stores-map").innerHTML="";
      storesMap=L.map("stores-map",{scrollWheelZoom:false,zoomControl:false}).setView([22,10],2); L.control.zoom({position:"bottomright"}).addTo(storesMap);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png",{maxZoom:18,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(storesMap);
      var pts=[];
      stores.filter(function(x){return x.verified&&typeof x.lat==="number"&&typeof x.lng==="number";}).forEach(function(x){
        pts.push([x.lat,x.lng]);
        L.marker([x.lat,x.lng]).addTo(storesMap).bindPopup(
          '<span dir="auto"><b class="store-name">'+S.esc(storeName(x))+"</b> "+S.esc(S.t('verifiedAcceptsPi'))+"<br>"+S.esc(storeDesc(x))+"<br><b>"+S.esc(geoLevelName(x.geoLevel)||storeCountryName(x))+"</b> · "+S.esc(storeCatName(x.category))
          +(x.url?'<br><a href="'+S.esc(x.url)+'" target="_blank" rel="noopener">'+S.esc(S.t('openStore'))+'</a>'+(isPinet(x.url)?'<br>'+S.esc(S.t('mapPinetNote')):''):'<br>'+S.esc(S.t('mapOpenPiApps')))+'</span>',{maxWidth:260,autoPanPadding:[24,24],keepInView:true});
      });
      if(pts.length>1)storesMap.fitBounds(pts,{padding:[30,30]});
      setTimeout(function(){if(storesMap)storesMap.invalidateSize();},80);
      mapGlobalList(); maybeShowDirRating();
  }
  S.$("stores-map-toggle").addEventListener("click",function(){
    var card=S.$("stores-map-card"), open=card.hidden;
    card.hidden=!open; this.setAttribute("aria-expanded",open?"true":"false");
    if(open)initStoresMap();
  });
  buildStoreCountries();
  renderStores();
  loadStores();

  /* ---- Store trust: last-verified date + report store ---- */
  function fmtVerifiedDate(v){
    var m=String(v||"").match(/^(\d{4})-(\d{2})-(\d{2})/); if(!m)return "";
    var d=new Date(Date.UTC(+m[1],+m[2]-1,+m[3]));
    if(isNaN(d.getTime()))return "";
    try{return new Intl.DateTimeFormat(S.getLang()==='fr'?'fr-FR':S.getLang()==='en'?'en-GB':'ar-DZ',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'UTC'}).format(d);}
    catch(e){return m[3]+'/'+m[2]+'/'+m[1];}
  }
  function lastVerifiedHtml(x){
    var shown=fmtVerifiedDate(x.lastVerified);
    if (!shown) return '<p class="last-verified stale">🗓 '+S.esc(S.t('lastVerifiedNone'))+'</p>';
    var days = Math.floor((Date.now() - new Date(String(x.lastVerified).slice(0,10) + 'T00:00:00Z').getTime()) / 86400000);
    var stale = days > 90;
    return '<p class="last-verified'+(stale ? ' stale' : '')+'">🗓 '+S.esc(S.t('lastVerified'))+': <span dir="ltr">'+S.esc(shown)+'</span>'
      + (stale ? ' — '+S.esc(S.t('lastVerifiedStale')) : '') + '</p>';
  }
  function storeReportHtml(x){
    if (reportedStores[x.name]) return '<div class="store-report"><button type="button" class="btn btn-report done" disabled>'+S.esc(S.t('reportStoreDone'))+'</button></div>';
    return '<div class="store-report"><select data-store-report-reason aria-label="'+S.esc(S.t('reportStore'))+'">'
      + '<option value="">'+S.esc(S.t('reportStoreReason'))+'</option>'
      + '<option value="not_accepting_pi">'+S.esc(S.t('rsNotAccepting'))+'</option>'
      + '<option value="scam">'+S.esc(S.t('rsScam'))+'</option>'
      + '<option value="closed">'+S.esc(S.t('rsClosed'))+'</option>'
      + '<option value="wrong_link">'+S.esc(S.t('rsWrongLink'))+'</option>'
      + '<option value="other">'+S.esc(S.t('rsOther'))+'</option></select>'
      + '<button type="button" class="btn btn-report" data-store-report="'+S.esc(x.name)+'">🚩 '+S.esc(S.t('reportStore'))+'</button></div>';
  }
  S.$("stores").addEventListener("click", function(e){
    var btn = e.target.closest("[data-store-report]");
    if (!btn) return;
    var name = btn.dataset.storeReport;
    var wrap = btn.closest(".store-report");
    var sel = wrap ? wrap.querySelector("[data-store-report-reason]") : null;
    var reason = sel ? sel.value : "";
    if (!reason){ S.toast(S.t('toastChooseReportReason')); if (sel) sel.focus(); return; }
    if (!btn.dataset.armed){
      btn.dataset.armed = "1"; btn.textContent = S.t('reportStoreConfirm');
      setTimeout(function(){ if (btn.isConnected && !reportedStores[name]){ delete btn.dataset.armed; btn.textContent = '🚩 ' + S.t('reportStore'); } }, 4000);
      return;
    }
    if (!storesApiLive){ S.toast(S.t('toastStoreReportFail')); return; }
    S.api('/api/store-reports', {method:'POST', body: JSON.stringify({storeName:name, reason:reason})})
      .then(function(){
        reportedStores[name] = true;
        try{ localStorage.setItem('soukdz_store_reports', JSON.stringify(reportedStores)); }catch(err){}
        S.toast(S.t('toastStoreReported')); renderStores();
      })
      .catch(function(ex){
        if (String(ex && ex.message) === "409"){
          reportedStores[name] = true;
          try{ localStorage.setItem('soukdz_store_reports', JSON.stringify(reportedStores)); }catch(err){}
          S.toast(S.t('toastStoreReportAlready')); renderStores();
        } else S.toast(S.t('toastStoreReportFail'));
      });
  });

  return {
    renderStores: renderStores,
    buildStoreCountries: buildStoreCountries,
    refreshAfterLang: function(){
      document.querySelectorAll('#dir-rating-stars .star').forEach(function(b,i){b.setAttribute('aria-label',(i+1)+' '+((i+1)===1?S.t('starOne'):S.t('starMany')));});
      if(dirRatingMine){var th3=S.$('dir-rating-thanks'); if(!th3.hidden) th3.textContent=S.t('dirRatedBefore')+dirRatingMine+S.t('dirRatedAfter');}
      S.api('/api/directory-rating').then(showDirSummary).catch(function(){});
      mapGlobalList();
      if (storesMap){ storesMap.remove(); storesMap=null; if (!S.$('stores-map-card').hidden) initStoresMap(); }
    }
  };
});
