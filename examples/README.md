# Examples

## `polycrisis.loopweft`

The map and story of *Global Polycrisis: the connections that change everything*, a 14-minute talk. It is a
qualitative, evidence-informed synthesis of nine published studies and two of their supplements (with three
institutional web pages for the history of the word), not a calibrated causal model.

| Part | What it holds |
|---|---|
| Map | 41 variables in 7 domains (categories with their colours), playing 4 roles (stress, trigger, crisis, response), and 132 signed links |
| Links | Their mechanism (common stress, cascade, feedback, intervention, response, side-effect), whether they are conditional, their evidence level (explicit, synthesis, illustrative), a rationale, and 1 to 4 citations with page numbers |
| Loops | 18 named loops, with cautions and citations; the map holds 5,636,759 loops in all (342 of up to six links), leaving the two documented side-effects out |
| Sources | 14 sources with full APA 7 references, DOIs, licences and what the map draws from each |
| Layout | The talk's hand-tuned positions, short map labels, domain halos and one link bend |
| Story | 11 scenes and 70 steps, each with its map state, overlays, a cue for the presenter and speaker notes |
| Images | One: Fig. 5 of Richards, Lupton and Allwood (2021), CC BY 4.0, shown with its credit and citation in scene 5 |

### Where it comes from

It is converted from the talk's own files, which stay private, by
`packages/model/src/importers/polycrisis.ts`. The converter never edits the talk; it checks that the
result is valid, and stops if anything in the talk no longer matches its rules. To rebuild the file:

```bash
npm run convert:polycrisis -- --deck <folder of the talk>
```

The same talk always gives the same bytes. The tests rebuild it and compare, wherever the talk is
available (see [CONTRIBUTING.md](../CONTRIBUTING.md#the-polycrisis-example)).

### What was cleaned up

The talk was one person's presentation; the example is for anyone. So:

- **Left out:** the fake title page that opened the talk (build S00.1), the full scripts and the closing
  line of each scene, and the speaker notes about the fake page and the presenter's introduction.
- **Title page:** the title and subtitle stay; the presenter's name, programme, course and university do not.
- **Reworded:** three step labels and cues that addressed the room or spoke for the authors ("our map"
  became "the map"; "our reading" became "an interpretive reading, not from the source"), and four speaker
  notes that spoke to the talk's own audience ("this room knows each one", "the class knows the notation",
  "speak to the room", "without deflating the room"), so they suit any audience.
- **Renumbered:** with the fake page gone, the title page is step 1 of its scene.
- **Corrected:** the year of Søgaard Jørgensen et al. (source J) is 2024, the year of its issue (379(1893),
  January 2024), as APA 7 gives it and as the example already did for Delannoy et al.; the talk had 2023, the
  year it was published online. The reference, the label and the two key facts that cite it (scenes 6 and 10)
  say 2024; its supplement (JS) keeps its own date, 2023. Agreed at the Phase 3 checkpoint review.

### Another study's figure

In scene 5 (step 6b) the talk set Fig. 5 of Richards, Lupton and Allwood (2021), their empirical causal loop
diagram, beside the map. The example shows it as an image overlay: the talk's own file, with its caption, its
credit and a citation of the study (source RI, p. 13). The study is published under CC BY 4.0, which allows
showing the figure with credit. It is the example's only image and about half its size (some 270 KB of
510 KB). Confirmed at the Phase 4 review.

### Audience diagrams

The converter adapts six custom visuals into editable [card diagrams](../docs/format.md#card-diagrams).
Scene 2 traces the term's history and introduces four framings. Scene 3 explains why connected systems
can become less stable. Its landscape shows slow stress, a trigger and a crisis. Scene 10 revisits it
with a new basin. Scene 4 compares a buffered shock with an escalating one.

Scene 5 counts directed cycles through highlighted links at conversion time. On step 6a the scope
changes to cycles of at most six links across the map (342). These are structural paths. Their existence
does not establish that the feedback is active.

Scene 6 uses the 14 traps and 87 directed interactions from [Søgaard Jørgensen et al., supplementary
Table S4, pp. 23–29](https://doi.org/10.6084/m9.figshare.c.6858564) (CC BY 4.0). Labels are shortened.
Solid arrows show 81 amplifying or likely amplifying effects. Dashed arrows show six dampening or
likely dampening effects. The correspondences with the map on step 4b are an interpretation.

The public adaptation lives in `packages/model/src/importers/story-visuals.ts`. Rebuilding the example
tests the same adapter without requiring the private deck. The original artwork stays private.

### What stays in the talk

Also not carried over: the four named pathways and the Fig. 9 stages (the steps that use them keep their lit
links), the trap reference layer, the authoring rules, revision notes, node scale (every node was
"global"), and the file names of the source PDFs.

### Conventions worth knowing

- Ids come from the talk: variables such as `food_insecurity`, links `E001`–`E133` (`E048` was split in
  two), loops `R1`–`R16`, `B1`, `B2`, and source tags such as `L` (Lawrence et al., 2024).
- The role with id `intervention` is named "Response", as in the talk's legend.
- The two documented side-effects (`E128`, `E129`) are of an optional link type: hidden unless a step
  lists them, and left out of automatic loop counts.

## `kelp-forest.loopweft`

*When the stars died*: how the bull kelp forests of northern California became urchin barrens from 2013 on. A
small map with a clear plot: 17 variables, 22 links, 2 named loops, 5 scenes and 16 steps, from four open-access
studies.

- **One link is conditional.** Whether warm water made sea star wasting disease worse is disputed: Harvell et al.
  (2019) link the steepest losses with warm water; McPherson et al. (2021) cite evidence that the pathogen does not
  depend on temperature; Rogers-Bennett and Catton (2019) say warm water did not start it but may have made it
  worse. The link cites all three and is dashed.
- The studies do not know whether losing the predators or a surge of urchin larvae did more. The map shows both.

## `amazon-rainfall.loopweft`

*The forest that makes its own rain*: how warming, drought, fire and clearing could push the Amazon past a tipping
point, and what holds it back. A denser map with long names: 28 variables, 49 links, 3 named loops, 6 scenes and 18
steps, from six studies, most of it from Flores et al. (2024).

- **One link has no sign (`?`).** How the forest responds to more CO₂ is "still poorly understood" (Flores et al.,
  2024, p. 559). `loopweft validate` warns about it, on purpose. It has a link type of its own, dotted and flagged,
  because a presentation otherwise draws a `?` link with the same arrowhead as `+`.
- The safe limits and thresholds in scene 3 are the ones Flores et al. suggest. They call them potential, and note
  that most models find a collapse of the whole forest unlikely this century.
- Brando et al. (2014) was read as an abstract only, and is cited only for what its abstract says.

### Both of them

- Qualitative maps: a link says which way an effect goes, never how large or how likely it is.
- Every link cites a source. Its **Basis** field says whether the source describes the link (*Stated*) or the map
  puts it together from what the source says (*Reading*).
- Page numbers are given where the source has them and they were checked in it. Others name the section.
- The loops are readings of the studies, not measured loops; each one's caution says so or says what is uncertain.
- Both are laid out by hand. To play one on this machine, run `npm run player` and open
  <http://localhost:5182/?map=kelp-forest> or <http://localhost:5182/?map=amazon-rainfall>.
