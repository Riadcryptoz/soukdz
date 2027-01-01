const { getSql, ensureUser, isUuid, checkRateLimit, sendRateLimited } = require('./_lib');
const REASONS=['fraud','prohibited','misleading_price','duplicate','other'];
module.exports = async (req, res) => {
  try{
    const sql=getSql(); if(!sql) return res.status(503).json({error:'database_not_configured'});
    if(req.method!=='POST') return res.status(405).json({error:'method_not_allowed'});
    const user=await ensureUser(sql,req); if(!user) return res.status(401).json({error:'device_token_required'});
    const b=req.body||{};
    if(!REASONS.includes(b.reason)) return res.status(400).json({error:'reason_required',reasons:REASONS});
    if(!isUuid(b.listingId)) return res.status(400).json({error:'listingId'});
    if(typeof b.details!=='undefined' && typeof b.details!=='string') return res.status(400).json({error:'details'});
    const rows=await sql`select seller_id from listings where id=${b.listingId} and status='active'`;
    if(!rows.length) return res.status(404).json({error:'not_found'});
    if(rows[0].seller_id===user.id) return res.status(403).json({error:'cannot_report_own_listing'});
    const rl=await checkRateLimit(sql,req,user,'listing_report',10,3600);
    if(!rl.allowed) return sendRateLimited(res,rl);
    await sql`insert into reports(reporter_id,listing_id,reason,details) values(${user.id},${b.listingId},${b.reason},${String(b.details||'').slice(0,500)}) on conflict do nothing`;
    return res.status(201).json({ok:true});
  }catch(e){ return res.status(500).json({error:'server_error'}); }
};
