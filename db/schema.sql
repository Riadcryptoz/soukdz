-- SoukDZ database schema (Neon Postgres, free tier)
-- Algeria anchor market; country_code prepared for gradual expansion.
create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  pi_username text unique,                 -- set after Pi login verification
  pi_uid text unique,                      -- verified Pi uid from Platform API /v2/me
  pi_verified_at timestamptz,              -- last successful server-side Pi verification
  device_token_hash text unique,           -- device identity, linked to Pi after login
  display_name text,
  country_code text not null default 'DZ',
  wilaya text,
  phone text,
  account_age_days int not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists listings (
  id uuid primary key default gen_random_uuid(),
  seller_id uuid not null references users(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  description text not null default '',
  category text not null,
  price_pi numeric(18,6) check (price_pi is null or price_pi > 0),
  price_dzd numeric(14,2) check (price_dzd is null or price_dzd > 0),
  old_price_dzd numeric(14,2) check (old_price_dzd is null or (price_dzd is not null and old_price_dzd > price_dzd)), -- offer: real previous price only
  negotiable boolean not null default false,
  condition text not null default 'مستعمل',
  country_code text not null default 'DZ',
  wilaya text not null,
  city text,
  phone text not null,
  photos text[] not null default '{}',     -- compressed JPEG data URLs (max 5, capped server-side); move to object storage later
  status text not null default 'active' check (status in ('active','sold','removed','expired')),
  featured_until timestamptz,               -- Boost: set after Pi payment (placeholder until Pi login/payment)
  stock_quantity int not null default 1 check (stock_quantity >= 0),
  is_digital boolean not null default false, -- digital product: no delivery zones/fee
  delivery_zones text[] not null default '{}', -- wilayas/areas seller delivers to (max 10, API-enforced)
  delivery_fee_dzd numeric(14,2) check (delivery_fee_dzd is null or delivery_fee_dzd >= 0),
  seller_pledge boolean not null default false, -- seller pledged honest description + delivery as agreed (not a platform guarantee)
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index if not exists listings_active_idx on listings(status, created_at desc);
create index if not exists listings_search_idx on listings(category, wilaya, country_code);

create table if not exists favorites (
  user_id uuid not null references users(id) on delete cascade,
  listing_id uuid not null references listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references users(id) on delete set null,
  listing_id uuid not null references listings(id) on delete cascade,
  reason text not null check (reason in ('fraud','prohibited','misleading_price','duplicate','other')),
  details text not null default '',
  status text not null default 'open' check (status in ('open','reviewed','dismissed')),
  created_at timestamptz not null default now(),
  unique (reporter_id, listing_id)
);

-- Ratings only after a confirmed interaction (both sides confirm a deal/contact).
create table if not exists interactions (
  id uuid primary key default gen_random_uuid(),
  listing_id uuid not null references listings(id) on delete cascade,
  buyer_id uuid not null references users(id) on delete cascade,
  seller_id uuid not null references users(id) on delete cascade,
  buyer_confirmed boolean not null default false,
  seller_confirmed boolean not null default false,
  created_at timestamptz not null default now(),
  unique (listing_id, buyer_id)
);

create table if not exists ratings (
  id uuid primary key default gen_random_uuid(),
  interaction_id uuid not null unique references interactions(id) on delete cascade,
  rater_id uuid not null references users(id) on delete cascade,
  rated_id uuid not null references users(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  comment text not null default '',
  created_at timestamptz not null default now()
);

-- Pi stores directory: 'approved'+verified = trusted section; 'unverified' = warning-only section
-- (stopped/unproven names, no direct link); submissions stay 'pending' until reviewed.
create table if not exists stores (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 80),
  description text not null default '',
  category text not null,
  country_code text not null default 'DZ',
  country_name text not null default 'الجزائر',
  city text,
  url text check (url is null or url like 'https://%'),  -- null for unverified/warning-only entries
  source_url text,                          -- where acceptance of Pi was verified
  verified boolean not null default false,
  status text not null default 'pending' check (status in ('pending','approved','rejected','unverified')),
  warning_reason text,                      -- why an unverified entry is warned about (Arabic, shown to users)
  lat numeric(9,6) check (lat is null or lat between -90 and 90),   -- known city/country only, never invented
  lng numeric(9,6) check (lng is null or lng between -180 and 180),
  geo_level text,                           -- e.g. 'مدينة: وهران' or 'دولة: غانا'; null = global, no pin
  submitted_by uuid references users(id) on delete set null,
  last_verified_at timestamptz,              -- when Pi acceptance was last checked (trust data)
  created_at timestamptz not null default now(),
  unique (url)
);
create index if not exists stores_public_idx on stores(status, verified, country_code, category);
-- migration for databases created before the unverified section:
alter table stores add column if not exists warning_reason text;
alter table stores alter column url drop not null;
alter table stores drop constraint if exists stores_status_check;
alter table stores add constraint stores_status_check check (status in ('pending','approved','rejected','unverified'));
alter table stores drop constraint if exists stores_url_check;
alter table stores add constraint stores_url_check check (url is null or url like 'https://%');

insert into stores (name, description, category, country_code, country_name, city, url, source_url, verified, status) values
 ('خدماتي Khadamati','خدمات منزلية في وهران: كهرباء، سباكة، دهان، نجارة وغيرها — الدفع بـ Pi على مرحلتين.','خدمات','DZ','الجزائر','وهران','https://khadamati9428.pinet.com','https://khadamati-kp37.vercel.app',true,'approved'),
 ('Map of Pi','خريطة عالمية للمتاجر المحلية التي تقبل Pi — فائز هاكاثون Pi Commerce 2024.','دليل متاجر','GLOBAL','عالمي',null,'https://mapofpi.pinet.com','https://minepi.com/blog/pifest-2024/',true,'approved'),
 ('PyNook','سوق عالمي يساعد الروّاد على إيجاد تجار يقبلون Pi — فائز هاكاثون Pi Commerce 2024.','دليل متاجر','GLOBAL','عالمي',null,'https://pynook7269.pinet.com','https://minepi.com/blog/pi-day-2024/',true,'approved'),
 -- Verified live 2027-01-01: site reachable, Pi buy/sell + escrow described; caution: press allegations re some vehicle listings, verify seller before paying.
 ('GPM GlobalPiMarket','سوق عالمي للبيع والشراء بـ Pi مع حماية مشتري وضمان — تحقق من البائع قبل الدفع.','تسوق','GLOBAL','عالمي',null,'https://globalpimarket.com/pgm','https://globalpimarket.com/pgm',true,'approved'),
 -- Verified live 2027-01-01: site reachable, Pi-only marketplace, Pi Q1 2023 Hackathon runner-up, Mainnet app in Pi Ecosystem.
 ('Piketplace (Pi Marketplace)','سوق عالمي للبيع والشراء والتوصيل بـ Pi فقط — وصيف هاكاثون Pi Q1 2023.','تسوق','GLOBAL','عالمي',null,'https://piketplace.com/','https://piketplace.com/',true,'approved')
on conflict (url) do nothing;

-- Unverified / stopped names (checked 2027-01-01): warning only, NO direct links.
insert into stores (name, description, category, country_code, country_name, city, url, source_url, verified, status, warning_reason)
select v.name, v.description, v.category, 'GLOBAL', 'عالمي', null, null, null, false, 'unverified', v.warning_reason
from (values
 ('PiChain Mall','كان سوقًا للبيع والشراء بـ Pi.','تسوق','متوقف: أوقف التطوير سنة 2025 بسبب تكاليف الخوادم — لا تعتمد عليه ولا ترسل Pi.'),
 ('PiBarter Mall','كان سوق مقايضة بـ Pi.','تسوق','متوقف وخطير: أوقف التطوير سنة 2025 وموقعه مصنّف عالي الخطورة — لا رابط مباشر هنا حمايةً لك.'),
 ('1Pi Mall','تطبيق سوق مذكور ضمن تطبيقات Mainnet في القوائم المجتمعية.','تسوق','غير موثّق بعد: لا رابط مباشر موثّق عندنا — بانتظار رابطه من Pi Browser قبل إدخاله قسم الموثّقة.'),
 ('Workforce Pool','منصة عمل حر وخدمات، ليست متجر سلع.','خدمات','ليس متجرًا: منصة عمل حر، ومعروضة للبيع منذ نوفمبر 2025.'),
 ('YouPi','اسم ظهر في أدلة Pi القديمة.','تسوق','غير موثّق: أدلة قديمة من فترة Testnet بلا نشاط حيّ مؤكد.'),
 ('Pailot','خدمة لوجستيات وتوصيل مرتبطة بـ Pi.','خدمات','ليس متجرًا: لوجستيات توصيل، وحالته Testnet لا Mainnet.'),
 ('PiGoods','اسم متداول في قوائم مجتمعية.','تسوق','غير موثّق: لا أثر مؤكد لمتجر Pi يعمل بهذا الاسم.')
) as v(name, description, category, warning_reason)
where not exists (select 1 from stores st where st.name = v.name);

-- Stores-only expansion checked 2027-01-01 (no games/social):
insert into stores (name, description, category, country_code, country_name, city, url, source_url, verified, status) values
 ('Daabia Mall','سوق إلكتروني متعدد البائعين للسلع والخدمات بـ Pi — تطبيق Mainnet في نظام Pi البيئي، مقره غانا.','تسوق','GLOBAL','عالمي',null,'https://daabiamall.com/','https://daabiamall.com/',true,'approved'),
 ('Watugot','سوق محلي بين الأفراد لبيع وشراء السلع والخدمات القريبة بـ Pi.','تسوق','GLOBAL','عالمي',null,'https://watugot.org/','https://watugot.org/',true,'approved'),
 ('Starmax','شبكة متاجر مشاركة تقبل Pi مع مكافآت ولاء — وصيف هاكاثون Pi 2025.','دليل متاجر','GLOBAL','عالمي',null,'https://starmax6101.pinet.com/','https://starmax6101.pinet.com/',true,'approved')
on conflict (url) do nothing;

insert into stores (name, description, category, country_code, country_name, city, url, source_url, verified, status, warning_reason)
select v.name, v.description, v.category, 'GLOBAL', 'عالمي', null, null, null, false, 'unverified', v.warning_reason
from (values
 ('SEVN','سوق عالمي لبيع وشراء السلع الحقيقية بـ Pi.','تسوق','غير مفتوح رسميًا بعد: قيد مراجعة Pi Mainnet، والمنتجات الحالية عيّنات تجريبية لا تُشترى — انتظر الافتتاح الرسمي.'),
 ('Salla Shop','مول وخدمات يومية بـ Pi، منتجات ومتاجر ظاهرة.','تسوق','غير موثّق عندنا: رصيد داخلي وبيع عملة خاصة قبل الإدراج، ومحفظة Mainnet غير مؤكدة — لا تودع Pi قبل التحقق.'),
 ('AfriPiMall','سوق أفريقي متعدد البائعين للسلع بـ Pi.','تسوق','غير موثّق: يسعّر بـ GCV وهو سعر غير رسمي — تحقق من السعر الحقيقي قبل أي دفع.'),
 ('MyFestMap','خريطة أعمال وفعاليات محلية تتعامل بـ Pi.','دليل متاجر','غير موثّق بعد: لا رابط مباشر موثّق عندنا — بانتظار رابطه من Pi Browser.'),
 ('Zypto','خدمات دفع فواتير وبطاقات هدايا وشحن بـ Pi حسب ادعائه.','خدمات','غير موثّق عندنا: ادعاءات متضاربة عن توفر Pi وانتظار تحقق KYB — لا تستورد محفظتك قبل التأكد الرسمي.')
) as v(name, description, category, warning_reason)
where not exists (select 1 from stores st where st.name = v.name);

-- Deeper search checked live 2027-01-01 (stores/services only):
insert into stores (name, description, category, country_code, country_name, city, url, source_url, verified, status) values
 ('Topup Pi','شحن هواتف وبطاقات هدايا وeSIM بـ Pi — متجر رقمي Mainnet، تسليم فوري.','خدمات','GLOBAL','عالمي',null,'https://www.topuppi.com/','https://www.topuppi.com/about',true,'approved'),
 ('Servers Pi Hosting','استضافة VPS واستضافة مشتركة تُدفع بـ Pi عبر Pi SDK.','خدمات','GLOBAL','عالمي',null,'https://www.serverspi.com/','https://www.serverspi.com/about.php?lang=en',true,'approved'),
 ('Zynmart','سوق إلكتروني متعدد البائعين على Pi Mainnet مع ضمان تسليم — جديد، تحقق من البائع والسعر قبل الدفع.','تسوق','GLOBAL','عالمي',null,'https://zynmart3401.pinet.com','https://devspot.app/projects/zynmart',true,'approved')
on conflict (url) do nothing;

insert into stores (name, description, category, country_code, country_name, city, url, source_url, verified, status, warning_reason)
select v.name, v.description, v.category, 'GLOBAL', 'عالمي', null, null, null, false, 'unverified', v.warning_reason
from (values
 ('Pitogo Travel','حجز سفر وفنادق وسيارات بـ Pi حسب ادعائه.','خدمات','غير موثّق عندنا: يصف نفسه تطبيق Mainnet غير موثّق قيد التحقق، وفيه نظام كسب Pi اجتماعي — تحقق قبل أي دفع.'),
 ('IPM Marketplace','سوق هندي للسلع بـ Pi.','تسوق','غير مفتوح بـ Pi حقيقي: موقعه يقول Beta على Testnet ومنتجات تجريبية بـ Test Pi فقط — انتظر Mainnet.'),
 ('FCN Mart','سوق إندونيسي متعدد البائعين على Mainnet.','تسوق','غير موثّق: يسعّر بـ GCV غير الرسمي وتطبيق غير موثّق من Pi — تحقق من السعر والبائع قبل أي دفع.'),
 ('168pi Shopping Mall','مول تسوق صيني بـ Pi ظهر في هاكاثون Pi.','تسوق','غير موثّق بعد: لا رابط مباشر موثّق عندنا — بانتظار رابطه من Pi Browser.'),
 ('Bharat Shopping Mart (BSM)','كان سوق سلع وخدمات هنديًا بـ Pi، فائز هاكاثون فيفري 2024.','تسوق','متوقف ظاهريًا: نطاقه الرئيسي منتهي التسجيل عند فحصنا 2027-01-01 — لا ترسل Pi.'),
 ('EasyGoods','تطبيق تجارة محلية، تنويه شرفي هاكاثون Pi Commerce 2024.','دليل متاجر','غير موثّق: لا أثر حيّ مؤكد بعد 2024 ولا رابط موثّق عندنا.'),
 ('City for Pi','تطبيق تجارة محلية، تنويه شرفي هاكاثون Pi Commerce 2024.','دليل متاجر','غير موثّق: لا أثر حيّ مؤكد بعد 2024 ولا رابط موثّق عندنا.'),
 ('Jara Mart','سوق إندونيسي قيد البناء لـ Pi.','تسوق','غير مكتمل: مستودعه من نوفمبر 2026 ويقول النسخة الكاملة قريبًا — انتظر الإطلاق.'),
 ('GEEKSAN','اسم سوق صيني ظهر في قوائم هاكاثون Pi.','تسوق','غير موثّق: لا أثر مؤكد لمتجر يعمل ولا رابط موثّق عندنا.')
) as v(name, description, category, warning_reason)
where not exists (select 1 from stores st where st.name = v.name);

-- Pi Directory screenshots 2027-01-01 (M=Mainnet verified, T=Testnet warning):
insert into stores (name, description, category, country_code, country_name, city, url, source_url, verified, status) values
 ('KaPioneeR','سوق متعدد البائعين وخدمات بـ Pi — Mainnet في دليل Pi، الموقع حيّ عند الفحص.','تسوق','GLOBAL','عالمي',null,'https://kapioneer.com','https://kapioneer.com',true,'approved'),
 ('boostr.','شحن وبطاقات هدايا وeSIM وفواتير بـ Pi — Mainnet في دليل Pi، الموقع حيّ عند الفحص.','خدمات','GLOBAL','عالمي',null,'https://boostr.space','https://boostr.space/about',true,'approved')
on conflict (url) do nothing;
insert into stores (name, description, category, country_code, country_name, city, url, source_url, verified, status)
select v.name, v.description, v.category, 'GLOBAL','عالمي',null,null,'Pi Directory screenshot 2027-01-01 (Mainnet badge); open via Pi Browser',true,'approved'
from (values
 ('BSMonPi','سوق سلع وخدمات هندي بـ Pi — Mainnet في دليل Pi، افتحه من Pi Browser.','تسوق'),
 ('1pi Mall','مول سلع تُشترى بـ Pi — Mainnet في دليل Pi، افتحه من Pi Browser.','تسوق'),
 ('MyFestMap','خريطة أعمال محلية تتعامل بـ Pi — Mainnet في دليل Pi، افتحه من Pi Browser.','دليل متاجر'),
 ('Indo Digitalpi Indonesia','سوق إندونيسي للسلع والخدمات بـ Pi — Mainnet في دليل Pi، افتحه من Pi Browser.','تسوق')
) as v(name,description,category)
where not exists (select 1 from stores st where st.name=v.name);
-- move previously unverified 1Pi Mall/MyFestMap/Bharat to verified successors:
update stores set status='approved', verified=true, warning_reason=null where name in ('1Pi Mall','MyFestMap');
delete from stores where name='Bharat Shopping Mart (BSM)' and status='unverified';
insert into stores (name, description, category, country_code, country_name, city, url, source_url, verified, status, warning_reason)
select v.name, v.description, v.category,'GLOBAL','عالمي',null,null,null,false,'unverified',v.warning_reason
from (values
 ('GCV SHOPPING MALL','مول ظهر في دليل Pi بشارة T.','تسوق','Testnet فقط ويسعّر بـ GCV غير الرسمي — لا Pi حقيقي هنا.'),
 ('BenzConnet','سوق فاخر مزعوم بشارة T.','تسوق','Testnet فقط — لا Pi حقيقي.'),
 ('E-marketpi','سوق رقمي بشارة T.','تسوق','Testnet فقط — لا Pi حقيقي هنا بعد.'),
 ('CTF marketplace','سوق عقارات بشارة T.','تسوق','Testnet فقط — لا Pi حقيقي هنا بعد.'),
 ('local store','عروض محلية بشارة T.','دليل متاجر','Testnet فقط — لا Pi حقيقي هنا بعد.'),
 ('تطبيقات علامات مقلّدة (Testnet)','SAMSUNG/TOYOTA/BENTLEY/PORSCHE وطيران وبنوك بشارة T.','تسوق','ليست العلامات الحقيقية: انتحال أسماء شركات عالمية على Testnet — لا ترسل Pi ولا بياناتك.')
) as v(name,description,category,warning_reason)
where not exists (select 1 from stores st where st.name=v.name);

-- Optional rating of the Pi stores directory service (voluntary, never gated, no reward).
-- One rating per anonymous device user, updatable; average shown only from real ratings.
create table if not exists directory_ratings (
  user_id uuid primary key references users(id) on delete cascade,
  stars int not null check (stars between 1 and 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
-- Map coordinates (city/country level only where known; global stores stay null = no pin, listed separately):
alter table stores add column if not exists lat numeric(9,6);
alter table stores add column if not exists lng numeric(9,6);
alter table stores add column if not exists geo_level text;
update stores set lat=35.6969,lng=-0.6331,geo_level='مدينة: وهران' where name='خدماتي Khadamati';
update stores set lat=7.9465,lng=-1.0232,geo_level='دولة: غانا' where name='Daabia Mall';
update stores set lat=45.9432,lng=24.9668,geo_level='دولة: رومانيا' where name='Topup Pi';
update stores set lat=12.8797,lng=121.7740,geo_level='دولة: الفلبين' where name='KaPioneeR';
update stores set lat=20.5937,lng=78.9629,geo_level='دولة: الهند' where name='BSMonPi';
update stores set lat=-0.7893,lng=113.9213,geo_level='دولة: إندونيسيا' where name='Indo Digitalpi Indonesia';

-- Review fixes 2027-01-01 (idempotent, safe to re-run on existing DB):
update stores set url='https://daabiamall.com/', source_url='https://daabiamall.com/' where name='Daabia Mall';
update stores set url=null, source_url=null where name='PiChain Mall' and status='unverified';
update stores set country_code='GH', country_name='غانا' where name='Daabia Mall';
update stores set country_code='RO', country_name='رومانيا' where name='Topup Pi';
update stores set country_code='PH', country_name='الفلبين' where name='KaPioneeR';
update stores set country_code='IN', country_name='الهند' where name='BSMonPi';
update stores set country_code='ID', country_name='إندونيسيا' where name='Indo Digitalpi Indonesia';

-- Product cards: stock + Boost featured flag (idempotent migration):
alter table listings add column if not exists stock_quantity int not null default 1;

-- Offers (idempotent migration; run on soukdz_testnet before/with deploy):
alter table listings add column if not exists old_price_dzd numeric(14,2);

-- «أبحث عن…» reverse-demand posts (buyers post what they want; 30-day expiry):
create table if not exists wanted_posts (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references users(id) on delete cascade,
  title text not null check (char_length(title) between 3 and 120),
  description text not null default '',
  category text not null check (category in ('cars','phones','realestate','clothes','furniture','electronics','services','other')),
  budget_dzd numeric(14,2) check (budget_dzd is null or budget_dzd > 0),
  budget_pi numeric(18,6) check (budget_pi is null or budget_pi > 0),
  country_code text not null default 'DZ',
  wilaya text not null,
  city text,
  phone text not null,                      -- masked in list API, full only in detail
  status text not null default 'active' check (status in ('active','fulfilled','removed','expired')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days'
);
create index if not exists wanted_active_idx on wanted_posts(status, created_at desc);
create index if not exists wanted_buyer_idx on wanted_posts(buyer_id, status);

-- Directory trust data: last-verified date per store + user store reports.
-- The 17 verified stores below were checked on 2027-01-01 (live sites / Pi Directory
-- Mainnet badges); date only those names, never future stores by blanket update.
alter table stores add column if not exists last_verified_at timestamptz;
update stores set last_verified_at = '2027-01-01T00:00:00Z'
where last_verified_at is null and verified = true and status = 'approved'
  and name in ('خدماتي Khadamati','Map of Pi','PyNook','GPM GlobalPiMarket','Piketplace (Pi Marketplace)',
    'Daabia Mall','Watugot','Starmax','Topup Pi','Servers Pi Hosting','Zynmart','KaPioneeR','boostr.',
    'BSMonPi','1pi Mall','MyFestMap','Indo Digitalpi Indonesia');
create table if not exists store_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid references users(id) on delete set null,
  store_id uuid references stores(id) on delete set null,
  store_name text not null check (char_length(store_name) between 2 and 80),
  reason text not null check (reason in ('not_accepting_pi','scam','closed','wrong_link','other')),
  details text not null default '',
  status text not null default 'open' check (status in ('open','reviewed','dismissed')),
  created_at timestamptz not null default now(),
  unique (reporter_id, store_name)
);
create index if not exists store_reports_open_idx on store_reports(status, created_at desc);

-- Piket-inspired original (idempotent migration; run on soukdz_testnet before/with deploy):
alter table listings add column if not exists is_digital boolean not null default false;
alter table listings add column if not exists delivery_zones text[] not null default '{}';
alter table listings add column if not exists delivery_fee_dzd numeric(14,2);
alter table listings add column if not exists seller_pledge boolean not null default false;
create index if not exists listings_digital_idx on listings(is_digital, status, created_at desc);

-- Persistent rate limiting (phone reveal, listing/store/report creation).
-- api/_lib.js also auto-creates this on first use; keep both in sync.
create table if not exists rate_limit_events (
  id bigserial primary key,
  bucket_key text not null,               -- sha256(action:user:ip), no raw IP stored
  action text not null,
  created_at timestamptz not null default now()
);
create index if not exists rate_limit_events_idx
  on rate_limit_events(action, bucket_key, created_at desc);

-- Pi login (Testnet Preview only; api/_lib.js also auto-adds these columns).
alter table users add column if not exists pi_uid text;
alter table users add column if not exists pi_verified_at timestamptz;
create unique index if not exists users_pi_uid_unique_idx
  on users(pi_uid) where pi_uid is not null;
