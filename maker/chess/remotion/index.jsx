import React from 'react';
import { Composition, registerRoot, staticFile } from 'remotion';
import { ChessEdit, EditCover } from './ChessEdit.jsx';
import { ChessOpening, OpeningThumb } from './ChessOpening.jsx';

const FPS = 60;

/** The edit decides its own length: T.end is in beats, B is seconds per beat. */
const calculateMetadata = async () => {
  const edit = await (await fetch(staticFile('job/edit.json'))).json();
  return { durationInFrames: Math.round(edit.T.end * edit.B * FPS) };
};

/** A lesson is as long as its narration. */
const openingMetadata = async () => {
  const timeline = await (await fetch(staticFile('job/timeline.json'))).json();
  return { durationInFrames: Math.round(timeline.total * FPS) };
};

const Root = () => (
  <>
  <Composition
    id="ChessEdit" component={ChessEdit} width={1080} height={1920} fps={FPS}
    durationInFrames={FPS} calculateMetadata={calculateMetadata}
  />
  <Composition id="EditCover" component={EditCover} width={1080} height={1920} fps={FPS} durationInFrames={1} />
  <Composition
    id="ChessOpening" component={ChessOpening} width={1920} height={1080} fps={FPS}
    durationInFrames={FPS} calculateMetadata={openingMetadata}
  />
  <Composition id="OpeningThumb" component={OpeningThumb} width={1920} height={1080} fps={FPS} durationInFrames={1} />
  </>
);

registerRoot(Root);
