const { getSql, ensureUser, publicListing, hashToken, isUuid, isValidDeviceToken, checkRateLimit, sendRateLimited } = require('../_lib');
// Detail reveals the full phone only to an identified device, rate-limited
// per user+IP (owner exempt) so numbers cannot be scraped in bulk.
module.exports = async (req,res)=>{
  try{
    const sql=getSql(); if(!sql) return res.status(503).json({error:'database_not_configured'});
    const id=(req.query||{}).id;
    if(!isUuid(id)) return res.status(400).json({error:'invalid_id'});
    if(req.method==='GET'){
      const token=req.headers&&req.headers['x-device-token'];
      if(!isValidDeviceToken(token)) return res.status(401).json({error:'device_token_required'});
      const me=await sql`select id from users where device_token_hash=${hashToken(token)}`;
      const myId=me.length?me[0].id:null;
      const rows=await sql`select l.*, coalesce(cardinality(l.photos),0) as photo_count,
          u.pi_username, (l.seller_id=${myId}) as mine
        from listings l join users u on u.id=l.seller_id
        where l.id=${id} and l.status='active' and l.expires_at>now()`;
      if(!rows.length) return res.status(404).json({error:'not_found'});
      if(!rows[0].mine){
        const user = myId ? { id: myId } : await ensureUser(sql, req);
        const rl = await checkRateLimit(sql, req, user, 'phone_reveal', 20, 3600);
        if(!rl.allowed) return sendRateLimited(res, rl);
      }
      return res.json({listing:publicListing(rows[0],{detail:true})});
    }
    if(req.method!=='DELETE') return res.status(405).json({error:'method_not_allowed'});
    const user=await ensureUser(sql,req); if(!user) return res.status(401).json({error:'device_token_required'});
    const rows=await sql`update listings set status='removed' where id=${id} and seller_id=${user.id} returning id, title`;
    if(!rows.length) return res.status(404).json({error:'not_found_or_not_owner'});
    return res.json({ok:true,title:rows[0].title});
  }catch(e){ return res.status(500).json({error:'server_error'}); }
};
