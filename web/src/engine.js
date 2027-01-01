import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorText } from './api.js';

/**
 * Load `path` under /engine and keep it fresh. `every` is the wait in ms before the next load, or a
 * function of the last data (0 = load once). Returns { data, error, reload, setData }.
 */
export function useEngine(path, every = 0) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const wait = useRef(every);
  const count = useRef(0); // only the newest answer counts
  useEffect(() => {
    wait.current = every;
  });
  const reload = useCallback(async () => {
    const n = ++count.current;
    try {
      const r = await api.get(`/engine${path}`);
      if (n !== count.current) return undefined;
      setData(r.data);
      setError(null);
      return r.data;
    } catch (e) {
      if (n === count.current) setError(errorText(e));
      return undefined;
    }
  }, [path]);
  useEffect(() => {
    let timer = null;
    let live = true;
    const tick = async () => {
      const fresh = document.hidden ? undefined : await reload();
      const ms = typeof wait.current === 'function' ? wait.current(fresh) : wait.current;
      if (live && ms) timer = setTimeout(tick, ms);
    };
    tick();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [reload]);
  return { data, error, reload, setData };
}

export const PLATFORM = { youtube: 'YouTube', instagram: 'Instagram', tiktok: 'TikTok' };
/** Styles of chess edit: name, and what it looks like. */
export const FORMAT = {
  misclick: ['Misclick', 'Ten seconds, plain board, one caption. Goes grey when the trap closes.'],
  opening: ['Opening', 'A full opening with a rating on every move and a title card.'],
  trick: ['Quick mate', 'Checkmate in a few moves, step by step on a bright board.'],
  puzzle: ['Puzzle', 'Find the mate against a countdown, then the answer.'],
  anime: ['Manga', 'Black-and-white panels for every attacking move.'],
  soldier: ['Lone soldier', 'One piece under the moon, slow and in perspective.'],
  review: ['Game review', 'Eval bar, move ratings and a coach who reacts.'],
  kingwalk: ['King walk', 'The camera follows the king as he is dragged across the board.'],
  hungry: ['Hungry piece', 'One greedy piece with a bib and fork eats its way to mate.'],
  arcade: ['Boss fight', 'A pixel arcade fight where the king has a health bar.'],
  phonk: ['Phonk drop', 'The original neon edit. Only used when you pick it.'],
};
export const isWide = (run) => run.show.type === 'opening';

export const WORKING = ['making', 'rendering', 'checking', 'ready', 'posting'];

export const STATE = {
  making: { label: 'Making', tone: 'live' },
  rendering: { label: 'Rendering', tone: 'live' },
  checking: { label: 'Checking', tone: 'live' },
  ready: { label: 'Ready', tone: 'live' },
  posting: { label: 'Uploading', tone: 'live' },
  scheduled: { label: 'Scheduled', tone: 'good' },
  posted: { label: 'Posted', tone: 'good' },
  rehearsed: { label: 'Rehearsed', tone: 'good' },
  held: { label: 'Waiting for you', tone: 'ask' },
  failed: { label: 'Failed', tone: 'bad' },
  skipped: { label: 'Skipped', tone: 'quiet' },
};

const inZone = (tz, opts) => new Intl.DateTimeFormat([], { timeZone: tz, ...opts });
export const timeIn = (iso, tz) => inZone(tz, { hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
/** A calendar day ('2027-01-01') as text, without shifting it into another timezone. */
export const dayText = (day, opts = { weekday: 'long', month: 'long', day: 'numeric' }) => inZone('UTC', opts).format(new Date(`${day}T12:00:00Z`));

export function countdown(iso) {
  const min = Math.round((new Date(iso).getTime() - Date.now()) / 60_000);
  if (min < 1) return 'any minute now';
  if (min < 60) return `in ${min} min`;
  const h = Math.floor(min / 60);
  return h < 48 ? `in ${h} h ${min % 60} min` : `in ${Math.round(h / 24)} days`;
}
