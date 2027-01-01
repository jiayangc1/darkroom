import { Link } from 'react-router';

const PARTS = [
  ['What it is used for', 'Darkroom can connect to a YouTube channel to upload videos, schedule when they go public, update their titles and descriptions, and delete ones that were skipped or remade. Only the owner of this Darkroom server can connect a channel.'],
  ['What is stored', 'The channel name and ID, an encrypted login token from Google, and for each video Darkroom uploads: its YouTube ID, when it is due and whether it is public or blocked. Darkroom never sees your Google password.'],
  ['Who it is shared with', 'Nobody. YouTube data is not sold, not used for advertising, and not sent to other services.'],
  ['Removing it', 'Disconnecting the channel in Darkroom revokes the login and deletes it. Records of past uploads stay until they are deleted from the server. You can also remove access at any time from your Google account permissions.'],
];

export default function Privacy() {
  return (
    <main className="mx-auto max-w-2xl px-5 py-12">
      <Link to="/" className="h-display text-3xl">Darkroom</Link>
      <h1 className="h-display mt-12 text-5xl">YouTube data and privacy</h1>
      <p className="mt-4 text-dim">How Darkroom handles information from Google when a YouTube channel is connected.</p>
      {PARTS.map(([title, text]) => (
        <section key={title} className="mt-8">
          <h2 className="text-lg font-semibold">{title}</h2>
          <p className="mt-2 leading-relaxed text-paper/85">{text}</p>
        </section>
      ))}
      <p className="mt-10 border-t border-seam pt-6 text-sm leading-relaxed text-dim">
        Darkroom uses YouTube API Services. By connecting a channel you agree to the{' '}
        <a className="text-safelight hover:underline" href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>. Google explains how it handles your data in the{' '}
        <a className="text-safelight hover:underline" href="https://policies.google.com/privacy">Google Privacy Policy</a>, and you can remove access from{' '}
        <a className="text-safelight hover:underline" href="https://myaccount.google.com/permissions">your Google account permissions</a>.
      </p>
    </main>
  );
}
