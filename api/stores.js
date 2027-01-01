const { getSql, ensureUser, validateStoreSuggestion, escapeLike, checkRateLimit, sendRateLimited } = require('./_lib');
const CATS=['خدمات','دليل متاجر','تسوق','مطاعم ومقاهي','إلكترونيك','ملابس','أخرى'];
// Unverified entries never expose a direct link, even if one was stored by mistake.
function pub(r){const v=!!r.verified&&r.status==='approved';return{id:r.id,name:r.name,desc:r.description,category:r.category,country:r.country_code,countryName:r.country_name,city:r.city,url:v?r.url:'',source:v?r.source_url:null,verified:v,warning:r.warning_reason||'',lat:r.lat==null?null:Number(r.lat),lng:r.lng==null?null:Number(r.lng),geoLevel:r.geo_level||'',lastVerified:r.last_verified_at&&!isNaN(new Date(r.last_verified_at).getTime())?new Date(r.last_verified_at).toISOString().slice(0,10):null};}
module.exports = async (req,res)=>{
 try{
  const sql=getSql(); if(!sql) return res.status(503).json({error:'database_not_configured'});
  if(req.method==='GET'){
    const q=String((req.query||{}).q||'').trim().slice(0,60), country=String((req.query||{}).country||'').slice(0,10), cat=String((req.query||{}).category||'').slice(0,40);
    const like='%'+escapeLike(q)+'%';
    // section=verified (default, trusted) | section=unverified (warning-only names)
    const section=String((req.query||{}).section||'verified')==='unverified'?'unverified':'approved';
    const rows=await sql`select * from stores where status=${section}
      and (${country}='' or country_code=${country}) and (${cat}='' or category=${cat})
      and (${q}='' or name ilike ${like} escape '\' or description ilike ${like} escape '\')
      order by verified desc, created_at asc limit 200`;
    return res.status(200).json({stores:rows.map(pub)});
  }
  if(req.method==='POST'){
    const user=await ensureUser(sql,req); if(!user) return res.status(401).json({error:'device_token_required'});
    const b=req.body||{};
    const {errs,name,url,desc}=validateStoreSuggestion(b);
    if(errs.length) return res.status(400).json({error:'invalid',fields:errs});
    const pending=await sql`select count(*)::int as n from stores where submitted_by=${user.id} and status='pending'`;
    if(pending[0].n>=5) return res.status(429).json({error:'too_many_suggestions'});
    const rl=await checkRateLimit(sql,req,user,'store_suggest',3,86400);
    if(!rl.allowed) return sendRateLimited(res,rl);
    const dup=await sql`select id from stores where lower(name)=lower(${name}) or lower(url)=lower(${url}) limit 1`;
    if(dup.length) return res.status(409).json({error:'duplicate_store'});
    const cat=CATS.includes(b.category)?b.category:'أخرى';
    const inserted=await sql`insert into stores(name,description,category,country_code,country_name,city,url,status,submitted_by)
      values(${name},${desc},${cat},${/^[A-Za-z]{2}$/.test(String(b.country||'DZ'))?String(b.country||'DZ').toUpperCase():'DZ'},${String(b.countryName||'الجزائر').slice(0,40)},${String(b.city||'').slice(0,40)||null},${url},'pending',${user.id})
      on conflict (url) do nothing returning id`;
    if(!inserted.length) return res.status(409).json({error:'duplicate_store'});
    return res.status(201).json({ok:true,status:'pending'});
  }
  return res.status(405).json({error:'method_not_allowed'});
 }catch(e){ return res.status(500).json({error:'server_error'}); }
};
