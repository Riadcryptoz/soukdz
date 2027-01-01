const { getSql, ensureUser, validateListing, publicListing, clampPagination, hashToken, isValidDeviceToken, escapeLike, checkRateLimit, sendRateLimited } = require('./_lib');
module.exports = async (req, res) => {
  try {
    const sql = getSql();
    if (!sql) return res.status(503).json({ error: 'database_not_configured' });
    if (req.method === 'GET') {
      const q = String((req.query||{}).q||'').trim().slice(0,80);
      const like = '%' + escapeLike(q) + '%';
      const type = String((req.query||{}).type||'').trim();
      const digitalOnly = type === 'digital' || String((req.query||{}).digital||'') === '1';
      const physicalOnly = type === 'physical';
      const { limit, offset } = clampPagination(req.query);
      const token = req.headers && req.headers['x-device-token'];
      let myId = null;
      if (isValidDeviceToken(token)) {
        const u = await sql`select id from users where device_token_hash=${hashToken(token)}`;
        if (u.length) myId = u[0].id;
      }
      // List payload: first photo only (thumbnail); full set via detail.
      const rows = await sql`select l.id, l.seller_id, l.title, l.description, l.category,
          l.price_dzd, l.old_price_dzd, l.price_pi, l.stock_quantity, l.negotiable,
          l.condition, l.country_code, l.wilaya, l.city, l.phone,
          coalesce(l.photos[1:1], '{}') as photos,
          coalesce(cardinality(l.photos), 0) as photo_count,
          l.status, l.featured_until, l.is_digital, l.delivery_zones,
          l.delivery_fee_dzd, l.seller_pledge, l.created_at, l.expires_at,
          u.pi_username, (l.seller_id = ${myId}) as mine
        from listings l join users u on u.id=l.seller_id
        where l.status='active' and l.expires_at>now()
          and (${q}='' or l.title ilike ${like} escape '\' or l.description ilike ${like} escape '\')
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
      const v = validateListing(b);
      if (v.errs.length) return res.status(400).json({ error: 'invalid', fields: v.errs });
      const active = await sql`select count(*)::int as n from listings
        where seller_id=${user.id} and status='active' and expires_at>now()`;
      if (active[0].n >= 30) return res.status(429).json({ error: 'too_many_listings' });
      const rl = await checkRateLimit(sql, req, user, 'listing_create', 5, 3600);
      if (!rl.allowed) return sendRateLimited(res, rl);
      const rows = await sql`insert into listings
        (seller_id,title,description,category,price_dzd,old_price_dzd,price_pi,stock_quantity,negotiable,condition,country_code,wilaya,city,phone,photos,is_digital,delivery_zones,delivery_fee_dzd,seller_pledge)
        values (${user.id},${v.title},${v.desc},${v.category},${v.price},${v.oldPrice},${v.pricePi},${v.stock},
        ${!!b.negotiable},${v.condition},${v.country},${v.wilaya},${v.city},${v.phone},${v.photos},${v.isDigital},${v.deliveryZones},${v.deliveryFee},${v.sellerPledge})
        returning *`;
      return res.status(201).json({ listing: publicListing({ ...rows[0], mine: true }, { detail: true }) });
    }
    return res.status(405).json({ error: 'method_not_allowed' });
  } catch (e) { return res.status(500).json({ error: 'server_error' }); }
};
