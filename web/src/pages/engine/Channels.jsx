import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, errorText } from '../../api.js';
import { dateTime } from '../../format.js';
import { PLATFORM, useEngine } from '../../engine.js';

const HOW = {
  youtube: 'Edits and lessons upload as private and go public at their posting time.',
  instagram: 'Edits post as Reels at their posting time. Needs a Creator or Business account.',
  tiktok: 'Edits go public at their posting time, through Zernio, a posting service TikTok has approved.',
};
const DRAFTS = 'Edits arrive in your TikTok app as drafts for you to post.';
const KEYS = {
  youtube: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  instagram: ['META_APP_ID', 'META_APP_SECRET', 'META_CONFIG_ID'],
  tiktok: ['ZERNIO_API_KEY'],
};

export default function Channels() {
  const { data, error, reload } = useEngine('/channels');
  const [params] = useSearchParams();
  const [failed, setFailed] = useState(null);
  const [busy, setBusy] = useState(false);

  const connect = async (p) => {
    setBusy(true);
    try {
      window.location.assign((await api.post(`/engine/channels/${p}/connect`)).data.url);
    } catch (e) {
      setFailed(errorText(e));
      setBusy(false);
    }
  };
  const disconnect = async (p) => {
    if (!window.confirm(`Disconnect ${PLATFORM[p]}? ${p === 'youtube' ? 'Videos already scheduled there still go out, but new ones are not posted.' : 'New videos are not posted there.'}`)) return;
    try {
      await api.delete(`/engine/channels/${p}`);
      await reload();
    } catch (e) {
      setFailed(errorText(e));
    }
  };
  const problem = failed || error || params.get('error');
  const joined = data?.channels.find((c) => c.platform === params.get('connected') && c.channel);

  return (
    <div>
      <h1 className="h-display text-5xl">Channels</h1>
      {problem && <p role="alert" className="mt-6 rounded-md border border-stopbath/50 p-4 text-sm text-stopbath">{problem}</p>}
      {joined && !problem && <p role="status" className="mt-6 text-fixer">Connected {joined.name} to {joined.channel.title}.</p>}

      <ul className="mt-8 divide-y divide-seam border-y border-seam">
        {data?.channels.map(({ platform: p, name, configured, drafts, channel }) => {
          const upgrade = Boolean(channel?.drafts && !drafts);
          const again = channel?.status === 'reconnect';
          return (
            <li key={p} className="py-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="min-w-0 max-w-xl">
                  <h2 className="text-lg font-semibold">{name}</h2>
                  <p className={`mt-0.5 text-sm ${again ? 'text-stopbath' : channel ? 'text-fixer' : 'text-dim'}`}>
                    {!channel ? 'Not connected' : again ? `${channel.title} needs you to sign in again` : `${channel.title}, connected ${dateTime(channel.connectedAt)}`}
                  </p>
                  <p className="mt-2 text-sm text-dim">{(channel ? channel.drafts : drafts) ? DRAFTS : HOW[p]}{upgrade && ' Connect it again and they go public by themselves.'}</p>
                </div>
                <div className="flex gap-2">
                  {(!channel || again || upgrade) && <button className="btn btn-primary" disabled={busy || !configured} onClick={() => connect(p)}>{again ? 'Reconnect' : upgrade ? 'Post automatically' : `Connect ${name}`}</button>}
                  {channel && <button className="btn btn-danger" onClick={() => disconnect(p)}>Disconnect</button>}
                </div>
              </div>
              {!configured && (
                <p className="mt-3 text-sm text-dim">
                  The server needs {KEYS[p].map((k, i) => <span key={k}>{i > 0 && ', '}<code className="code text-paper">{k}</code></span>)}
                  {p === 'tiktok' ? ' from your Zernio account.' : <> from an app with this redirect address: <code className="code break-all text-paper">{`${window.location.origin}/oauth/${p}/callback`}</code></>}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
