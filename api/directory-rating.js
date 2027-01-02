const { getSql, ensureUser, hashToken, validateDirectoryStars, directoryRatingSummary, isValidDeviceToken, checkRateLimit, sendRateLimited } = require('./_lib');

// Optional rating of the Pi stores directory service itself.
// Fully voluntary, never gates content, no reward, any 1-5 value accepted.
// One rating per anonymous device (hashed token via users), updatable.
async function summary(sql) {
  const rows = await sql`select count(*)::int as count, avg(stars) as avg from directory_ratings`;
  return directoryRatingSummary(rows[0].count, rows[0].avg);
}
async function mine(sql, req) {
  const token = req.headers && req.headers['x-device-token'];
  if (!isValidDeviceToken(token)) return null;
  const rows = await sql`select dr.stars from directory_ratings dr
    join users u on u.id = dr.user_id where u.device_token_hash = ${hashToken(token)}`;
  return rows.length ? rows[0].stars : null;
}
module.exports = async (req, res) => {
 try {
  const sql = getSql(); if (!sql) return res.status(503).json({ error: 'database_not_configured' });
  if (req.method === 'GET') {
    return res.status(200).json({ ...(await summary(sql)), mine: await mine(sql, req) });
  }
  if (req.method === 'POST') {
    const stars = validateDirectoryStars((req.body || {}).stars);
    if (!stars) return res.status(400).json({ error: 'stars' });
    const rl0 = await checkRateLimit(sql, req, null, 'directory_rating_ip', 30, 3600);
    if (!rl0.allowed) return sendRateLimited(res, rl0);
    const user = await ensureUser(sql, req);
    if (!user) return res.status(401).json({ error: 'device_token_required' });
    await sql`insert into directory_ratings (user_id, stars) values (${user.id}, ${stars})
      on conflict (user_id) do update set stars = excluded.stars, updated_at = now()`;
    return res.status(200).json({ ok: true, mine: stars, ...(await summary(sql)) });
  }
  return res.status(405).json({ error: 'method_not_allowed' });
 } catch(e){ return res.status(500).json({ error: 'server_error' }); }
};
