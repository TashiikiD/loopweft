# The cinematic map (a live test)

An optional way to draw a story's map: in three dimensions, lit like the landing page's film. The flat map stays
the default. Nothing in a project file asks for it, and no published page or export contains it.

To see it, run `npm run player` and open <http://localhost:5182/?3d>. The same address without `?3d` plays the
same steps on the flat map. It needs WebGL 2; without it, the flat map is shown.

## What it may change, and what it may not

A step means the same on both maps. They share `resolveMap` (levels, labels, trends, loops), `schedule` (what
moves when), `ambientWalker` and the label placement. The cinematic map adds only staging:

- **Depth is not data.** What a step is about stands at the map's own plane; the rest sits behind it. A small
  scatter, fixed by each variable's id, gives the web some thickness.
- **The camera frames what the flat camera frames**, then steps to the side, draws back on long moves, leans
  towards what is moving and drifts slowly. With no subject it faces the map squarely.
- **Because of that, background variables are not where the flat map shows them.** The subject stays within a
  few dozen pixels.
- Threads are bundles of strands, thinner when many links are lit. The number of strands means nothing.
- Dust in the air is decoration. The picture is darker behind captions, cards and statements.

## What it does not cover yet

- Only the cinematic (dark) theme is designed for; light and high-contrast themes are not.
- The presenter console's own previews, the Studio and every export draw the flat map.
- Reduced motion has no special case beyond low-power mode (30 frames a second, a smaller picture).

## Identical output, and graphics chips

Loopweft promises the same bytes for the same input. The cinematic map's numbers keep that promise: every
position, light and camera is worked out from the story and the `Motion` clock, and a test replays a step and
compares. The pixels drawn by a graphics chip do not. Measured on one step (S04.4, three seconds in, two runs on
each of two chips): the bytes differed even between two runs on the same chip, though almost no pixel of one chip
was more than 2 in 255 away from the other's. Drawn in software (Chrome's SwiftShader), both runs were identical.

That is harmless on a live stage. For exports:

1. **Draw them in software** (recommended). Slower, but exports already step frame by frame, so only time is lost.
   Still to be proved: the same bytes on another computer and another processor, for one browser version.
2. **Draw them with the computer's chip** and say that they look the same but are not identical; tests would then
   compare within a stated tolerance.

Either way, a flat export stays byte for byte as it is.
