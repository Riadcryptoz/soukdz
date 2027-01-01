const { getSql, ensureUser } = require('../_lib');
module.exports = async (req,res)=>{
  const sql=getSql(); if(!sql) return res.status(503).json({error:'database_not_configured'});
  if(req.method!=='DELETE') return res.status(405).json({error:'method_not_allowed'});
  const user=await ensureUser(sql,req); if(!user) return res.status(401).json({error:'device_token_required'});
  const rows=await sql`update listings set status='removed' where id=${req.query.id} and seller_id=${user.id} returning id`;
  if(!rows.length) return res.status(404).json({error:'not_found_or_not_owner'});
  return res.json({ok:true});
};
