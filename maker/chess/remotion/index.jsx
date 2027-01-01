import React from 'react';
import { Composition, registerRoot, staticFile } from 'remotion';
import { ChessEdit } from './ChessEdit.jsx';

const FPS = 60;

/** The edit decides its own length: T.end is in beats, B is seconds per beat. */
const calculateMetadata = async () => {
  const edit = await (await fetch(staticFile('job/edit.json'))).json();
  return { durationInFrames: Math.round(edit.T.end * edit.B * FPS) };
};

const Root = () => (
  <Composition
    id="ChessEdit" component={ChessEdit} width={1080} height={1920} fps={FPS}
    durationInFrames={FPS} calculateMetadata={calculateMetadata}
  />
);

registerRoot(Root);
