const { getSql, hashToken, isValidDeviceToken, checkRateLimit, sendRateLimited } = require('./_lib');
// Rotate a legacy weak device token to a crypto-random one without losing
// the account: caller proves possession of the old token (header) and
// supplies the new token in the body. Rate-limited per account+IP.
module.exports = async (req, res) => {
  try {
    const sql = getSql(); if (!sql) return res.status(503).json({ error: 'database_not_configured' });
    if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
    const oldToken = req.headers && req.headers['x-device-token'];
    const newToken = (req.body || {}).newToken;
    if (!isValidDeviceToken(oldToken) || !isValidDeviceToken(newToken) ||
        !/^dev2-[0-9a-f]{64}$/.test(newToken) || oldToken === newToken)
      return res.status(400).json({ error: 'invalid_token' });
    const rows = await sql`select id from users where device_token_hash=${hashToken(oldToken)}`;
    if (!rows.length) return res.status(404).json({ error: 'not_found' });
    const rl = await checkRateLimit(sql, req, rows[0], 'token_rotate', 5, 3600);
    if (!rl.allowed) return sendRateLimited(res, rl);
    const updated = await sql`update users set device_token_hash=${hashToken(newToken)}
      where id=${rows[0].id}
        and not exists (select 1 from users where device_token_hash=${hashToken(newToken)})
      returning id`;
    if (!updated.length) return res.status(409).json({ error: 'token_conflict' });
    return res.status(200).json({ ok: true });
  } catch(e){ return res.status(500).json({ error: 'server_error' }); }
};
