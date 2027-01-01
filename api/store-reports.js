const { getSql, ensureUser, validateStoreReport, STORE_REPORT_REASONS, checkRateLimit, sendRateLimited } = require('./_lib');
// Report a directory store (verified or unverified). One open report per device
// user per store name; reports go to moderation, they never auto-remove a store.
module.exports = async (req, res) => {
  try {
    const sql = getSql();
    if (!sql) return res.status(503).json({ error: 'database_not_configured' });
    if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
    const user = await ensureUser(sql, req);
    if (!user) return res.status(401).json({ error: 'device_token_required' });
    const b = req.body || {};
    const { errs, storeName, reason } = validateStoreReport(b);
    if (errs.length) return res.status(400).json({ error: 'invalid', fields: errs, reasons: STORE_REPORT_REASONS });
    if (typeof b.details !== 'undefined' && typeof b.details !== 'string') return res.status(400).json({ error: 'details' });
    const rl = await checkRateLimit(sql, req, user, 'store_report', 10, 3600);
    if (!rl.allowed) return sendRateLimited(res, rl);
    // Resolve the store row when the name matches the directory (id stays null otherwise).
    const found = await sql`select id from stores where lower(name) = lower(${storeName}) limit 1`;
    const storeId = found.length ? found[0].id : null;
    const inserted = await sql`insert into store_reports (reporter_id, store_id, store_name, reason, details)
      values (${user.id}, ${storeId}, ${storeName}, ${reason}, ${String(b.details || '').slice(0, 500)})
      on conflict (reporter_id, store_name) do nothing returning id`;
    if (!inserted.length) return res.status(409).json({ error: 'already_reported' });
    return res.status(201).json({ ok: true });
  } catch (e) { return res.status(500).json({ error: 'server_error' }); }
};
