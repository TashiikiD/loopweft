# The cinematic map (a live test)

An optional way to draw a story's map: in three dimensions, lit like the landing page's film. The flat map stays
the default. Nothing in a project file asks for it, and no published page or export contains it.

To see it, run `npm run player` and open <http://localhost:5182/?3d>. The same address without `?3d` plays the
same steps on the flat map. Add `&map=kelp-forest` or `&map=amazon-rainfall` for the other two
[examples](../examples/README.md). It needs WebGL 2; without it, the flat map is shown.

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
- **On a crowded step the light is shared out.** Threads add their light up, so with more than 36 lit, or more than
  12 meeting at one variable, each is dimmed by the same amount. One lit thread is never brighter than another for
  being less crowded.
- **Background names stand back** where they would land on another name or be cut off by the edge of the stage; the
  flat map lets them overlap. Names the step is about always show, and with category words on every name does.
- Dust in the air is decoration. The picture is darker behind captions, cards and statements.

## What it was tried on

Every settled step of each map, compared with the flat map: which variables, links, ends, dashes, labels, badges and
loops show. The dummy maps were made only for this and hold no claims.

| Map | Variables, links | Links compared | Differences | Names or badges that clash, flat → cinematic |
|---|---|---|---|---|
| Polycrisis | 41, 132 | 9,240 | 0 | 4 → 4 |
| Kelp forest | 17, 22 | 352 | 0 | 0 → 0 |
| Amazon rainfall | 28, 49 | 882 | 0 | 2 → 0 |
| Dummy, tiny | 3, 3 | 21 | 0 | 0 → 0 |
| Dummy, in columns | 60, 140 | 980 | 0 | 20 → 15 |
| Dummy, large and messy | 120, 320 | 2,240 | 0 | 218 → 127 |

Background names standing back (8 on the columns, 61 on the large map) are the one intended difference.

Drawing one frame at 1920 × 1080 (median, with the frame finished by the chip): on an Intel UHD laptop chip 19 ms
for the polycrisis map, 15 ms for the other two examples, and never over 26 ms; on an NVIDIA RTX 4070 laptop chip 2
to 3 ms. The large dummy map lit all at once takes some 73 ms on the Intel chip, which is not smooth, and 5 ms on the
NVIDIA one.

## What it does not cover yet

- A step that lights everything on a map of 60 variables or more is still too crowded to read, as it is on the flat
  map: the names it lights are never set back.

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
