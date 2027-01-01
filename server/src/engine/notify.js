// Optional phone alerts: a Discord-style webhook set in the show's settings.
import { pool } from '../db.js';
import { deliver } from '../webhooks.js';
import config from '../config.js';

/** Fire and forget; an alert that can't be sent must never stop the engine. */
export function notify(showId, text) {
  (async () => {
    const { rows } = await pool.query('SELECT settings FROM shows WHERE id = $1', [showId]);
    const url = rows[0]?.settings?.notifyUrl;
    if (!url) return;
    await deliver(url, config.engine.secret, { event: 'engine.alert', content: `${text}\n${config.publicBaseUrl}/app`.slice(0, 1900) });
  })().catch((err) => console.error(`[engine] alert not sent: ${err.message}`));
}
