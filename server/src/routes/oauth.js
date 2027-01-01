// Where Google, Instagram and TikTok send the owner back. Authenticated by a one-time state issued to a signed-in admin.
import { pool } from '../db.js';
import config from '../config.js';
import { hashToken, newToken } from '../auth.js';
import { connector, PLATFORMS, saveChannel } from '../engine/posting.js';

export async function startConnect(platform) {
  const state = newToken('st_');
  await pool.query(`DELETE FROM oauth_states WHERE created_at < now() - interval '1 hour'`);
  await pool.query('INSERT INTO oauth_states (state_hash, platform) VALUES ($1, $2)', [hashToken(state), platform]);
  return connector(platform).authUrl(state);
}

export async function oauthCallback(req, res, next) {
  const { platform } = req.params;
  if (!PLATFORMS.includes(platform)) return next();
  const back = (q) => res.redirect(302, `${config.publicBaseUrl}/app/channels?${new URLSearchParams(q)}`);
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM oauth_states WHERE state_hash = $1 AND platform = $2 AND created_at > now() - interval '15 minutes'`,
      [hashToken(String(req.query.state || '')), platform],
    );
    if (!rowCount) return back({ error: 'That sign-in link expired. Connect again.' });
    const code = req.query.code || req.query.connectionId; // Zernio sends the latter
    if (req.query.error || !code) return back({ error: 'The sign-in was canceled.' });
    await saveChannel(platform, await connector(platform).connect(String(code)));
    return back({ connected: platform });
  } catch (err) {
    console.error(`[engine] ${platform} connect failed: ${err.message}`);
    return back({ error: err.message.slice(0, 200) });
  }
}
