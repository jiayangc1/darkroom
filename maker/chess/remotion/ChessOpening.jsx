import React from 'react';
import { AbsoluteFill, Audio, staticFile } from 'remotion';
import { useEngine } from './useEngine.js';

const FONTS = `@font-face{font-family:Bric;src:url(${staticFile('opening/fonts/Bricolage.ttf')});font-weight:200 800;font-stretch:75% 100%}`;
const draw = (frame) => window.draw(frame / 60);
const thumb = () => window.thumb();

const Board = ({ paint }) => {
  useEngine('opening/engine.js', paint);
  return (
    <>
      <style>{FONTS}</style>
      <canvas id="c" width={1920} height={1080} />
    </>
  );
};

export const ChessOpening = () => (
  <AbsoluteFill style={{ background: '#000' }}>
    <Board paint={draw} />
    <Audio src={staticFile('job/master.wav')} />
  </AbsoluteFill>
);

export const OpeningThumb = () => (
  <AbsoluteFill style={{ background: '#000' }}><Board paint={thumb} /></AbsoluteFill>
);
