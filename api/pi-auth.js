const { getSql, ensureUser, hashToken, isValidDeviceToken, checkRateLimit, sendRateLimited,
  piAuthConfigured, parseBearerToken, verifyPiAccessToken, ensurePiColumns, linkPiUser } = require('./_lib');

// Pi login for SoukDZ Testnet only. No payment scope, no payment, no Mainnet:
// piAuthConfigured() requires Vercel Preview + the Preview-only PI_API_KEY.
function sameOrigin(req) {
  const h = (req && req.headers) || {};
  const origin = String(h.origin || '');
  if (!origin) return true;
  const host = String(h['x-forwarded-host'] || h.host || '').split(',')[0].trim();
  try { return !!host && new URL(origin).host === host; } catch (e) { return false; }
}

module.exports = async (req, res) => {
  try {
    if (!sameOrigin(req)) return res.status(403).json({ error: 'bad_origin' });
    const configured = piAuthConfigured();
    if (req.method === 'GET') {
      if (!configured) return res.status(200).json({ configured: false, linked: false, username: null, network: 'testnet' });
      const sql = getSql(); if (!sql) return res.status(503).json({ error: 'database_not_configured' });
      const token = req.headers && req.headers['x-device-token'];
      if (!isValidDeviceToken(token)) return res.status(200).json({ configured: true, linked: false, username: null, network: 'testnet' });
      await ensurePiColumns(sql);
      const rows = await sql`select pi_username from users where device_token_hash=${hashToken(token)} and pi_uid is not null`;
      const username = rows.length ? rows[0].pi_username : null;
      return res.status(200).json({ configured: true, linked: !!username, username, network: 'testnet' });
    }
    if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
    if (!configured) return res.status(503).json({ error: 'pi_auth_not_configured' });
    const sql = getSql(); if (!sql) return res.status(503).json({ error: 'database_not_configured' });
    const deviceToken = req.headers && req.headers['x-device-token'];
    if (!isValidDeviceToken(deviceToken)) return res.status(400).json({ error: 'invalid_device_token' });
    const accessToken = parseBearerToken(req);
    if (!accessToken) return res.status(400).json({ error: 'missing_access_token' });
    const user = await ensureUser(sql, req);
    if (!user) return res.status(400).json({ error: 'invalid_device_token' });
    const rl = await checkRateLimit(sql, req, user, 'pi_login', 10, 3600);
    if (!rl.allowed) return sendRateLimited(res, rl);
    let piUser;
    try {
      piUser = await verifyPiAccessToken(accessToken);
    } catch (e) {
      if (e && e.code === 'pi_auth_invalid') return res.status(401).json({ error: 'pi_auth_invalid' });
      return res.status(502).json({ error: 'pi_auth_unavailable' });
    }
    try {
      const linked = await linkPiUser(sql, user, piUser);
      return res.status(200).json({ ok: true, linked: true, username: linked.username, merged: linked.merged, network: 'testnet' });
    } catch (e) {
      if (e && e.code === 'pi_account_conflict') return res.status(409).json({ error: 'pi_account_conflict' });
      throw e;
    }
  } catch (e) {
    return res.status(500).json({ error: 'server_error' });
  }
};
