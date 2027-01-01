import React from 'react';
import { AbsoluteFill, Audio, staticFile } from 'remotion';
import { useEngine } from './useEngine.js';

const SUBFRAMES = 9; // motion-blur samples per frame
const paint = (frame) => window.renderFrame(frame, SUBFRAMES);

const FONTS = `
@font-face{font-family:Anton;src:url(${staticFile('engine/assets/Anton.ttf')})}
@font-face{font-family:Archivo;src:url(${staticFile('engine/assets/Archivo.ttf')})}`;

export const ChessEdit = () => {
  useEngine('engine/post.js', paint);
  return (
    <AbsoluteFill style={{ background: '#000' }}>
      <style>{FONTS}</style>
      <canvas id="c" width={1080} height={1920} />
      <Audio src={staticFile('job/mix.wav')} />
    </AbsoluteFill>
  );
};
