import React from "react";
import { AbsoluteFill, Composition, Html5Audio, Series, interpolate, staticFile } from "remotion";
import { FPS, HEIGHT, WIDTH, brand, music } from "./config";
import { speech, timeline, totalFrames } from "./timeline";
import { Fonts } from "./components/ui";

/** Music volume per frame: ducks smoothly under speech, fades out at the end. */
function musicVolume(frame: number) {
  if (!music) return 0;
  const duck = Math.max(0, ...speech.map(([s, e]) => interpolate(frame, [s - 15, s, e, e + 20], [0, 1, 1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })));
  const end = interpolate(frame, [totalFrames - 45, totalFrames], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  return (music.volume + (music.ducked - music.volume) * duck) * end;
}

/** The full two-minute video. */
const Demo: React.FC = () => (
  <AbsoluteFill style={{ background: brand.bg }}>
    <Fonts />
    <Series>
      {timeline.map(({ id, frames, Component }) => (
        <Series.Sequence key={id} name={id} durationInFrames={frames}>
          <Component />
        </Series.Sequence>
      ))}
    </Series>
    {music && <Html5Audio src={staticFile(music.src)} volume={musicVolume} />}
  </AbsoluteFill>
);

/** Each scene on its own, for quick previews in the Studio (folder "Scenes"). */
const single = (Component: React.FC): React.FC => () => (
  <AbsoluteFill style={{ background: brand.bg }}>
    <Fonts />
    <Component />
  </AbsoluteFill>
);

export const Root: React.FC = () => (
  <>
    <Composition id="Demo" component={Demo} durationInFrames={totalFrames} fps={FPS} width={WIDTH} height={HEIGHT} />
    {timeline.map(({ id, frames, Component }) => (
      <Composition key={id} id={`scene-${id}`} component={single(Component)} durationInFrames={frames} fps={FPS} width={WIDTH} height={HEIGHT} />
    ))}
  </>
);
