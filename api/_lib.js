const crypto = require('crypto');
let sqlFn = null;
let rateTableReady = null;
// Vercel's Neon integration may point DATABASE_URL at the default `neondb`
// database. SoukDZ data lives in `soukdz_testnet`, so force that pathname
// (keeping host, credentials and query params such as sslmode intact).
function resolveDatabaseUrl(raw) {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (process.env.VERCEL_ENV === 'production') {
      if (u.pathname === '/soukdz_testnet' || u.pathname === '/neondb') return null;
    } else u.pathname = '/soukdz_testnet';
    return u.toString();
  } catch (e) { return null; }
}
function getSql() {
  const url = resolveDatabaseUrl(process.env.DATABASE_URL);
  if (!url) return null;
  if (!sqlFn) { const { neon } = require('@neondatabase/serverless'); sqlFn = neon(url); }
  return sqlFn;
}
function hashToken(t){ return crypto.createHash('sha256').update(String(t)).digest('hex'); }

const LISTING_CATEGORIES = ['cars','phones','realestate','clothes','furniture','electronics','services','other'];
const WILAYAS = ["أدرار","الشلف","الأغواط","أم البواقي","باتنة","بجاية","بسكرة","بشار","البليدة","البويرة","تمنراست","تبسة","تلمسان","تيارت","تيزي وزو","الجزائر","الجلفة","جيجل","سطيف","سعيدة","سكيكدة","سيدي بلعباس","عنابة","قالمة","قسنطينة","المدية","مستغانم","المسيلة","معسكر","ورقلة","وهران","البيض","إليزي","برج بوعريريج","بومرداس","الطارف","تندوف","تيسمسيلت","الوادي","خنشلة","سوق أهراس","تيبازة","ميلة","عين الدفلى","النعامة","عين تموشنت","غرداية","غليزان","تيميمون","برج باجي مختار","أولاد جلال","بني عباس","عين صالح","عين قزام","تقرت","جانت","المغير","المنيعة"];
const CONDITIONS = ['مستعمل','جديد'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function isUuid(v){ return typeof v === 'string' && UUID_RE.test(v); }
function isValidDeviceToken(t){ return typeof t === 'string' && t.length >= 16 && t.length <= 128 && /^[A-Za-z0-9._-]+$/.test(t); }
function finiteNumber(v, min, max){
  if (v == null || v === '' || typeof v === 'boolean') return null;
  const n = Number(v);
  return (Number.isFinite(n) && n >= min && n <= max) ? n : NaN;
}
function validPhone(v){
  if (typeof v !== 'string' || v.length > 24 || !/^\+?[0-9\s().-]+$/.test(v.trim())) return null;
  const digits = v.replace(/\D/g,'');
  return (digits.length >= 9 && digits.length <= 15) ? v.trim() : null;
}
function cleanText(v, max){ return typeof v === 'string' ? v.trim().slice(0, max) : ''; }
function escapeLike(q){ return String(q || '').replace(/[\\%_]/g, '\\$&'); }
// Strict photo data URLs only. Reject SVG/HTML/polyglot payloads and verify
// the decoded magic bytes match the declared raster type (stored-XSS guard).
const PHOTO_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/;
function isValidPhoto(p){
  if (typeof p !== 'string' || p.length > 480000) return false;
  const m = PHOTO_RE.exec(p);
  if (!m || m[2].length % 4 !== 0) return false;
  let head;
  try { head = Buffer.from(m[2].slice(0, 32), 'base64'); } catch(e){ return false; }
  if (m[1] === 'jpeg') return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
  if (m[1] === 'png') return head.length >= 8 && head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 && head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a;
  return head.length >= 12 && head.toString('ascii',0,4) === 'RIFF' && head.toString('ascii',8,12) === 'WEBP';
}
function requestIp(req){
  const h = (req && req.headers) || {};
  const parts = String(h['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean);
  return (String(h['x-real-ip'] || '').trim() || parts[parts.length - 1] || '').slice(0, 64) || 'unknown';
}
// Persistent rate limiting (serverless instances share Neon). Key combines
// the authenticated device user with a hashed IP so minting fresh device
// tokens from one address does not reset the budget. Table auto-creates on
// first use; db/schema.sql carries the same DDL for explicit migration.
async function checkRateLimit(sql, req, user, action, limit, windowSeconds){
  if (!rateTableReady) {
    rateTableReady = (async () => {
      await sql`create table if not exists rate_limit_events (
        id bigserial primary key, bucket_key text not null, action text not null,
        created_at timestamptz not null default now())`;
      await sql`create index if not exists rate_limit_events_idx
        on rate_limit_events(action, bucket_key, created_at desc)`;
    })().catch(e => { rateTableReady = null; throw e; });
  }
  await rateTableReady;
  if (Math.random() < 0.01) { try { await sql`delete from rate_limit_events where created_at < now() - interval '2 days'`; } catch(e){} }
  const who = user && user.id ? String(user.id) : 'anon';
  // Two budgets: per-account and per-IP. Minting fresh device tokens resets
  // only the account budget, never the IP budget.
  const userRl = await rateBucket(sql, action, 'user:' + who, limit, windowSeconds);
  if (!userRl.allowed) return userRl;
  const ipRl = await rateBucket(sql, action, 'ip:' + requestIp(req), limit, windowSeconds);
  if (!ipRl.allowed) return ipRl;
  return { allowed: true, limit, remaining: Math.min(userRl.remaining, ipRl.remaining), retryAfterSeconds: 0 };
}
async function rateBucket(sql, action, scope, limit, windowSeconds){
  const bucket = hashToken(action + ':' + scope);
  const rows = await sql`
    with guard as (select pg_advisory_xact_lock(hashtextextended(${bucket}, 0)) as locked),
    recent as (
      select count(*)::int as n from rate_limit_events, guard
      where action = ${action} and bucket_key = ${bucket}
        and created_at > now() - (${windowSeconds}::int * interval '1 second')),
    inserted as (
      insert into rate_limit_events (bucket_key, action)
      select ${bucket}, ${action} from recent where n < ${limit}
      returning id)
    select (select n from recent) as n, exists(select 1 from inserted) as allowed`;
  const n = rows.length ? Number(rows[0].n) : 0;
  const allowed = !!(rows.length && rows[0].allowed);
  return { allowed, limit, remaining: Math.max(0, limit - n - (allowed ? 1 : 0)), retryAfterSeconds: allowed ? 0 : windowSeconds };
}
function sendRateLimited(res, rl){
  if (res.setHeader) res.setHeader('Retry-After', String(rl.retryAfterSeconds || 60));
  return res.status(429).json({ error: 'rate_limited', retryAfterSeconds: rl.retryAfterSeconds || 60 });
}
async function ensureUser(sql, req) {
  const token = req.headers && req.headers['x-device-token'];
  if (!isValidDeviceToken(token)) return null;
  const h = hashToken(token);
  const rows = await sql`insert into users (device_token_hash) values (${h})
    on conflict (device_token_hash) do update set device_token_hash = excluded.device_token_hash
    returning id, pi_username`;
  return rows[0];
}
function validateListing(b) {
  const errs = [];
  b = (b && typeof b === 'object') ? b : {};
  const title = cleanText(b.title, 121);
  if (title.length < 3 || title.length > 120) errs.push('title');
  const desc = typeof b.desc === 'string' ? b.desc.trim() : '';
  if (typeof b.desc !== 'undefined' && (typeof b.desc !== 'string' || desc.length > 2000)) errs.push('desc');
  const category = LISTING_CATEGORIES.includes(b.category) ? b.category : null;
  if (!category) errs.push('category');
  const wilaya = WILAYAS.includes(b.wilaya) ? b.wilaya : null;
  if (!wilaya) errs.push('wilaya');
  const city = cleanText(b.city, 61);
  if (typeof b.city !== 'undefined' && b.city !== null && (typeof b.city !== 'string' || city.length > 60)) errs.push('city');
  const phone = validPhone(b.phone);
  if (!phone) errs.push('phone');
  const condition = CONDITIONS.includes(b.condition) ? b.condition : (b.condition == null ? 'مستعمل' : null);
  if (!condition) errs.push('condition');
  const country = b.country == null ? 'DZ' : String(b.country).toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) errs.push('country');
  const price = finiteNumber(b.price, 0.01, 999999999999);
  if (price == null || Number.isNaN(price)) errs.push('price');
  const pricePi = (b.pricePi != null && b.pricePi !== '') ? finiteNumber(b.pricePi, 0.000001, 1000000000) : null;
  if (Number.isNaN(pricePi)) errs.push('pricePi');
  // Offer old price: only a real previous price strictly above current price.
  const oldPrice = (b.oldPrice != null && b.oldPrice !== '') ? finiteNumber(b.oldPrice, 0.01, 999999999999) : null;
  if (Number.isNaN(oldPrice) || (oldPrice != null && !(oldPrice > price))) errs.push('oldPrice');
  let stock = (b.stock != null && b.stock !== '') ? Number(b.stock) : 1;
  if (!Number.isInteger(stock) || stock < 0 || stock > 100000) errs.push('stock');
  // Piket-inspired original: digital flag, delivery zones/fees, seller pledge.
  const isDigital = !!(b.isDigital === true || b.digital === true);
  let deliveryZones = [];
  const rawZones = b.deliveryZones;
  const zoneList = Array.isArray(rawZones) ? rawZones : (typeof rawZones === 'string' ? rawZones.split(/[,،;]/) : []);
  if (rawZones != null && !Array.isArray(rawZones) && typeof rawZones !== 'string') errs.push('deliveryZones');
  if (Array.isArray(rawZones) && rawZones.length > 10) errs.push('deliveryZones');
  for (const z of zoneList) {
    if (typeof z !== 'string' || z.trim().length > 60) { errs.push('deliveryZones'); break; }
    const zone = z.trim();
    if (zone.length >= 2 && !deliveryZones.includes(zone) && deliveryZones.length < 10) deliveryZones.push(zone);
  }
  if (!isDigital && rawZones != null && rawZones !== '' && !deliveryZones.length && !errs.includes('deliveryZones')) errs.push('deliveryZones');
  let deliveryFee = (b.deliveryFee != null && b.deliveryFee !== '') ? finiteNumber(b.deliveryFee, 0, 999999999999) : null;
  if (Number.isNaN(deliveryFee)) errs.push('deliveryFee');
  if (isDigital) { deliveryZones = []; deliveryFee = null; }
  const sellerPledge = b.sellerPledge === true;
  if (!sellerPledge) errs.push('sellerPledge');
  let photos = [];
  if (typeof b.photos !== 'undefined' && !Array.isArray(b.photos)) errs.push('photo_too_large');
  else {
    photos = Array.isArray(b.photos) ? b.photos : [];
    if (photos.length > 5 || photos.some(p => !isValidPhoto(p))) errs.push('photo_too_large');
  }
  return { errs, photos, price, pricePi, oldPrice, stock, isDigital, deliveryZones, deliveryFee, sellerPledge,
    title, desc, category, wilaya, city: city || null, phone, condition, country };
}
// Phone is private in list responses: masked there, full only in detail (publicListingDetail).
function maskPhone(phone){
  const d = String(phone||'').replace(/\D/g,'');
  if (d.length < 5) return '•••';
  return d.slice(0,2) + '••••••' + d.slice(-2);
}
function publicListing(r, opts){
  const detail = !!(opts && opts.detail);
  return { id:r.id, title:r.title, desc:r.description, category:r.category,
    price:Number(r.price_dzd ?? r.price_pi ?? 0), oldPrice:(r.old_price_dzd!=null && Number(r.old_price_dzd)>Number(r.price_dzd))?Number(r.old_price_dzd):null, pricePi:r.price_pi?Number(r.price_pi):null,
    negotiable:!!r.negotiable, condition:r.condition, country:r.country_code,
    wilaya:r.wilaya, city:r.city,
    phone: detail ? r.phone : null, phoneMasked: maskPhone(r.phone),
    mine: !!r.mine, photos:(Array.isArray(r.photos)?r.photos.filter(isValidPhoto):[]).slice(0, detail ? 5 : 1),
    photoCount:(r.photo_count!=null?Number(r.photo_count):(Array.isArray(r.photos)?r.photos.length:0)), stock:(r.stock_quantity==null?1:Number(r.stock_quantity)),
    featured: !!(r.featured_until && new Date(r.featured_until) > new Date()), featuredUntil:r.featured_until||null,
    seller:r.pi_username||null, sellerVerified:!!r.pi_username, sellerRating:null, sellerRatingCount:0,
    isDigital:!!r.is_digital, deliveryZones:Array.isArray(r.delivery_zones)?r.delivery_zones:[],
    deliveryFee:(r.delivery_fee_dzd==null?null:Number(r.delivery_fee_dzd)), sellerPledge:!!r.seller_pledge,
    // Opaque stable shop key: groups a seller's listings without exposing seller_id.
    sellerKey: r.seller_id ? 's-' + hashToken('soukdz-seller:' + r.seller_id).slice(0, 16) : null,
    createdAt:r.created_at, expiresAt:r.expires_at };
}
function clampPagination(query){
  const q = query || {};
  let limit = parseInt(q.limit, 10); if (!Number.isFinite(limit)) limit = 24;
  limit = Math.min(50, Math.max(1, limit));
  let offset = parseInt(q.offset, 10); if (!Number.isFinite(offset) || offset < 0) offset = 0;
  offset = Math.min(offset, 10000);
  return { limit, offset };
}
// Store suggestion: must affirm Pi acceptance (checkbox or explicit Pi mention), real desc.
function validateStoreSuggestion(b){
  const errs = [];
  const name = String((b&&b.name)||'').trim(), url = String((b&&b.url)||'').trim(), desc = String((b&&b.desc)||'').trim();
  if (name.length < 2 || name.length > 80) errs.push('name');
  let parsedUrl = null;
  try { parsedUrl = new URL(url); } catch(e) {}
  if (!parsedUrl || parsedUrl.protocol !== 'https:' || parsedUrl.username || parsedUrl.password ||
      !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(parsedUrl.hostname) || url.length > 300) errs.push('url');
  if (desc.length < 10 || desc.length > 400) errs.push('desc');
  const mentionsPi = /(^|[^a-z])pi([^a-z]|$)/i.test(name + ' ' + desc + ' ' + url);
  if (!(b && b.acceptsPi === true) && !mentionsPi) errs.push('acceptsPi');
  return { errs, name, url, desc };
}
// Directory rating: optional, honest 1-5 stars, never gated, no reward.
function validateDirectoryStars(v){
  const n = Number(v);
  return (Number.isInteger(n) && n >= 1 && n <= 5) ? n : null;
}
// Honest summary: zero real ratings -> null average (UI shows nothing, no fake score).
function directoryRatingSummary(count, avg){
  const c = Number(count) || 0;
  if (c <= 0) return { count: 0, average: null };
  return { count: c, average: Math.round(Number(avg) * 10) / 10 };
}
// «أبحث عن…» reverse-demand post: buyer states what they want; budget optional
// (DZD and/or Pi), phone required for seller contact, masked in list responses.
const WANTED_CATEGORIES = ['cars','phones','realestate','clothes','furniture','electronics','services','other'];
function validateWanted(b) {
  const errs = [];
  b = (b && typeof b === 'object') ? b : {};
  const title = cleanText(b.title, 121);
  if (title.length < 3 || title.length > 120) errs.push('title');
  const desc = typeof b.desc === 'string' ? b.desc.trim() : '';
  if (typeof b.desc !== 'undefined' && (typeof b.desc !== 'string' || desc.length > 1000)) errs.push('desc');
  const category = WANTED_CATEGORIES.includes(b.category) ? b.category : null;
  if (!category) errs.push('category');
  const wilaya = WILAYAS.includes(b.wilaya) ? b.wilaya : null;
  if (!wilaya) errs.push('wilaya');
  const city = cleanText(b.city, 61);
  if (typeof b.city !== 'undefined' && b.city !== null && (typeof b.city !== 'string' || city.length > 60)) errs.push('city');
  const phone = validPhone(b.phone);
  if (!phone) errs.push('phone');
  const country = b.country == null ? 'DZ' : String(b.country).toUpperCase();
  if (!/^[A-Z]{2}$/.test(country)) errs.push('country');
  const budgetDzd = (b.budgetDzd != null && b.budgetDzd !== '') ? finiteNumber(b.budgetDzd, 0.01, 999999999999) : null;
  if (Number.isNaN(budgetDzd)) errs.push('budgetDzd');
  const budgetPi = (b.budgetPi != null && b.budgetPi !== '') ? finiteNumber(b.budgetPi, 0.000001, 1000000000) : null;
  if (Number.isNaN(budgetPi)) errs.push('budgetPi');
  return { errs, budgetDzd, budgetPi, title, desc, category, wilaya, city: city || null, phone, country };
}
function publicWanted(r, opts) {
  const detail = !!(opts && opts.detail);
  return { id: r.id, title: r.title, desc: r.description, category: r.category,
    budgetDzd: r.budget_dzd != null ? Number(r.budget_dzd) : null,
    budgetPi: r.budget_pi != null ? Number(r.budget_pi) : null,
    country: r.country_code, wilaya: r.wilaya, city: r.city,
    phone: detail ? r.phone : null, phoneMasked: maskPhone(r.phone),
    mine: !!r.mine, buyer: r.pi_username || null, buyerVerified: !!r.pi_username,
    createdAt: r.created_at, expiresAt: r.expires_at };
}
// Directory store report: reason required, store identified by name (seed-safe).
const STORE_REPORT_REASONS = ['not_accepting_pi','scam','closed','wrong_link','other'];
function validateStoreReport(b) {
  const errs = [];
  const storeName = String((b && b.storeName) || '').trim();
  if (storeName.length < 2 || storeName.length > 80) errs.push('storeName');
  if (!b || !STORE_REPORT_REASONS.includes(b.reason)) errs.push('reason');
  return { errs, storeName, reason: b && b.reason };
}
// Pi login (Testnet Preview only). The browser sends the short-lived Pi
// access token; identity is trusted only after Pi Platform API /v2/me
// verifies it server-side. PI_API_KEY is a server-only configuration gate:
// it is present only in Vercel Preview for the SoukDZ Testnet app, so a
// Production deployment (no Preview key / VERCEL_ENV=production) cannot
// enable this flow. The key itself is never sent to the browser and is not
// used as a substitute for the user's Bearer token on /me.
function piAuthConfigured(env){
  const e = env || process.env;
  return e.VERCEL_ENV === 'preview' && typeof e.PI_API_KEY === 'string' && e.PI_API_KEY.trim().length >= 16;
}
function parseBearerToken(req){
  const h = (req && req.headers) || {};
  const auth = String(h.authorization || h.Authorization || '');
  const m = /^Bearer\s+([^\s]+)$/i.exec(auth.trim());
  const token = m ? m[1] : String(((req && req.body) || {}).accessToken || '');
  return (token.length >= 20 && token.length <= 4096 && !/\s/.test(token)) ? token : null;
}
function validPiIdentity(v){
  if (!v || typeof v !== 'object') return null;
  const uid = String(v.uid == null ? '' : v.uid).trim();
  const username = String(v.username == null ? '' : v.username).trim();
  if (!/^[A-Za-z0-9._-]{1,128}$/.test(uid)) return null;
  if (!/^[A-Za-z0-9_.-]{1,64}$/.test(username)) return null;
  return { uid, username };
}
async function verifyPiAccessToken(accessToken, fetchImpl){
  const doFetch = fetchImpl || globalThis.fetch;
  if (typeof doFetch !== 'function') {
    const e = new Error('pi_auth_unavailable'); e.code = 'pi_auth_unavailable'; throw e;
  }
  let timer = null;
  let signal;
  if (typeof AbortController !== 'undefined') {
    const ctl = new AbortController();
    signal = ctl.signal;
    timer = setTimeout(() => ctl.abort(), 10000);
  }
  try {
    const r = await doFetch('https://api.minepi.com/v2/me', {
      method: 'GET',
      headers: { Authorization: 'Bearer ' + accessToken, Accept: 'application/json' },
      signal
    });
    if (r.status === 401 || r.status === 403) {
      const e = new Error('pi_auth_invalid'); e.code = 'pi_auth_invalid'; throw e;
    }
    if (!r.ok) {
      const e = new Error('pi_auth_unavailable'); e.code = 'pi_auth_unavailable'; throw e;
    }
    const identity = validPiIdentity(await r.json());
    if (!identity) {
      const e = new Error('pi_auth_invalid'); e.code = 'pi_auth_invalid'; throw e;
    }
    return identity;
  } catch (e) {
    if (e && (e.code === 'pi_auth_invalid' || e.code === 'pi_auth_unavailable')) throw e;
    const err = new Error('pi_auth_unavailable'); err.code = 'pi_auth_unavailable'; throw err;
  } finally {
    if (timer) clearTimeout(timer);
  }
}
let piColumnsReady = null;
async function ensurePiColumns(sql){
  if (!piColumnsReady) {
    piColumnsReady = (async () => {
      await sql`alter table users add column if not exists pi_uid text`;
      await sql`alter table users add column if not exists pi_verified_at timestamptz`;
      await sql`create unique index if not exists users_pi_uid_unique_idx on users(pi_uid) where pi_uid is not null`;
    })().catch(e => { piColumnsReady = null; throw e; });
  }
  return piColumnsReady;
}
async function linkPiUser(sql, deviceUser, piUser){
  await ensurePiColumns(sql);
  const currentRows = await sql`select id, pi_uid, pi_username, device_token_hash from users where id=${deviceUser.id}`;
  if (!currentRows.length) { const e = new Error('pi_account_conflict'); e.code = 'pi_account_conflict'; throw e; }
  const current = currentRows[0];
  if ((current.pi_uid && current.pi_uid !== piUser.uid) ||
      (current.pi_username && current.pi_username.toLowerCase() !== piUser.username.toLowerCase())) {
    const e = new Error('pi_account_conflict'); e.code = 'pi_account_conflict'; throw e;
  }
  const existingRows = await sql`select id, pi_uid, pi_username from users
    where pi_uid=${piUser.uid} or lower(pi_username)=lower(${piUser.username})
    order by (id=${current.id}) desc limit 1`;
  const existing = existingRows[0] || null;
  if (existing && ((existing.pi_uid && existing.pi_uid !== piUser.uid) ||
      (existing.pi_username && existing.pi_username.toLowerCase() !== piUser.username.toLowerCase()))) {
    const e = new Error('pi_account_conflict'); e.code = 'pi_account_conflict'; throw e;
  }
  if (!existing || existing.id === current.id) {
    const rows = await sql`update users set pi_uid=${piUser.uid}, pi_username=${piUser.username}, pi_verified_at=now()
      where id=${current.id} returning id, pi_username`;
    return { id: rows[0].id, username: rows[0].pi_username, merged: false };
  }
  // Same Pi account already linked on another device row: merge this
  // anonymous device row into the Pi row instead of losing its content.
  // Each step is idempotent enough that a retry after a partial failure
  // continues the merge; the device token moves last.
  const src = current.id, dst = existing.id;
  const queries = [sql`select pg_advisory_xact_lock(hashtextextended(${'pi-link:' + piUser.uid}, 0))`];
  queries.push(  sql`update listings set seller_id=${dst} where seller_id=${src}`);
  queries.push(  sql`update wanted_posts set buyer_id=${dst} where buyer_id=${src}`);
  queries.push(  sql`update stores set submitted_by=${dst} where submitted_by=${src}`);
  queries.push(  sql`insert into favorites (user_id, listing_id, created_at)
    select ${dst}, listing_id, created_at from favorites where user_id=${src}
    on conflict (user_id, listing_id) do nothing`);
  queries.push(  sql`delete from favorites where user_id=${src}`);
  queries.push(  sql`update reports set reporter_id=${dst} where reporter_id=${src}
    and not exists (select 1 from reports r2 where r2.reporter_id=${dst} and r2.listing_id=reports.listing_id)`);
  queries.push(  sql`delete from reports where reporter_id=${src}`);
  queries.push(  sql`update store_reports set reporter_id=${dst} where reporter_id=${src}
    and not exists (select 1 from store_reports s2 where s2.reporter_id=${dst} and s2.store_name=store_reports.store_name)`);
  queries.push(  sql`delete from store_reports where reporter_id=${src}`);
  queries.push(  sql`insert into directory_ratings (user_id, stars, created_at, updated_at)
    select ${dst}, stars, created_at, updated_at from directory_ratings where user_id=${src}
    on conflict (user_id) do nothing`);
  queries.push(  sql`delete from directory_ratings where user_id=${src}`);
  queries.push(  sql`update interactions set buyer_id=${dst} where buyer_id=${src}
    and not exists (select 1 from interactions i2 where i2.buyer_id=${dst} and i2.listing_id=interactions.listing_id)`);
  queries.push(  sql`update interactions set seller_id=${dst} where seller_id=${src}`);
  queries.push(  sql`delete from interactions where buyer_id=${src} or seller_id=${src}`);
  queries.push(  sql`update ratings set rater_id=${dst} where rater_id=${src}`);
  queries.push(  sql`update ratings set rated_id=${dst} where rated_id=${src}`);
  queries.push(  sql`delete from ratings where rater_id=${dst} and rated_id=${dst}`);
  queries.push(  sql`delete from users where id=${src}`);
  queries.push(sql`update users set device_token_hash=${current.device_token_hash},
      pi_uid=${piUser.uid}, pi_username=${piUser.username}, pi_verified_at=now()
    where id=${dst} returning id, pi_username`);
  let results;
  if (typeof sql.transaction === 'function') results = await sql.transaction(queries);
  else { results = []; for (const q of queries) results.push(await q); }
  const rows = results[results.length - 1];
  return { id: rows[0].id, username: rows[0].pi_username, merged: true };
}
module.exports = { getSql, resolveDatabaseUrl, ensureUser, validateListing, publicListing, maskPhone, clampPagination, validateStoreSuggestion, hashToken, validateDirectoryStars, directoryRatingSummary, WANTED_CATEGORIES, validateWanted, publicWanted, STORE_REPORT_REASONS, validateStoreReport, LISTING_CATEGORIES, WILAYAS, CONDITIONS, isUuid, isValidDeviceToken, isValidPhoto, escapeLike, checkRateLimit, sendRateLimited, requestIp, piAuthConfigured, parseBearerToken, validPiIdentity, verifyPiAccessToken, ensurePiColumns, linkPiUser };
