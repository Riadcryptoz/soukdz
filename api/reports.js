const { getSql, ensureUser } = require('./_lib');
const REASONS=['fraud','prohibited','misleading_price','duplicate','other'];
module.exports = async (req, res) => {
  const sql=getSql(); if(!sql) return res.status(503).json({error:'database_not_configured'});
  if(req.method!=='POST') return res.status(405).json({error:'method_not_allowed'});
  const user=await ensureUser(sql,req); if(!user) return res.status(401).json({error:'device_token_required'});
  const b=req.body||{}; const reason=REASONS.includes(b.reason)?b.reason:'other';
  if(!b.listingId) return res.status(400).json({error:'listingId'});
  await sql`insert into reports(reporter_id,listing_id,reason,details) values(${user.id},${b.listingId},${reason},${String(b.details||'').slice(0,500)}) on conflict do nothing`;
  return res.status(201).json({ok:true});
};
