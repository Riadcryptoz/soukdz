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
  const photos = Array.isArray(b && b.photos) ? b.photos.slice(0,5) : [];
  for (const p of photos) {
    if (typeof p !== 'string' || !p.startsWith('data:image/') || p.length > 480000) { errs.push('photo_too_large'); break; }
  }
  return { errs, photos, price };
}
function publicListing(r){
  return { id:r.id, title:r.title, desc:r.description, category:r.category,
    price:Number(r.price_dzd ?? r.price_pi ?? 0), pricePi:r.price_pi?Number(r.price_pi):null,
    negotiable:!!r.negotiable, condition:r.condition, country:r.country_code,
    wilaya:r.wilaya, city:r.city, phone:r.phone, photos:r.photos||[],
    seller:r.pi_username||null, createdAt:r.created_at, expiresAt:r.expires_at };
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
module.exports = { getSql, resolveDatabaseUrl, ensureUser, validateListing, publicListing, hashToken, validateDirectoryStars, directoryRatingSummary };
