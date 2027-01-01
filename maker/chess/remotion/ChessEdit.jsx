import React, { useEffect, useLayoutEffect, useState } from 'react';
import { AbsoluteFill, Audio, cancelRender, continueRender, delayRender, staticFile, useCurrentFrame } from 'remotion';

const SUBFRAMES = 9; // motion-blur samples per frame

const FONTS = `
@font-face{font-family:Anton;src:url(${staticFile('engine/assets/Anton.ttf')})}
@font-face{font-family:Archivo;src:url(${staticFile('engine/assets/Archivo.ttf')})}`;

/**
 * The chess engine is a plain browser module that draws into canvas#c and exposes window.renderFrame(i).
 * It is loaded from public/ (not bundled) because it reads this run's files relative to its own URL.
 */
export const ChessEdit = () => {
  const frame = useCurrentFrame();
  const [ready, setReady] = useState(false);
  const [boot] = useState(() => delayRender('Loading the chess engine'));

  useEffect(() => {
    import(/* webpackIgnore: true */ staticFile('engine/post.js'))
      .then(() => {
        setReady(true);
        continueRender(boot);
      })
      .catch((err) => cancelRender(err));
  }, [boot]);

  useLayoutEffect(() => {
    if (!ready) return undefined;
    const handle = delayRender(`Drawing frame ${frame}`);
    window.renderFrame(frame, SUBFRAMES);
    const raf = requestAnimationFrame(() => continueRender(handle)); // let the canvas reach the compositor
    return () => {
      cancelAnimationFrame(raf);
      continueRender(handle);
    };
  }, [frame, ready]);

  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <style>{FONTS}</style>
      <canvas id="c" width={1080} height={1920} />
      <Audio src={staticFile('job/mix.wav')} />
    </AbsoluteFill>
  );
};
