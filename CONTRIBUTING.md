# Contributing to Loopweft

Thank you for helping. Loopweft is built in small, reviewed slices; this page explains how.

## Setting up

1. Install Node 24 (the version in `.nvmrc`), and Chrome or Edge: the Studio's end-to-end tests, and the
   tests of the exports drawn in a browser (pictures, the slides, video), drive the browser already on the
   computer, so none is downloaded (`LOOPWEFT_CHROME` names another one).
2. Clone the repository and run `npm install`. This also points git at the versioned hooks in `.githooks/`,
   so `git push` first runs the fast checks.
3. Run `npm run verify`. It should pass before you change anything.

## Making a change

- Work on a branch named `slice/<phase>-<slug>` and open one pull request per slice.
- Keep each slice vertical and shippable: code, tests and docs together, nothing half-wired.
- Run `npm run verify` before you push and paste its summary into the pull request. GitHub Actions runs the
  same gate on Windows, macOS and Linux.
- Follow [AGENTS.md](AGENTS.md): deterministic outputs, never invent data, permissive dependencies with
  exact pins, erasable TypeScript syntax and `.ts` import specifiers.

## Your rights and Loopweft's

Loopweft is under the [PolyForm Noncommercial License 1.0.0](LICENSE) with [extra permissions](PERMISSIONS.md), and
[businesses can buy a licence](COMMERCIAL.md). By opening a pull request you confirm that the work is yours to give (or
say in it whose it is and under what licence), and you let the licensor, Tashi D, use it and license it to others as part
of Loopweft on any terms, including paid licences and later versions of this licence. You keep the copyright in your
work, and you are not paid for it. If you do not agree, please open an issue instead of a pull request.

## Adding a dependency

Every dependency, development tools included, must use one of the licences listed in
[AGENTS.md](AGENTS.md#principles-non-negotiable), and every version must be pinned exactly to a release at
least two weeks old:

```bash
npm install --save-exact --before=2026-10-03 some-package@1.2.3
```

Use the date two weeks before today, then read the `package-lock.json` diff: new transitive packages are
pinned to the same cut-off. `npm test` fails if any locked package has a licence outside the list.

## Code from other projects

Code copied from DataViz or from the polycrisis deck starts with a `Source:` comment naming the original
file and commit. Copy engine code only, never private notes, research data or credentials.

## The polycrisis example

`examples/polycrisis.loopweft` is generated from a private presentation by
`npm run convert:polycrisis -- --deck <folder>`. The tests check the committed file everywhere; where the
presentation is available they also rebuild it and compare byte for byte. To point the tests at it, set
`LOOPWEFT_POLYCRISIS_DECK`, or create `.local.json` (git-ignored) at the repository root:

```json
{ "polycrisisDeck": "C:/path/to/PolycrisisPresentation", "privateWords": ["a name", "a course code"] }
```

A linked worktree (`git worktree add`) shares the repository but not its git-ignored files, so it reads the
main checkout's `.local.json` too: a setting that its own `.local.json` gives replaces the main checkout's, and
any other comes from the main checkout. Elsewhere (and on CI) those two tests are skipped.

`privateWords` lists words that must never appear in the example, such as the presenter's name. They live
only in `.local.json` (or `LOOPWEFT_PRIVATE_WORDS`, comma-separated) so the repository never contains them;
the converter refuses to write an example that contains one, and a test checks the committed example.
Another test ([`test/repo.test.ts`](test/repo.test.ts)) looks for them in every file of the repository: as
staged for the next commit, as on disk, and in untracked files that git does not ignore. Before each push, the
pre-push hook ([`scripts/check-push.ts`](scripts/check-push.ts)) also looks for them in everything the push
sends: the names of the refs it pushes to, its annotated tags, and every commit the remote does not already
hold (the message, the author's and committer's names and emails, every other header, such as a merged tag,
and the name and contents of every file the commit adds or changes), so a word that a later commit removes
still stops the push. Where no words are set, as on CI, it checks nothing and says so in one line; where it
cannot tell whether any are set (git cannot name a linked worktree's main checkout, or `.local.json` is not
valid JSON), it stops the push.

### Reviewing the exports

`npm run review:exports` makes a sample of every export of the example with `loopweft export` (the HTML file,
pictures, drawings, the three PDFs, video and GIF) into `review/phase6/exports/`, and `review/phase6/index.html`,
a page that shows them with what to check by hand (the PDFs in a reader, the MP4 in a video player and
PowerPoint, an SVG in PowerPoint and Word). It takes about ten minutes, most of it the whole story as video;
`--quick` leaves that out, and `--out <folder>` writes elsewhere.

### The agent dry run

`npm run review:agent -- --agent claude|codex|agy` gives a fresh AI agent what a person would give it (the Studio's
"Copy agent instructions" message and a short brief, by default the Phase 7 checkpoint's), in an empty folder outside
the repository with `loopweft` on its PATH, and keeps everything it did in `review/phase7/run1/<agent>/`: the prompt,
the agent's own event stream and a readable transcript, its folder afterwards, `loopweft validate` of the map, and a
summary. `--brief <file>` gives another brief, `--model` another model, `--out` another folder. It uses the agent's
own account. Claude Code is held to `loopweft` commands and file tools in its folder; Codex and Antigravity (`agy`)
cannot be held to anything, so their transcripts are the record of what they ran and read.

### Comparing renders with the presentation

`npm run review:capture` takes a still of every step of the example, played by its exported HTML (the site's
`demo/`), and, where the
presentation is available, of every build of the presentation from its own built `dist/` folder (served
read-only; nothing is written into it). `npm run review:diff` measures where each pair differs (a share of
the picture, and an image: teal where only Loopweft draws, magenta where only the presentation does).
`npm run review:sheets` then lays each pair side by side: contact sheets as PNGs, and an `index.html` with
every pair and its difference at full width, in `review/phase1/`. All three take `--out <folder>`; the
capture also takes `--only S04.2a,S05.2` and `--no-deck`. The stills include the presentation's own title
page, so `review/` is git-ignored: keep them out of the repository.

## Running the Studio

`npm run studio` serves the Studio (`apps/studio`) on this machine; add `?example` to the address to start
with the polycrisis example. The published copy is at <https://tashiikid.github.io/loopweft/studio/>.

## Presenting the example

`npm run player` serves the presentation player (`packages/player/page`) on this machine with the polycrisis
example:
- on its own, the start page;
- `?view=presenter`, the console;
- `?view=audience`, the slides that follow other windows of the same presentation (`&rehearse` for the
  slides alone, with notes on N).

The published copy is the example exported as one HTML file, at
<https://tashiikid.github.io/loopweft/demo/>.

## Reporting problems

Open an issue with what you did, what you expected and what happened instead. For a `.loopweft` file that
misbehaves, attach the smallest file that shows the problem, if you can share it.
