const { getSql, ensureUser, isUuid } = require('./_lib');
module.exports = async (req, res) => {
  try {
    const sql = getSql(); if (!sql) return res.status(503).json({error:'database_not_configured'});
    const user = await ensureUser(sql, req); if (!user) return res.status(401).json({error:'device_token_required'});
    if (req.method==='GET'){ const r=await sql`select listing_id from favorites where user_id=${user.id} limit 500`; return res.json({favorites:r.map(x=>x.listing_id)}); }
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
