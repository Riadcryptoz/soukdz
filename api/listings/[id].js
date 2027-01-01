const { getSql, ensureUser, publicListing } = require('../_lib');
module.exports = async (req, res) => {
  const sql = getSql();
  if (!sql) return res.status(503).json({ error: 'database_not_configured' });
  if (req.method === 'GET') {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(req.query.id || '')) {
      return res.status(404).json({ error: 'not_found' });
    }
    try {
      const rows = await sql`select l.*, u.pi_username from listings l join users u on u.id = l.seller_id where l.id = ${req.query.id} and l.status = 'active' and l.expires_at > now() limit 1`;
      if (!rows.length) return res.status(404).json({ error: 'not_found' });
      return res.json({ listing: publicListing(rows[0], { detail: true }) });
    } catch (e) {
      console.error(e);
      return res.status(500).json({ error: 'server_error' });
    }
  }
  if (req.method !== 'DELETE') return res.status(405).json({ error: 'method_not_allowed' });
  const user = await ensureUser(sql, req);
  if (!user) return res.status(401).json({ error: 'device_token_required' });
  const rows = await sql`update listings set status = 'removed' where id = ${req.query.id} and seller_id = ${user.id} returning id`;
  if (!rows.length) return res.status(404).json({ error: 'not_found_or_not_owner' });
  return res.json({ ok: true });
};
