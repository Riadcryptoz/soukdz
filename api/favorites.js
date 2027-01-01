const { getSql, ensureUser } = require('./_lib');
module.exports = async (req, res) => {
  const sql = getSql(); if (!sql) return res.status(503).json({error:'database_not_configured'});
  const user = await ensureUser(sql, req); if (!user) return res.status(401).json({error:'device_token_required'});
  const id = (req.body||{}).listingId;
  if (req.method==='GET'){ const r=await sql`select listing_id from favorites where user_id=${user.id}`; return res.json({favorites:r.map(x=>x.listing_id)}); }
  if (!id) return res.status(400).json({error:'listingId'});
  if (req.method==='POST'){ await sql`insert into favorites(user_id,listing_id) values(${user.id},${id}) on conflict do nothing`; return res.json({ok:true}); }
  if (req.method==='DELETE'){ await sql`delete from favorites where user_id=${user.id} and listing_id=${id}`; return res.json({ok:true}); }
  return res.status(405).json({error:'method_not_allowed'});
};
