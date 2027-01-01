const { getSql, ensureUser, validateListing, publicListing } = require('./_lib');
module.exports = async (req, res) => {
  try {
    const sql = getSql();
    if (!sql) return res.status(503).json({ error: 'database_not_configured' });
    if (req.method === 'GET') {
      const q = String((req.query||{}).q||'').trim();
      const rows = q
        ? await sql`select l.*, u.pi_username from listings l join users u on u.id=l.seller_id
            where l.status='active' and l.expires_at>now() and (l.title ilike ${'%'+q+'%'} or l.description ilike ${'%'+q+'%'})
            order by l.created_at desc limit 100`
        : await sql`select l.*, u.pi_username from listings l join users u on u.id=l.seller_id
            where l.status='active' and l.expires_at>now() order by l.created_at desc limit 100`;
      return res.status(200).json({ listings: rows.map(publicListing) });
    }
    if (req.method === 'POST') {
      const user = await ensureUser(sql, req);
      if (!user) return res.status(401).json({ error: 'device_token_required' });
      const b = req.body || {};
      const { errs, photos, price } = validateListing(b);
      if (errs.length) return res.status(400).json({ error: 'invalid', fields: errs });
      const rows = await sql`insert into listings
        (seller_id,title,description,category,price_dzd,negotiable,condition,country_code,wilaya,city,phone,photos)
        values (${user.id},${b.title.trim()},${String(b.desc||'').slice(0,2000)},${b.category},${price},
        ${!!b.negotiable},${b.condition||'مستعمل'},${b.country||'DZ'},${b.wilaya},${b.city||null},${b.phone},${photos})
        returning *`;
      return res.status(201).json({ listing: publicListing(rows[0]) });
    }
    return res.status(405).json({ error: 'method_not_allowed' });
  } catch (e) { return res.status(500).json({ error: 'server_error' }); }
};
