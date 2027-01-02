const { getSql, ensureUser, validateWanted, publicWanted, clampPagination, hashToken, isUuid, isValidDeviceToken, checkRateLimit, sendRateLimited } = require('./_lib');
// «أبحث عن…» reverse-demand posts: buyers post what they want, sellers contact them.
// Phone masked in list, full only in single-post detail (same rule as listings).
module.exports = async (req, res) => {
  try {
    const sql = getSql();
    if (!sql) return res.status(503).json({ error: 'database_not_configured' });
    if (req.method === 'GET') {
      const id = String((req.query || {}).id || '');
      if (id) {
        if (!isUuid(id)) return res.status(400).json({ error: 'invalid_id' });
        const token = req.headers && req.headers['x-device-token'];
        if (!isValidDeviceToken(token)) return res.status(401).json({ error: 'device_token_required' });
        const me = await sql`select id from users where device_token_hash = ${hashToken(token)}`;
        const myId = me.length ? me[0].id : null;
        const rows = await sql`select w.*, u.pi_username, (w.buyer_id = ${myId}) as mine
          from wanted_posts w join users u on u.id = w.buyer_id
          where w.id = ${id} and w.status = 'active' and w.expires_at > now()`;
        if (!rows.length) return res.status(404).json({ error: 'not_found' });
        if (!rows[0].mine) {
          const user = myId ? { id: myId } : await ensureUser(sql, req);
          const rl = await checkRateLimit(sql, req, user, 'phone_reveal', 20, 3600);
          if (!rl.allowed) return sendRateLimited(res, rl);
        }
        return res.status(200).json({ wanted: publicWanted(rows[0], { detail: true }) });
      }
      const { limit, offset } = clampPagination(req.query);
      const token = req.headers && req.headers['x-device-token'];
      let myId = null;
      if (isValidDeviceToken(token)) {
        const u = await sql`select id from users where device_token_hash = ${hashToken(token)}`;
        if (u.length) myId = u[0].id;
      }
      const rows = await sql`select w.*, u.pi_username, (w.buyer_id = ${myId}) as mine
        from wanted_posts w join users u on u.id = w.buyer_id
        where w.status = 'active' and w.expires_at > now()
        order by w.created_at desc limit ${limit + 1} offset ${offset}`;
      const hasMore = rows.length > limit;
      return res.status(200).json({ wanted: rows.slice(0, limit).map(r => publicWanted(r)), limit, offset, hasMore, nextOffset: hasMore ? offset + limit : null });
    }
    if (req.method === 'POST') {
      const rl0 = await checkRateLimit(sql, req, null, 'wanted_post_ip', 10, 3600);
      if (!rl0.allowed) return sendRateLimited(res, rl0);
      const user = await ensureUser(sql, req);
      if (!user) return res.status(401).json({ error: 'device_token_required' });
      const b = req.body || {};
      const v = validateWanted(b); const { errs, budgetDzd, budgetPi } = v;
      if (errs.length) return res.status(400).json({ error: 'invalid', fields: errs });
      // anti-spam: max 5 active wanted posts per device user
      const mine = await sql`select count(*)::int as n from wanted_posts where buyer_id = ${user.id} and status = 'active' and expires_at > now()`;
      if (mine[0].n >= 5) return res.status(429).json({ error: 'too_many_wanted' });
      const rows = await sql`insert into wanted_posts
        (buyer_id,title,description,category,budget_dzd,budget_pi,country_code,wilaya,city,phone)
        values (${user.id},${v.title},${v.desc},${v.category},${budgetDzd},${budgetPi},
        ${v.country},${v.wilaya},${v.city},${v.phone})
        returning *`;
      return res.status(201).json({ wanted: publicWanted({ ...rows[0], mine: true }, { detail: true }) });
    }
    if (req.method === 'DELETE') {
      const user = await ensureUser(sql, req);
      if (!user) return res.status(401).json({ error: 'device_token_required' });
      const id = String((req.query || {}).id || (req.body || {}).id || '');
      if (!isUuid(id)) return res.status(400).json({ error: 'invalid_id' });
      const rows = await sql`update wanted_posts set status = 'removed'
        where id = ${id} and buyer_id = ${user.id} and status = 'active' returning id`;
      if (!rows.length) return res.status(404).json({ error: 'not_found_or_not_yours' });
      return res.status(200).json({ ok: true });
    }
    return res.status(405).json({ error: 'method_not_allowed' });
  } catch (e) { return res.status(500).json({ error: 'server_error' }); }
};
