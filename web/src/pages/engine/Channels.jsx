import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { api, errorText } from '../../api.js';
import { dateTime } from '../../format.js';
import { useEngine } from '../../engine.js';

export default function Channels() {
  const { data, error, reload } = useEngine('/channels');
  const [params] = useSearchParams();
  const [failed, setFailed] = useState(null);
  const [busy, setBusy] = useState(false);
  const yt = data?.youtube;
  const redirectUri = `${window.location.origin}/oauth/youtube/callback`;

  const connect = async () => {
    setBusy(true);
    try {
      window.location.assign((await api.post('/engine/channels/youtube/connect')).data.url);
    } catch (e) {
      setFailed(errorText(e));
      setBusy(false);
    }
  };
  const disconnect = async () => {
    if (!window.confirm('Disconnect YouTube? Videos already scheduled there still go out, but new ones wait for you.')) return;
    try {
      await api.delete('/engine/channels/youtube');
      await reload();
    } catch (e) {
      setFailed(errorText(e));
    }
  };
  const problem = failed || error || params.get('error');

  return (
    <div>
      <h1 className="h-display text-5xl">Channels</h1>
      {problem && <p role="alert" className="mt-6 rounded-md border border-stopbath/50 p-4 text-sm text-stopbath">{problem}</p>}
      {params.get('connected') && yt && <p role="status" className="mt-6 text-fixer">Connected to {yt.title}.</p>}

      <ul className="mt-8 divide-y divide-seam border-y border-seam">
        <li className="py-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-lg font-semibold">YouTube</h2>
              <p className={`mt-0.5 text-sm ${yt?.status === 'reconnect' ? 'text-stopbath' : 'text-dim'}`}>
                {!data ? ' ' : !yt ? 'Not connected' : yt.status === 'reconnect' ? `${yt.title} needs you to sign in again` : `${yt.title}, connected ${dateTime(yt.connectedAt)}`}
              </p>
            </div>
            {data && (
              <div className="flex gap-2">
                {(!yt || yt.status === 'reconnect') && <button className="btn btn-primary" disabled={busy || !data.configured} onClick={connect}>{yt ? 'Reconnect' : 'Connect YouTube'}</button>}
                {yt && <button className="btn btn-danger" onClick={disconnect}>Disconnect</button>}
              </div>
            )}
          </div>
          {data && !data.configured && (
            <div className="panel mt-5 p-5 text-sm">
              <p className="font-medium">One-time Google setup</p>
              <ol className="mt-3 list-decimal space-y-2 pl-5 text-dim">
                <li>In Google Cloud, create a project and turn on the YouTube Data API v3.</li>
                <li>Set up the consent screen for external users, then publish it to production. Left in testing, the login stops working every 7 days.</li>
                <li>Create an OAuth client of type Web application with this redirect address: <code className="code break-all text-paper">{redirectUri}</code></li>
                <li>Put the client ID and secret on the server as <code className="code text-paper">GOOGLE_CLIENT_ID</code> and <code className="code text-paper">GOOGLE_CLIENT_SECRET</code>, along with a random <code className="code text-paper">ENGINE_SECRET</code>.</li>
              </ol>
            </div>
          )}
        </li>
        {['TikTok', 'Instagram'].map((name) => (
          <li key={name} className="flex items-center justify-between py-6 text-dim">
            <h2 className="text-lg font-semibold">{name}</h2>
            <span className="text-sm">Coming later</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
