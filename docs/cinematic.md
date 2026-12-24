# The 3D map

An optional way to show a story's map: in three dimensions, lit like the landing page's film. The flat map stays
the default, and editing always happens on it.

## Choosing it

| Where | How |
|---|---|
| The project | The Studio: **Map**, **Look**, **Map when presented**. The command line: `loopweft theme talk.loopweft --map-style 3d`. Saved in the file as `theme.mapStyle` ([the format](format.md)). |
| While presenting | **M**, in the audience window or the console (or the console's **3D map** button), switches the audience's map between flat and 3D at the step on show. The project does not change. |
| One export | The Studio's HTML, Pictures and Video cards ask **Flat** or **3D**, starting as the project has it. The command line: `--map-style flat` or `--map-style 3d`. |

Only the dark stage (`cinematic-dark`) has a 3D map. On the light and high-contrast stages the map is flat, and the
checks say so if the project asks for 3D.

**Always flat:** the map and story editors, the console's own preview, SVG drawings, and PDFs.

**The one-file HTML** holds what draws the 3D map only if it is exported with a 3D map (about 0.6 MB more). A flat
one has no M key.

To try it on the [examples](../examples/README.md), run `npm run player` and open <http://localhost:5182/?3d>; add
`&map=kelp-forest` or `&map=amazon-rainfall` for the other two.

## When it cannot run, or should not move

- **A computer that cannot draw it shows the flat map.** It needs WebGL 2 and a graphics chip: a browser drawing in
  software is too slow for a talk. The console then says "3D can’t run here: flat map".
- **If the graphics chip stops during a talk**, the flat map takes over at the same step.
- **Reduced motion:** where the computer is set to show less motion, the camera cuts from shot to shot and nothing
  drifts. Links still trace and trends still land, as on the flat map.
- **Low power (L):** a smaller picture, 30 frames a second, and a camera that holds still between moves, so a held
  step draws nothing new.

## What it may change, and what it may not

A step means the same on both maps. They share `resolveMap` (levels, labels, trends, loops), `schedule` (what
moves when), `ambientWalker` and the label placement. The cinematic map adds only staging:

- **Depth is not data.** What a step is about stands at the map's own plane; the rest sits behind it. A small
  scatter, fixed by each variable's id, gives the web some thickness.
- **The camera frames what the flat camera frames**, then steps to the side, draws back on long moves, leans
  towards what is moving and drifts slowly. With no subject it faces the map squarely.
- **Because of that, background variables are not where the flat map shows them.** The subject stays within a
  few dozen pixels.
- **Links end as on the flat map:** an arrowhead (+), a bar (−), or a question mark in a ring where the sign is not
  known, which always faces the camera.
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

## What it does not cover

- A step that lights everything on a map of 60 variables or more is still too crowded to read, as it is on the flat
  map: the names it lights are never set back.
- The light and high-contrast stages have no 3D map.

## Exports, and identical output

PNG pictures, video and GIF can show the 3D map, drawn at the export's own size: 1920 × 1080, or 3840 × 2160 for a
large picture, whatever the screen. A GIF has only 256 colours, so its soft light shows bands; MP4 suits it better.

Loopweft promises the same bytes for the same input. Every position, light and camera of the 3D map is worked out
from the story and the `Motion` clock, so that part always holds. The pixels a graphics chip draws do not: two runs
on one chip can differ by a shade nobody would see. So:

- **The command line draws a 3D map in software** (Chrome's SwiftShader). Two runs give the same picture, byte for
  byte, on the same computer and browser version. It takes about three times as long.
- **`--graphics-chip` draws it with the computer's chip**: faster, and it looks the same, but the file is not the same
  byte for byte. The export says so.
- **The Studio draws in the browser it runs in**, which uses the chip, and says so.

A flat export is not touched by any of this. If a browser can draw no 3D map at all, the export is flat and says so;
it never changes from one to the other half way.
