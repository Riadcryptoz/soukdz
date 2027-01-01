const { getSql, ensureUser, validateListing, publicListing, clampPagination, hashToken } = require('./_lib');
module.exports = async (req, res) => {
  try {
    const sql = getSql();
    if (!sql) return res.status(503).json({ error: 'database_not_configured' });
    if (req.method === 'GET') {
      const q = String((req.query||{}).q||'').trim().slice(0,80);
      const type = String((req.query||{}).type||'').trim();
      const digitalOnly = type === 'digital' || String((req.query||{}).digital||'') === '1';
      const physicalOnly = type === 'physical';
      const { limit, offset } = clampPagination(req.query);
      // Optional identity: mark own listings without creating a user on read.
      const token = req.headers && req.headers['x-device-token'];
      let myId = null;
      if (token && String(token).length >= 16) {
        const u = await sql`select id from users where device_token_hash=${hashToken(token)}`;
        if (u.length) myId = u[0].id;
      }
      const rows = await sql`select l.*, u.pi_username, (l.seller_id = ${myId}) as mine
        from listings l join users u on u.id=l.seller_id
        where l.status='active' and l.expires_at>now()
          and (${q}='' or l.title ilike ${'%'+q+'%'} or l.description ilike ${'%'+q+'%'})
          and (${!digitalOnly} or l.is_digital = true)
          and (${!physicalOnly} or l.is_digital = false)
        order by (l.featured_until is not null and l.featured_until>now()) desc, l.created_at desc limit ${limit + 1} offset ${offset}`;
      const hasMore = rows.length > limit;
      return res.status(200).json({ listings: rows.slice(0, limit).map(r => publicListing(r)), limit, offset, hasMore, nextOffset: hasMore ? offset + limit : null });
    }
    if (req.method === 'POST') {
      const user = await ensureUser(sql, req);
      if (!user) return res.status(401).json({ error: 'device_token_required' });
      const b = req.body || {};
      const { errs, photos, price, pricePi, oldPrice, stock, isDigital, deliveryZones, deliveryFee, sellerPledge } = validateListing(b);
      if (errs.length) return res.status(400).json({ error: 'invalid', fields: errs });
      const rows = await sql`insert into listings
        (seller_id,title,description,category,price_dzd,old_price_dzd,price_pi,stock_quantity,negotiable,condition,country_code,wilaya,city,phone,photos,is_digital,delivery_zones,delivery_fee_dzd,seller_pledge)
        values (${user.id},${b.title.trim()},${String(b.desc||'').slice(0,2000)},${b.category},${price},${oldPrice},${pricePi},${stock},
        ${!!b.negotiable},${b.condition||'مستعمل'},${b.country||'DZ'},${b.wilaya},${b.city||null},${b.phone},${photos},${isDigital},${deliveryZones},${deliveryFee},${sellerPledge})
        returning *`;
      return res.status(201).json({ listing: publicListing({ ...rows[0], mine: true }, { detail: true }) });
    }
    return res.status(405).json({ error: 'method_not_allowed' });
  } catch (e) { return res.status(500).json({ error: 'server_error' }); }
};
