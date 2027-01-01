import { Link } from 'react-router';
import PlainPage from '../components/PlainPage.jsx';

const PARTS = [
  ['What Darkroom does', 'Darkroom renders videos, and can deliver the ones it makes to social accounts that its owner has connected.'],
  ['Your accounts', 'Connect only accounts that are yours or that you may post to. You are responsible for what is posted there, and for following the rules of YouTube, Instagram and TikTok.'],
  ['Your content', 'You keep your rights to the videos you make or upload. Make sure you may use everything in them, including music.'],
  ['No promises', 'Darkroom is provided as it is. Renders and posts can be late or fail, and platforms can change or refuse access at any time.'],
  ['Stopping', 'You can disconnect an account whenever you like. Access can be ended for anyone who misuses the service.'],
];

export default function Terms() {
  return (
    <PlainPage title="Terms" intro="The short rules for using Darkroom." parts={PARTS}>
      How connected accounts are handled is in the <Link className="text-safelight hover:underline" to="/privacy">privacy page</Link>.
    </PlainPage>
  );
}
