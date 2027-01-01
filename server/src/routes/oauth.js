// Where Google sends the owner back. Authenticated by a one-time state issued to a signed-in admin.
import { randomUUID } from 'node:crypto';
import { pool } from '../db.js';
import config from '../config.js';
import { hashToken, newToken } from '../auth.js';
import { authUrl, connect } from '../engine/youtube.js';

export async function startConnect() {
  const state = newToken('st_');
  await pool.query(`DELETE FROM oauth_states WHERE created_at < now() - interval '1 hour'`);
  await pool.query('INSERT INTO oauth_states (state_hash) VALUES ($1)', [hashToken(state)]);
  return authUrl(state);
}

export async function youtubeCallback(req, res) {
  const back = (q) => res.redirect(302, `${config.publicBaseUrl}/app/channels?${new URLSearchParams(q)}`);
  try {
    const { rowCount } = await pool.query(
      `DELETE FROM oauth_states WHERE state_hash = $1 AND created_at > now() - interval '15 minutes'`, [hashToken(String(req.query.state || ''))],
    );
    if (!rowCount) return back({ error: 'That sign-in link expired. Connect again.' });
    if (req.query.error || !req.query.code) return back({ error: 'Google sign-in was canceled.' });
    await connect(randomUUID(), String(req.query.code));
    return back({ connected: '1' });
  } catch (err) {
    console.error(`[engine] youtube connect failed: ${err.message}`);
    return back({ error: err.message.slice(0, 200) });
  }
}
