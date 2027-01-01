const crypto = require('crypto');
let sqlFn = null;
// Vercel's Neon integration may point DATABASE_URL at the default `neondb`
// database. SoukDZ data lives in `soukdz_testnet`, so force that pathname
// (keeping host, credentials and query params such as sslmode intact).
function resolveDatabaseUrl(raw) {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    u.pathname = '/soukdz_testnet';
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
async function ensureUser(sql, req) {
  const token = req.headers['x-device-token'];
  if (!token || String(token).length < 16) return null;
  const h = hashToken(token);
  const rows = await sql`insert into users (device_token_hash) values (${h})
    on conflict (device_token_hash) do update set device_token_hash = excluded.device_token_hash
    returning id, pi_username`;
  return rows[0];
}
function validateListing(b) {
  const errs = [];
  if (!b || typeof b.title !== 'string' || b.title.trim().length < 3 || b.title.trim().length > 120) errs.push('title');
  if (!b || !b.category) errs.push('category');
  if (!b || !b.wilaya) errs.push('wilaya');
  if (!b || String(b.phone||'').replace(/\D/g,'').length < 9) errs.push('phone');
  const price = Number(b && b.price);
  if (!(price > 0)) errs.push('price');
  const pricePi = (b && b.pricePi != null && b.pricePi !== '') ? Number(b.pricePi) : null;
  if (pricePi != null && !(pricePi > 0)) errs.push('pricePi');
  // Offer old price: only a real previous price strictly above current price.
  const oldPrice = (b && b.oldPrice != null && b.oldPrice !== '') ? Number(b.oldPrice) : null;
  if (oldPrice != null && !(oldPrice > price)) errs.push('oldPrice');
  let stock = (b && b.stock != null) ? parseInt(b.stock, 10) : 1;
  if (!Number.isInteger(stock) || stock < 0 || stock > 100000) errs.push('stock');
  // Piket-inspired original: digital flag, delivery zones/fees, seller pledge.
  const isDigital = !!(b && (b.isDigital === true || b.digital === true));
  let deliveryZones = [];
  const rawZones = b && b.deliveryZones;
  const zoneList = Array.isArray(rawZones) ? rawZones : (typeof rawZones === 'string' ? rawZones.split(/[,،;]/) : []);
  for (const z of zoneList) {
    const zone = String(z || '').trim().slice(0, 60);
    if (zone.length >= 2 && !deliveryZones.includes(zone)) deliveryZones.push(zone);
    if (deliveryZones.length >= 10) break;
  }
  if (!isDigital && rawZones != null && rawZones !== '' && !deliveryZones.length) errs.push('deliveryZones');
  let deliveryFee = (b && b.deliveryFee != null && b.deliveryFee !== '') ? Number(b.deliveryFee) : null;
  if (deliveryFee != null && !(deliveryFee >= 0)) errs.push('deliveryFee');
  if (isDigital) { deliveryZones = []; deliveryFee = null; }
  const sellerPledge = !!(b && b.sellerPledge === true);
  if (!sellerPledge) errs.push('sellerPledge');
  const photos = Array.isArray(b && b.photos) ? b.photos.slice(0,5) : [];
  for (const p of photos) {
    if (typeof p !== 'string' || !p.startsWith('data:image/') || p.length > 480000) { errs.push('photo_too_large'); break; }
  }
  return { errs, photos, price, pricePi, oldPrice, stock, isDigital, deliveryZones, deliveryFee, sellerPledge };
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
    mine: !!r.mine, photos:r.photos||[], stock:(r.stock_quantity==null?1:Number(r.stock_quantity)),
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
  return { limit, offset };
}
// Store suggestion: must affirm Pi acceptance (checkbox or explicit Pi mention), real desc.
function validateStoreSuggestion(b){
  const errs = [];
  const name = String((b&&b.name)||'').trim(), url = String((b&&b.url)||'').trim(), desc = String((b&&b.desc)||'').trim();
  if (name.length < 2 || name.length > 80) errs.push('name');
  if (!/^https:\/\/[^\s]+\.[^\s]+$/.test(url) || url.length > 300) errs.push('url');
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
  if (!b || typeof b.title !== 'string' || b.title.trim().length < 3 || b.title.trim().length > 120) errs.push('title');
  if (!b || !WANTED_CATEGORIES.includes(b.category)) errs.push('category');
  if (!b || !b.wilaya || String(b.wilaya).length > 60) errs.push('wilaya');
  if (!b || String(b.phone || '').replace(/\D/g, '').length < 9) errs.push('phone');
  const budgetDzd = (b && b.budgetDzd != null && b.budgetDzd !== '') ? Number(b.budgetDzd) : null;
  if (budgetDzd != null && !(budgetDzd > 0)) errs.push('budgetDzd');
  const budgetPi = (b && b.budgetPi != null && b.budgetPi !== '') ? Number(b.budgetPi) : null;
  if (budgetPi != null && !(budgetPi > 0)) errs.push('budgetPi');
  return { errs, budgetDzd, budgetPi };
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
module.exports = { getSql, resolveDatabaseUrl, ensureUser, validateListing, publicListing, maskPhone, clampPagination, validateStoreSuggestion, hashToken, validateDirectoryStars, directoryRatingSummary, WANTED_CATEGORIES, validateWanted, publicWanted, STORE_REPORT_REASONS, validateStoreReport };
