import { Link } from 'react-router';
import PlainPage from '../components/PlainPage.jsx';

const LINK = 'text-safelight hover:underline';
const PARTS = [
  ['What it is used for', 'Darkroom can connect to a YouTube channel, an Instagram account and a TikTok account to deliver the videos it makes. On YouTube it uploads and schedules videos, updates their titles and descriptions, sets thumbnails, and deletes ones that were skipped or remade. On Instagram it publishes Reels. On TikTok it publishes videos through Zernio, a posting service, or delivers them as drafts that you post yourself. Only the owner of this Darkroom server can connect an account.'],
  ['What is stored', 'The account name and ID, an encrypted login token from each platform, and for each video Darkroom delivers: its ID or link, when it is due, and whether it is public, blocked or failed. Darkroom never sees your passwords, and does not read your followers, comments or messages.'],
  ['Who it is shared with', 'Data from YouTube and Instagram is shared with nobody. If TikTok is connected through Zernio (zernio.com), Zernio holds that TikTok login and receives each video and caption it posts there. Nothing is sold or used for advertising. Each video goes only to the accounts it is meant for.'],
  ['Removing it', 'Disconnecting an account in Darkroom deletes its login token. Records of past posts stay until they are deleted from the server. You can also remove Darkroom at any time in the settings of your Google, Instagram or TikTok account.'],
];

export default function Privacy() {
  return (
    <PlainPage title="Connected accounts and privacy" intro="How Darkroom handles information from YouTube, Instagram and TikTok when an account is connected." parts={PARTS}>
      Darkroom uses YouTube API Services. By connecting a channel you agree to the{' '}
      <a className={LINK} href="https://www.youtube.com/t/terms">YouTube Terms of Service</a>. Google explains how it handles your data in the{' '}
      <a className={LINK} href="https://policies.google.com/privacy">Google Privacy Policy</a>, and you can remove access from{' '}
      <a className={LINK} href="https://myaccount.google.com/permissions">your Google account permissions</a>. See also the <Link className={LINK} to="/terms">terms</Link>.
    </PlainPage>
  );
}
