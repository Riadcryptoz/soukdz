const { getSql, ensureUser, isUuid, hashToken, isValidDeviceToken, checkRateLimit, sendRateLimited } = require('./_lib');
module.exports = async (req, res) => {
  try {
    const sql = getSql(); if (!sql) return res.status(503).json({error:'database_not_configured'});
    if (req.method==='GET'){
      const token=req.headers&&req.headers['x-device-token'];
      if(!isValidDeviceToken(token)) return res.status(401).json({error:'device_token_required'});
      const u=await sql`select id from users where device_token_hash=${hashToken(token)}`;
      if(!u.length) return res.json({favorites:[]});
      const r=await sql`select listing_id from favorites where user_id=${u[0].id} limit 500`; return res.json({favorites:r.map(x=>x.listing_id)});
    }
    const rl0=await checkRateLimit(sql,req,null,'favorites_write_ip',60,3600);
    if(!rl0.allowed) return sendRateLimited(res,rl0);
    const user = await ensureUser(sql, req); if (!user) return res.status(401).json({error:'device_token_required'});
    const id = (req.body||{}).listingId;
    if (!isUuid(id)) return res.status(400).json({error:'listingId'});
    if (req.method==='POST'){
      const found=await sql`select id from listings where id=${id} and status='active'`;
      if(!found.length) return res.status(404).json({error:'not_found'});
      await sql`insert into favorites(user_id,listing_id) values(${user.id},${id}) on conflict do nothing`;
      return res.json({ok:true});
    }
    if (req.method==='DELETE'){ await sql`delete from favorites where user_id=${user.id} and listing_id=${id}`; return res.json({ok:true}); }
    return res.status(405).json({error:'method_not_allowed'});
  } catch(e){ return res.status(500).json({error:'server_error'}); }
};
