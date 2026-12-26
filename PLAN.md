# Virtual Condition: build plan

A free, open-source puzzle game that teaches GD&T. The player puts controls on a drawing, watches what those controls allow the part to become, then releases the drawing to a shop that makes the worst part it legally permits.

This plan is written for a Claude Code agent to build from, and for the project owner to review. Numbers marked *measured* came from the engine and its tests, or from planning experiments.

**Status:** M0 to M3 are done. The owner approved puzzle 8 on 23 December 2026. M4 is under way: puzzles 1 to 7, 9 to 13 and 15 to 18 can be played as drafts, with 36 draft handbook pages, and wait for the owner's review.

## 1. Decisions already made

| Topic | Decision |
|---|---|
| Standard | ASME Y14.5-2018 only. Y14.5.1-2019 guides the maths. ISO may come later. |
| Final check | The shop makes the worst legal part and tries to assemble it. |
| While editing | The part and its bounds update live, with sliders. |
| Input | Controls are applied directly to the drawing views. Any reasonable value can be typed. |
| Units | Metric only. |
| Devices | Desktop and tablet first. Phone should work, but does not block a release. |
| Content | The agent drafts the first 16 puzzles, including profile and runout. The owner reviews every one before it is published. |
| Under-controlled parts | Never pass. Every feature, and every member of a pattern, must be accounted for. |
| Hosting | Static site on GitHub Pages, on a custom domain from the first public release. |
| Name | Virtual Condition (availability is covered in section 13). |

## 2. How a puzzle plays

1. **Brief.** One or two sentences on what the assembly must do, with a short view of the parts in use.
2. **Drawing.** The player adds or edits controls on the 2D views. Some controls may be locked.
3. **Bounds.** The 3D view shows what the current drawing allows. Sliders let the player explore it.
4. **Release to shop.** The engine checks the drawing, then looks for a legal part that fails.
5. **Result.** One of four outcomes, always with a reason:

| Outcome | Meaning | What the player sees |
|---|---|---|
| Sent back | The drawing breaks a rule, or leaves something uncontrolled | The callout or loose feature circled in red pencil, with the reason in plain words |
| Jams | A legal part fails its function | That exact part failing, with the feature and the amount in mm |
| Works, but wasteful | Every legal part works, but good parts are rejected | A good part going into the scrap bin, and the score |
| Solved | Every legal part works, and few good ones are rejected | The full assembly sequence |

There is no single answer key. Any drawing that meets the function passes. For example, on a flat face with no datum references, profile of a surface and flatness with the same value both count.

**Score.** Each puzzle has a fixed, seeded batch of 2,000 simulated parts. The score is the number of working parts the player's drawing accepts, divided by the number the reference answer accepts. The batch spread is a stated assumption, not real process data, and the game says so. Do not invent a cost in dollars.

**Convention.** Exactly zero clearance counts as a fit. Use a numerical allowance of 0.000001 mm.

## 3. The live bounds view

This view is where most of the learning happens, so it gets the most design attention.

**What it draws for the selected control**
- The tolerance zone, in its true shape, at its true position and orientation to the datums.
- The feature's inner and outer boundaries: virtual condition on one side, resultant condition on the other.
- The part itself, moving slowly through legal states so the zone reads as freedom rather than a static shape.
- The degrees of freedom removed by each datum reference, in order.
- For profile: the band on each side of the true profile, equal or unequal, with an example edge wandering inside it.
- For runout: the shaft turning against an indicator, with the reading traced as it moves. Circular runout reads one section. Total runout sweeps along the surface, so taper becomes visible.
- For anything still loose: the feature visibly sliding, tilting or turning in the way the drawing allows.

**Two kinds of slider. They must look different.**

| Slider | Changes | Examples | Colour |
|---|---|---|---|
| Drawing slider | The player's drawing | Tolerance value, size limits, projected height | A white rule with a marking blue pointer |
| Part slider | One example part inside the drawing's limits | Actual size from MMC to LMC, position in the zone, tilt, form | A boxwood rule with a dark bar |

Moving the actual size away from MMC on a control with the MMC modifier must visibly grow the zone, with a readout such as `0.2 stated + 0.1 bonus = 0.3`.

**Part sliders cover everything the drawing allows.** They are never limited to what decides the fit, since that would hint at the answer and hide what the other callouts do. If a callout is on the drawing, the player can see what it permits. Three views keep the sliders few and the picture clear:

| View | Part sliders | Drawn |
|---|---|---|
| Place | Hole size, hole position | 20× |
| Lean | Hole size, hole lean | 20× |
| Face A | Bow of the seating face, thickness of the plate | Each at its own factor, stated on screen |
| Outline | Size of the outline | Its own factor, stated on screen |

Puzzles 13 and 14:

| View | Part sliders |
|---|---|
| Edge | Where the edge is in its zone, and how much it ripples |
| Face A | Bow of the seating face, thickness of the plate |
| Sides B, C | How far each side is from square |

Puzzles 15 and 16:

| View | Part sliders |
|---|---|
| Surface | Size, wobble and taper of the surface between the journals. With total runout, taper gets what wobble leaves |
| Journals A, B | Size and wobble of the two journals |
| Lengths | How long the surface and the journals are |

**The tags beside the part** say what the drawing allows. On a desktop they are open. On a tablet or phone, where they took up most of the bench, each is only its headline until it is tapped, and one is open at a time. So a headline must make sense by itself, such as "Moves 0.05 at most".

- A profile zone is drawn as the whole surface envelope, from the seating face to the top of the plate.
- A bowed face uses up some of the thickness: the plate must fit between two planes as far apart as its upper limit (Rule #1), and be no thinner than its lower limit anywhere.

- Picking a locked frame on the drawing opens the view that shows it.
- A slider never moves the part outside what the drawing allows. Where nothing limits it, the slider still works and reads "no limit".
- The mating part has no sliders before release, because lining it up by hand would give the fit away.
- The notes and the picture must describe the same thing. Perpendicularity with no datum holds nothing square, so the holes lean and the note says why.

Every drawing slider is tied to a typed field. Typing a value moves the slider, and the reverse. Part sliders never affect the score.

**Do not give away the answer.** The view shows the consequences for the player's own part. It does not compare them with the mating part until release. The first two or three puzzles may show the mating boundary as a teaching aid (`show_mate_boundary: true`).

**Exaggeration.** Real deviations are too small to see. Use:

    shown = reference + k × (actual − reference)

Mating features must share the same reference size and position, so clearance and interference are magnified equally and a fit never looks like a clash. Always show the factor on screen, for example `Errors drawn 20× larger`. Puzzle 8 uses 20 over the whole slider, so the picture does not jump, and drops to 10, 5, 2 or 1 for very large typed values. Add a test that the exaggerated scene touches, clears or overlaps exactly when the engine says so.

## 4. Applying controls to the drawing

The player picks a tool (datum feature, size limits, or a geometric characteristic), then a target on a drawing view. Valid targets glow once a tool is picked. Picking the target first and the tool second works too, by pointer, finger or keyboard.

**Where a control is attached changes its meaning.** The interface must keep these apart, and several puzzles depend on it:

| Attached to | Controls |
|---|---|
| Surface outline, extension line, or leader to the surface | The surface or its line elements |
| The size dimension of a feature of size | The axis, center plane, or derived median line or plane |
| Datum symbol on the surface or extension line, clear of the dimension line | A datum from that surface |
| Datum symbol in line with the size dimension, or on its frame | A datum axis or center plane |

**A larger drawing.** A button on the sheet gives the drawing the whole screen, with the frame editor under it. Everything on it still works, and text and lines grow with it. On a phone the drawing gets larger than the screen and is moved with a finger. The owner asked for this on 24 December 2026.

**Several sheets for one part, once a part needs them.** The tabs on the paper now hold one drawing for each part, and a part could have "Sheet 1" and "Sheet 2" there. Every part has one sheet for as long as that can be read, because the player has to compare callouts, and turning pages hides half of them. The first parts that may need more are those with two hole patterns, in package 3. Each sheet would then say which features it shows, and a frame sent back would open the sheet it is on.

**Frame editor.** Sits at the foot of the drawing sheet, large enough for a finger, and edits the frame that is marked on the drawing. Compartments are filled left to right: characteristic, diameter symbol, value, modifiers, datum references with their own modifiers. Everything works by keyboard and by touch.

**Counts.** A callout covers one feature unless it states a count such as `4X`, or the player attaches a callout to each feature. The count is a typed field on the size callout, and frames attached to that callout cover the same features. Leaving it out is allowed while editing and sent back on release.

**Typed values.** Accept 0 to 99.999 with a resolution of 0.001 mm. Display metric style: a leading zero below 1, no trailing zeros, and matching decimal places within a pair of limits. A valid but silly value is allowed, because the shop will show why it is silly.

**Also needed:** undo and redo, clear, compare with the previous attempt, and restoring an unfinished attempt after a reload.

## 5. Architecture

One TypeScript package with strict folder boundaries, enforced by lint:

```
src/
  engine/     Pure TypeScript. No browser, React or three.js imports.
    model/      parts, features, controls, datums, units
    rules/      rules library, drawing checker and under-control audit
    bounds/     zones and boundaries for the live view
    judge/      worst-part search, closed-form checks, score
    motion/     seating order, degrees of freedom, contact points
  parts/      Reusable part shapes (plate, shaft, bracket ...)
  puzzle/     Puzzle file format and loader
  handbook/   Handbook page format and loader
  drawing/    SVG drawing views, dimensions, frames, own symbol set
  stage/      three.js scene, bounds display, assembly animation
  app/        React interface, progress, routing
    acts/       What each kind of feature shows and says: sliders, notes, live scene, release
                PuzzleScreen is for drawing a frame, QuoteScreen for choosing between quotes. What they share is in screen-hooks and screen-parts
puzzles/      One folder per puzzle: puzzle.yaml and review.yaml
handbook/     One folder per page: page.yaml and review.yaml
tools/        Check, sweep, review packet and new-puzzle commands
tests/
```

**The 3D model never decides pass or fail.** The engine works on feature parameters. The 3D view and the drawing both display engine results.

| Need | Choice | Reason |
|---|---|---|
| Build | Vite, TypeScript strict mode | Static output, simple hosting |
| Interface | React with hand-written CSS | Familiar to contributors; no stock component look |
| 3D | three.js, used directly | The stage is a timeline, not a component tree |
| Solid shapes | Own extrusions with a flat cut (`stage/solids.ts`) | Enough for plates and pins. Add Manifold (WebAssembly, 225 KB compressed) when a part needs real solid operations |
| 2D views | SVG generated from the feature list | Crisp, selectable, no projection step |
| Heavy work | Web Worker | Sliders stay smooth |
| Puzzle schema | Zod, exported as JSON Schema | Editor autocomplete and clear errors |
| Offline | vite-plugin-pwa | Works without a connection after the first visit, and can be installed (`src/app/offline.ts`) |
| Tests | Vitest, fast-check, Playwright | Unit, property and browser tests |

OpenCascade is not shipped. It is 7.2 MB compressed, and a similar flange took about 290 ms in an unoptimised test (*measured*). If a later part needs true hidden-line views, use it at build time only.

### Core types

The full definitions are in `src/engine/model/types.ts`. The ideas that matter:

- **Features** are planes, patterns of cylinders, profiled edges, or turned surfaces. New shapes are added here.
- **Controls** record the characteristic, the feature, whether they attach to the surface or the size dimension, and a list of segments. Segments are a list so composite frames do not force a rewrite.
- **Seating** lists the datum letters in the order the part meets its supports. The audit and the animation both use it.
- **Requirements** say what the assembly must do. Each kind supplies three things: a closed form, a search, and a test for one manufactured part (`src/engine/judge/requirements.ts`).

### Engine functions

| Function | Purpose | Limit on a mid-range tablet |
|---|---|---|
| `checkDrawing` | Rule violations, and anything left uncontrolled | 5 ms |
| `featureBounds`, `profileZone` | Zones and boundaries for the live view | 4 ms |
| `createJudge` | Prepares a puzzle once: simulated parts and reference score | 1 s |
| the judge it returns | Outcome, margin, worst legal part and score | 300 ms |
| `motion` | Seating steps, degrees of freedom, contact points | 20 ms |

*Measured* on the planning machine: about 50 to 160 ms per verdict for puzzle 8 and under 20 ms for the others. Tablet speed still has to be measured on a real tablet, as part of the M2 review.

## 6. How pass or fail is decided

Each puzzle names one or more functional requirements. Each requirement type is engine code with its own tests:

| Built | Still to build for package 1 |
|---|---|
| `assembles`, `bolts_through`, `screws_through`, `passes_through`, `lines_up`, `aims_at`, `closes_on`, `max_clearance`, `max_offset`, `center_distance`, `min_wall`, `thickness_within`, `max_variation`, `max_gap`, `max_step`, `max_fim`, `leaves_room`, `lowers_over`, `seats_in`, `keeps_gap` | None |

Every requirement is checked two ways:

1. **Closed form.** Virtual and resultant condition, fixed and floating fastener formulas, and linear worst-case stacks.
2. **Search.** Look for the legal part with the smallest margin. For pins and holes, find the best rigid shift and rotation of one part against the other, then find the deviations that make even that best fit worst.

**Rules for combining them**
- "Solved" requires the closed form to prove it, wherever a closed form exists.
- "Jams" requires an actual failing part from the search, because the player has to see it.
- If the two disagree, the build fails. Never pick one silently.
- A requirement with no closed form is labelled `search-only` in the review packet, and CI runs it with many more starting points than the browser does.

**Evidence so far (*measured*).** For four Ø10 pins with Ø0.1 position at MMC, entering Ø10.3 minimum holes, both methods put the limit at Ø0.2. Tests compare the methods on hundreds of random pin patterns, profile zones and runout frames. The pattern solver is also checked against brute force on random, uneven patterns.

**Speed.** Inspecting 2,000 simulated parts was most of the cost of a verdict. `fits` in `judge/fit.ts` now settles the clear cases with two exact shortcuts before running the full fit. A test compares it with the full fit on 4,000 random patterns. The sweep of puzzle 8 went from 24.6 s to 5.4 s (*measured*).

**Random sampling (Monte Carlo) never decides pass or fail.** It is used for one thing, the score: 2,000 simulated parts, always the same ones, show how many good parts a drawing would scrap. A worst case is too rare for sampling to find reliably. Position ⌀0.3 at MMC on puzzle 8 fails by 0.1, yet only 10 to 22 of 2,000 random covers jammed, even against the worst dowels (*measured*, three seeds). Sampling could earn a place in package 6, where statistical stack-ups are a topic of their own.

**Lessons to keep**
- The first fast solver agreed perfectly with the closed form on symmetric patterns, yet was wrong by up to 0.22 mm on random ones. Always test solvers on random, asymmetric cases.
- The first runout search stalled below the true worst case, and the comparison caught it. The fix was a better search, not a wider limit.
- Property tests return promises. One that is not awaited passes without checking anything, so lint now rejects it.
- After adding engine code, plant a few bugs and confirm a test catches each one.

### Under-controlled parts never pass

`src/engine/rules/audit.ts` starts from every feature on the drawing and asks what holds it. It works out which slides and turns the datum references stop, and reports whatever is left. Because it starts from the features, one that nobody thought about is reported rather than missed.

A drawing is sent back when:
- a feature has no control, or could still slide, tilt or turn in a way that matters
- a callout covers fewer or more features than the pattern has, such as a missing `4X`
- the members of a pattern are not held to each other
- a plate has no limits on its thickness, or a pin none on how far it stands out
- a datum feature is not held to the datums before it, or the primary face has no form control
- the callout is one the game cannot judge yet. This is worded as a limit of the game, never as the player's mistake

The same audit runs on the locked part of every puzzle, so a drawing we hand the player must be complete apart from their own feature. A test also removes each frame, datum and count from every reference answer in turn and requires each result to be sent back.

**Other ways to cover a pattern.** The check is on coverage, not on the text `4X`. When the drawing tools gain separate callouts per hole, or a general note, those must count as well. Until then the count is the only way offered.

### Simplifications in the engine

These are safe for the current puzzles, but the reviewer should know them:
- Rotations are treated as small, which holds at tolerance scale.
- Cylindricity on a turned surface is judged by what it leaves of the taper: how much the radius may change from end to end, about an axis that no frame holds. It never holds a surface by itself. Only without a datum and without a modifier.
- Sections of a turned surface are treated as round. An out-of-round section within the size limits cannot reach further.
- Datum faces are treated as flat and square when judging. Their own controls are shown but not scored.
- The worst part for a pattern keeps its axes square. A test confirms tilted legal parts are never worse.
- A single pin, rod or boss is judged by the room it needs from end to end, as in puzzles 1 and 2. The opening is a perfect hole of the size given, as long as the part. A rod bends in one even arc, and a boss is straight, so a drawing that asks for a boss to be both square and straight is refused for now.
- A cover or a spacer is judged from its heights at five even places across, as in puzzles 3 and 6. What it rests on is perfectly flat, and so is a datum face, whatever flatness that face is allowed. A cover is taken as free, before any screw pulls it flat.
- A pin shorter than its bushing is judged over its own length. Rule #1 keeps each pin inside its largest size, so none can be too bent.
- A single bore is judged when the datums hold it, as in puzzles 7 and 12. It is then measured from them, not from wherever it fits best.
- A screw goes where its thread points, exactly, as in the handbook. A real one has a little play in its thread. It is judged against the thickest cover, in the thinnest base, since a short thread lets it lean the most.
- A head that comes down over studs, as in puzzle 10, stays level all the way. A stud is straight, and stands exactly where its thread points. While the head hangs it can move over and turn, to wherever its holes clear the studs best. Once its lip is in the bore, it can only do that by as much as the lip has room. A few heights decide: the tips of the studs, the last height where the head goes all around them, the lip at the rim, and the seat. `judge/lowering.ts` has the reasons, and a test compares them with every height in between.
- In a puzzle with a stated order (`in_order`), the requirements are judged in the order in which they are written, and the first one that fails is what the shop writes back about, even if a later one would miss by more.
- Loose bolts stand square, each in the best place for both plates. A bolt that leans could pass a little more, so the game is on the safe side.
- Three brackets in a row are judged with their sides as flat but out of square, as in puzzle 4. The face is taken as flat, since what it does to the hole is much smaller. It is enough to look at the two worst brackets and a pin that stands square to them: `judge/row.ts` has the proof. The score asks a little more, that each hole leaves the pin its room where the pin belongs.
- A row of parts, as in the battery module, is counted from hole to hole along the faces that touch: `judge/chain.ts`. Every part is at its worst in the same direction, never spread by statistics. The pins are taken to fill their holes, so each end plate sits right over the hole under it. Parts that are pushed together may turn a little until they lie flat on each other, but parts that are bent the same way are not counted on to nest.
- A wheel that turns inside a chain of parts, as in the turbocharger, is judged in one plane, across the axis at the tips of its blades, with every axis square to that plane: `judge/around.ts`. What this leaves out, the lean of the parts, is under about 0.01 in puzzle 18. The face that the cover seats on counts as square to the bearings, and every section as round. Every part may be put on any way round, so whatever is off adds up as if all of it pointed one way. What counts is the narrowest and the widest gap anywhere around the wheel at any moment, and not the average.
- The wall around a bore is measured from a boss that is round and straight at its smallest size, which is the thinnest case that Rule #1 allows.

## 7. Compliance with the standard

**Rules library.** Each rule is one file in `src/engine/rules/library/`, with an ID, a plain-language explanation in our own words, a clause record, and valid and invalid examples that run as tests. Each rule also has a kind:

| Kind | Meaning |
|---|---|
| `standard` | The standard does not allow this callout |
| `incomplete` | The callouts are allowed, but something is left uncontrolled |
| `input` | The numbers cannot be used |
| `unsupported` | May be good practice, but the game cannot judge it yet |

**Clause numbers.** The agent must not state a clause number from memory as fact. It leaves `number: null`, or enters a guess with `status: proposed`. All 22 rules are currently `unconfirmed`. Only the owner sets `status: confirmed`, after checking their copy. Unconfirmed numbers never appear to players.

**2018 details the library must cover**
- Concentricity and symmetry are no longer in the standard. If offered as a trap, explain what to use instead.
- Datum references use RMB, MMB and LMB. Tolerances use RFS, MMC and LMC.
- Rule #1 applies to regular features of size, and does not apply when straightness or flatness is attached to the size dimension.

**Copyright.** Write all explanations ourselves and draw all symbols and figures ourselves. Never commit pages, figures, tables or quoted passages from the standard. Before giving the owner's copy to any AI tool, check that its licence allows it. The workflow above does not need it.

**Wording.** Do not claim the game is certified, approved or endorsed by ASME. Say it is "based on ASME Y14.5-2018" and reviewed by the named reviewer.

## 8. Puzzles

### Format

Part shapes are code. Puzzles are data, so a contributed puzzle can be reviewed without running unknown code.

```yaml
id: p08-dowel-cover
brief: The cover must drop over all four dowels, every time.
parts:
  base:
    use: plate-with-pins
    layout: { rect: [80, 80] }
    pins:
      size: [9.8, 10.0]
      count: 4
      controls: { position: { value: 0.1, modifier: M, datums: [A] } }
  cover:
    use: plate-with-holes
    layout: { rect: [80, 80] }
    holes: { size: [10.3, 10.5] }      # no count, so the player must add it
player: { part: cover, feature: holes, tools: [position, perpendicularity] }
must_hold:
  - assembles: [base, cover]
reference: { count: 4, position: { value: 0.2, modifier: M, datums: [A] } }
expect:
  - { answer: { count: 4, position: { value: 0.2, datums: [A] } }, outcome: wasteful, margin: 0 }
  - { answer: { count: 4, position: { value: 0.3, modifier: M, datums: [A] } }, outcome: jams, margin: -0.1 }
  - { answer: { position: { value: 0.2, modifier: M, datums: [A] } }, outcome: sent-back, rule: count-matches }
```

This is shortened. The complete files are in `puzzles/`.

### What a new puzzle needs

**Answers are never stored as the test of a solution.** The engine works out the bounds of whatever the player draws, then looks for a legal part that fails. The reference answer in the file does two smaller jobs: it is the 100% mark for the score, and a claim for `puzzle:check` to try to disprove.

| To add | Work |
|---|---|
| The same kind of part and function, with other sizes, spacing, words or tolerances | One `puzzle.yaml`, no code. Checked on 23 December 2026 with a 136 × 84 plate on ⌀6 studs, played through the real interface |
| A new shape | A builder in `src/parts/`, plus its drawing layout (`src/drawing/PartDrawing.tsx` picks one) and its solid |
| A new use of holes in a plate, such as bolts through two of them | One requirement, its release step and a few words. Puzzle 9 uses the act of puzzle 8 |
| A new kind of function, such as least wall thickness | One case in `judge/requirements.ts` with a formula and a search that must agree, plus its release step |
| A new kind of feature | All of the above, what holds it in `rules/audit.ts`, and an act |

**Tests grow with kinds of parts, not with puzzles.** On 24 December 2026 there were 3,052 fast tests, of which about 190 repeat for each puzzle or handbook page. A puzzle of a known kind brings one check of its file, which tries hundreds or thousands of answers in about two seconds, and four quick ones. It needs no browser test of its own, or one if it does something new. Browser tests take longest and run at three screen sizes, so they belong to a kind of part.

**An act** is everything the screen needs to know about one kind of feature. The puzzle screen, the bench and the handbook only talk to the act, so none of them change when one is added. For the edge of puzzles 13 and 14 it is:

| File | Holds |
|---|---|
| `src/app/acts/edge.ts` | The views, sliders and scale line, and the film of the release |
| `src/app/acts/edge-live.ts` | What the example part looks like for the sliders' settings |
| `src/app/acts/edge-words.ts` | The paper tags, the release captions and the shop's note |
| `src/app/acts/edge-bench.ts` | Where the lens looks and what the strings point at |
| `src/stage/edge-scenery.ts` | The solids and zones, built from the pose it is given |

Holes, turned surfaces (`shaft`), located bores (`bore`), pins, rods and bosses (`plug`), covers and spacers (`slab`), brackets that are measured one way and used another (`mount`), bores with a beam along them (`aim`), halves (`shells`), rails (`rail`), shafts with several surfaces (`rotor`), parts that share the room in a row (`row`), a head that is lowered over studs (`lower`) and a wheel that turns inside two housings (`turbo`) have the same files. A new kind took about 1,000 lines, tests aside, so look for a shared piece before writing a new one. Shared so far: the frame editor, bench, lens, rules, release bar, ink, solids, tracks for the animation, plate thickness, the dial indicator, and the open bearings and zones around anything that turns (`src/stage/turning.ts`).

**Several features for the player.** `feature:` under `player` takes a list, and then every answer, need and simulated batch is written by the name of the feature. Each one is judged by itself, on one part that is the worst in every way at once, and the weakest one decides. The panel has a switch between them, the sheet marks the one being worked on, and the bench turns to it. The act for shafts with steps (`rotor`) does this for turned surfaces of one part.

**Several parts for the player.** `player:` can also be a list of `{ part, feature, tools, sets_size }`. Each part has its own sheet, tools and switch, and the sheet, the tools and the bench are always about the same one. Such parts are judged together, since what one leaves is what another may take: `less:` under `leaves_room` names them and how many of each there are. The act `row` puts the act of each part next to a view of the whole row (`inside` in `src/app/acts/row.ts`), so the cell keeps the views of a spacer and the end plate those of a bracket. **Not covered yet:** several kinds of feature on one part, and parts that share anything else than a length.

**The lens may not tell its own story.** For the player's own feature it shows a drawing seen from straight above, which turns with the bench, so right on the bench is right in the glass. In every other view it shows the bench itself, enlarged, at the place the rule changes, with that rule's reading under it. A new act names those places in `close` (`plateCloseUps` has them for any flat part). `tests/app/lens.test.ts` checks every view of every puzzle.

**Leaders are chosen, not placed by hand.** A layout offers several ways to draw each leader, and `src/drawing/leaders.ts` picks the set that crosses and crowds least. A test keeps every leader easy to tell from the others at each sheet size.

**A drawing must be complete.** It shows the outer sizes as basic dimensions where a profile locates the outline, the thickness with its limits, and how far pins stand out. The first version of puzzle 8 left these out and the owner noticed. The audit now refuses a plate with no thickness.

**Parts made from pieces.** A puzzle can describe its part instead of naming a ready shape: `use: built`, with `layers` (an outline with corners cut by so much, or a round one, from one height to another) and `bores` (place, size, frames, and a letter if it is a datum). From that one description `src/parts/built.ts` makes the features for the judge, `src/drawing/built-layout.ts` the views with all their dimensions, frames and leaders, and `src/stage/built-shape.ts` the solid. A `machine:` line names what the part works in, and gives that its own sheet, its motion and its failure.

`openings` are holes and pockets that are only for show, such as a combustion chamber or a bolt hole. Each has a place, a size, and the heights it goes from and to. The loader refuses one that goes over the edge of a piece. With `face: {}` in place of `bores`, the player controls the seating face or the thickness instead, as on the cylinder head: `src/drawing/faced-layout.ts` draws it, and on the bench it lies with that face up, turns over and goes on its machine (`src/stage/faced-scenery.ts`).

| Another part like the robot wrist or the cylinder head | Work |
|---|---|
| A part of any shape with a seating face to hold, on another engine | One `puzzle.yaml`, no code. Copy `p03-cylinder-head` |
| Two bores in a housing of any outline, for a gear pair with other teeth | One `puzzle.yaml`, no code. A second housing is tested on the drawing, and has not been played as a puzzle yet |
| A shaft with other lengths and sizes, and any number of surfaces to control | One `puzzle.yaml` with `use: stepped-shaft`. It needs a machine whose `runsIn` says what each surface runs in |
| A round flange with a circle of threads or holes, a bore or a lip, an index hole, and a shell or a dome behind it | One `puzzle.yaml` with `use: round-flange` for each half, and `in_order` with `lowers_over` and `seats_in`. The handbook page about going on in steps shows a second, smaller pair |
| A pump, a fan or another turbocharger: a wheel on a shaft, a housing with its bearings, and a cover around the wheel | One `puzzle.yaml` with `use: stepped-shaft` and a wheel `beyond` its journals, `use: round-housing` twice, and `keeps_gap`. The handbook page about following a gap shows a second one, a small pump |
| Another machine around it, such as a belt or a crane | One description in `src/parts/machines/`, as below |
| Another kind of piece that is toleranced, such as a bolt circle or a slot | The feature in `built.ts`, how it is drawn, and how it is cut from the solid |

`src/drawing/place.ts` finds the place of every callout by itself, for any outline and sheet size. No leader crosses another view, a hole it is not for, or a text, unless the sheet has no other way. `tests/drawing/built-layout.test.ts` checks that at 11 sizes. The search has to stay quick, since it runs while the player waits: at most 0.25 s for the wrist on the slowest size here.

**Machines made from pieces.** What stands around the part is described the same way, in one file of about 90 lines in `src/parts/machines/`: its pieces (outlines and rounds, from one height to another), which of them move together, where each group is at every moment of the run, how it fails, what the shop says then, and what its sheet has to name. `kit.ts` holds the form of that description. From it come the solids on the bench (`src/stage/machines/kit-props.ts`), the locked sheet with its names and notes (`src/drawing/kit-layout.ts`), the motion, and the head of the shop's note. A puzzle names it in one line, such as `machine: { use: disc-brake }`, and the numbers come from the parts and from `must_hold`, so nothing is written twice.

| Machine | Around | It works when | It fails when |
|---|---|---|---|
| `excavator-bucket` | A pin | The bucket curls | The pin has to be knocked, or the bucket rattles |
| `reactor` | A rod | The rod drops and the core goes dark | The rod sticks and the core stays lit |
| `disc-brake` | A disc | The pedal stays still | The pedal kicks back, the caliper stops at the rim, or the pedal goes to the floor |
| `piston-engine` | A seating face | The gasket holds and the engine runs | Flames shoot out where the gap is too wide |
| `diesel-engine` | A rail with a bore along it | The gauge climbs, the injectors fire and the exhaust puffs | The rail splits where its wall is thinnest, and the engine dies |
| `aileron` | A bore in three of the same bracket | One pin goes down through all three and the aileron swings on it | The pin stops on the bracket that is out of line |
| `elevator-shaft` | A bore with a beam along it | The beam lands inside its ring and the car goes up to the last floor | The rails follow the beam, and the car runs into a sill |
| `battery-module` | A row of cells and two end plates | The lid closes and the lamps light one by one | The last cell stands on top and the lid hits it, or the cells knock against the plates |
| `feed-pump` | Two surfaces of a shaft | The needle climbs to its mark, and the seal stays dry | Steam blows out past the lip, the drum grinds and smokes in its bushing, or both |
| `laser-printer` | One long surface of a shaft | The page comes out in one even gray | The page has a dark band at every turn of the drum, or gets paler toward one side |
| `reactor-vessel` | A flange with standing studs, and the head that comes down over them | The nuts go on and the pressure climbs | The head hangs on the tips of the studs, or its lip stands on the rim of the bore |
| `wing-in-air` | A panel in the skin of a wing | Yarn on the skin lies flat in the wind | The yarn behind a step stands up and whips about. This one has its own files too, because the air and the yarn need more than pieces |
| `turbocharger` | A rotor, a housing and a cover | Both wheels spin up and the needle climbs into the green | The blades scrape along the cover and spark, or the air slips back over them and the needle hardly moves |
| `gear-pair` | Two bores | The gripper holds its egg | The gears bind or rattle. This one is older and has its own files, because teeth need more than pieces |

A machine never decides anything. The judge's result picks how it runs. `tests/parts/kits.test.ts` checks the pieces and motion of every machine, and `tests/app/machines.test.ts` plays every expected answer of every puzzle that has one, so a new machine puzzle is covered as soon as its folder is there.

A piece can have several holes, and a machine can have `flats`: shapes that face the viewer, such as a flame. They are never cut in two, and those in front of the cut go with it. For a part that lies along the view it can also have `lying` pieces: rounds, tubes and any other section, from one place along the part to another. They are cut open along the axis, can turn about it, and can come down with the part. `cased` pieces are housings turned about an axis along the view, with a channel wound around them if they have one, as on a turbocharger or a pump. `runsIn` says what each of the player's surfaces runs in there, and how the machine fails when that one is wrong. A machine that `prints` also has a sheet of paper. `src/stage/print.ts` works out how dark each dot on it is from the same surface that is on the bench, and it looks even exactly as long as the surface does its job, which a test checks.

Machines work with the acts for pins and rods, for discs and seating faces, for brackets, for rails, for shafts with steps, for rows, for a head that is lowered over studs and for a turbocharger. The acts for holes, edges, bores and plain shafts take one when a puzzle needs it.

**Kinds of puzzle.** The player doesn't always start with an empty drawing.

| Kind | In the file | State |
|---|---|---|
| Correct a colleague's drawing | `starts_from`, an answer like any other | Built with the cylinder head, and used again for the wing access panel. `puzzle:check` refuses a start that already works, or that the player could not draw. It can be put back from the list of tries, and taking its frame off is saved like any other change |
| Only the datums can be changed | `only: datums` under `player`, with a `starts_from` | Built with the aileron hinge. Everything else in the frame is locked. Picking a letter that is already there swaps the two. The loader refuses a file whose answers differ in anything but datums |
| Choose between three drawings | `quotes`, each with the name of a shop and an answer | Built with the fuel rail. The player draws nothing. They make a part with the sliders and stamp each quote: order here, lets bad ones through, or scraps good ones. The part on the bench at that moment is the proof of the last two, and only the right shop with two good proofs solves it. `puzzle:check` wants one quote that is the reference, one that lets a bad part through and one that is wasteful, and that a part can show each of them |
| Empty the reject pallet | `rejects`, how far each part is off, with a `starts_from` that turned them all down | Built with the cordless drill. The pallet shows which ones the drawing takes back while the player edits, but only the release says how many really work. The loader refuses a pallet that the first drawing would accept, that the reference sorts wrongly, or where all are good or all bad |
| Put it together in a stated order | `in_order: true`, with the needs under `must_hold` in the order in which they happen | Built with the reactor vessel head. The film and the shop's note stop at the first need that fails, and say what happened before it |
| Read an inspection report and decide which parts to ship | | An idea for a later package |

### Shapes and assemblies

The engine does not judge solid models. It judges features (faces, hole and pin patterns, edges, turned surfaces) and how they are toleranced, so the rest of a part's shape is only for show and can be as elaborate as the artwork allows.

*Checked on 23 December 2026* by giving the engine parts that no puzzle uses:

| Case | Engine | Puzzle file, drawing and 3D |
|---|---|---|
| Bolt circles of 6 and 12, five holes at uneven places, two holes in a row | Works | Not yet: the file can only ask for four holes in a rectangle |
| One cover that must fit two other parts | Works, one pair at a time | Not yet |
| A curved edge between two points | Works | Works in the handbook. The first drafts 13 and 14 are tests now |
| One curved surface in several stretches, each with its own frame, that meets another part at one end of each | Works, with a separate limit for a step up and a step down | Works since the wing access panel, for a skin with the same section all along the wing and two stretches |
| Shafts in two bearings | Works, with any number of surfaces between two journals | Works since the feed pump, with a size for every surface that has a job. The general note holds the rest |
| One bore, held by datums | Works | Works, in a rectangular housing or through a boss (both in the handbook), or along a rail with feet and outlets (puzzle 12) |
| Two bores, one of them a datum, and the distance between them | Works, with D before or after the face. A, then B, then D is refused | Works since the robot wrist, in a housing of any outline |
| Tapped holes, and screws through another part into them | Works, when the datums hold the pattern | Works, with a projected zone. No puzzle uses it since the reactor vessel head replaced draft 10, but the handbook does |
| A part that comes down over standing studs, and then goes into a bore | Works, with the studs measured from the bore or from the outside, and all around the bore | Works since the reactor vessel head, for round flanges with an index hole |
| A bore that has to point at something far away | Works | Works since the survey laser, in one bore of any outline |
| Two halves that close around something round | Works, with both halves made to one drawing | Works since the cordless drill, for a groove along a barrel with a grip or a foot under it |
| A single pin, rod or boss, in or under something round | Works | Works for pins and rods since puzzles 1 and 2. The boss of the first draft 5 is a test now |
| Two patterns on one plate | Refused | Package 3, with simultaneous requirements |
| Slots, tabs and thicknesses (width features) | The thickness of a cover or a spacer can be held, and the player can set it. A plate with holes has limits on its thickness, but no frame can be attached to it | Flatness and parallelism work on a round cover or spacer since puzzles 3 and 6. **Slots and tabs are in no package yet** |
| Holes in a side face, or at an angle | Hole centers lie in the seating face only | **In no package yet** |
| Tolerances that add up through several parts | Works along a straight row, for thicknesses and for holes placed from a side or from another hole | Works since the battery module |
| Parts that center each other around something that turns | Works, for one wheel, a housing with its bearings and one or more parts around that, each measured from its own center or from another round surface | Works since the turbocharger, for a rotor, a housing and a cover |
| Freeform and flexible parts | Not modelled | Out of scope |

### Authoring commands

| Command | Does |
|---|---|
| `npm run puzzle:new -- p17-loose-bracket "Loose bracket" plates` | Creates a working puzzle from a template: `plates`, `bolts`, `bore`, `wall`, `edge`, `shaft`, `pin`, `rod`, `upright`, `cover` or `spacer` |
| `npm run puzzle:check` | Checks every puzzle and handbook page. Add `-- p08` for one |
| `npm run puzzle:sweep -- p08` | Tries thousands of answers and lists every one that works |
| `npm run puzzle:review -- p08` | Builds the review packet in `review/` |

`puzzle:check` reports, in plain words:
- anything misspelled or missing in the file, and any text still marked TODO
- a locked part that is not complete, or a reference answer that is sent back, jams or is not the best answer
- a reference with room to spare: each value plus 0.01 mm must fail
- an answer with a frame, datum or count missing that still passes
- an expected outcome, margin or rule that does not match
- any answer in the sweep that scores higher than the reference
- a topic with no handbook page, once the puzzle can be played
- an approval that no longer matches

The unit tests run the same check, so CI does too. `tests/tools/check.test.ts` breaks puzzle 8 in 14 ways and requires each to be caught.

The sweep tries zero, a trace, and steps up to two and a half times the reference, for every tool, modifier, datum order, count, diameter symbol and attachment. For single frames it then finds each limit to 0.001 mm. It also tries pairs of frames, with fewer values.

### Review by the owner

The packet is one page per puzzle: questions from the author, the drawing, the brief, the reference answer, the calculation written out step by step, every passing answer from the sweep, the rules used with their clause status, the handbook pages, and a checklist. The site builds every packet, and the drafts page (`#/drafts`) links to every draft puzzle's packet and to every draft handbook page inside one, so reviewing needs no tools. A handbook page is approved on its own, and stays listed there after the puzzle that uses it is approved.

`review.yaml` records the status (`draft`, `changes-requested` or `approved`), reviewer, date, questions and a content mark. The packet ends with the exact lines to paste.

**What the mark covers.** The file without its comments, how each expected answer is judged, which answers solve the puzzle and up to what value, and the words of the rules. It does not cover the source code itself. Otherwise every engine change in M4 would cancel every approval, although nothing the reviewer saw had changed. If a judgement changes, the mark changes, and `puzzle:check` fails until the puzzle is reviewed again.

The home page lists approved puzzles only. Until there is one, it links to the first draft and says so.

Anyone can report a mistake from inside a puzzle, approved or draft, with "Report a problem" or from the shop's note, and can suggest a puzzle from the home page. Both open a form on GitHub (`.github/ISSUE_TEMPLATE`) in a new tab. A report arrives with the puzzle, the drawing, what the shop said and the version filled in by `src/app/report.ts`. The second line of the drawing box can be pasted under `expect` in the puzzle file to try the same thing again. The game sends nothing itself, so there is no server and nothing to store.

The agent must never set a puzzle or a handbook page to `approved`.

### Handbook

A reference book the player can open at any time, for a symbol or use they have not met before.

| Opened from | Shows |
|---|---|
| "Handbook" beside the puzzle's name | The pages this puzzle uses, with the unread ones marked. Opens by itself on a first visit, except on a phone |
| The symbol in the frame editor, "Count", and "What do these mean?" under the modifiers | The page for that thing |
| The shop's note when a drawing is sent back | The page that explains the reason (`RULE_PAGES` in `src/app/handbook.ts`) |
| The home page | Every page |

Each page fits one screen on a desktop, which `e2e/desk.spec.ts` measures: the symbol, what it says, a live plate with one slider, when to use it, and what it is often mixed up with. The format is in `src/handbook/schema.ts`.

- **No spoilers.** Examples use a different part and different numbers from the puzzles that teach the topic. A test checks this.
- **Pages arrive with puzzles.** A playable puzzle cannot teach a topic, or offer a tool, that has no page.
- **Our own words and figures**, and no clause numbers until the owner has confirmed them.
- Pages are reviewed and approved in the same way as puzzles. `review/handbook.html` has them all in one packet, since some, such as Rule #1, belong to no puzzle.

Written so far, all drafts, in the order of the book: position, pattern-count, mmc, bonus, rfs, lmc, zero-at-mmc, floating-fastener, fixed-fastener, projected-zone, size-limits, envelope-rule (Rule #1, which the owner asked for), perpendicularity, datum-reference-frame, bore-as-datum, profile-of-a-surface, unequally-disposed, circular-runout, total-runout, common-datum-axis, taper, choosing-the-looser-control, comparing-callouts and concentricity. The real parts added flatness, straightness, parallelism, refinement, virtual-condition, datum-order, space-between-parts, adding-up-a-row, profile-between-points, gap-through-parts, going-on-in-steps and cylindricity. An example can be a plate with holes, two plates with bolts, a plate with tapped holes and screws, a part with a bore, a part with two bores, a plate with a curved edge, a shaft in two bearings, or a pin by itself.

### Package 1: sixteen real parts (agreed 24 December 2026)

The first drafts were 15 lessons on about seven plain shapes. The owner found them too alike, and so did an independent review. What the owner asked for:

- It is a puzzle game first. Each part feels unique and exciting, and is taken from a real industry.
- A control may come back as often as needed. What may not come back is the same part, situation and decision.
- Early puzzles teach one idea each. Later ones apply those ideas to parts that have to work, with several mating parts held through their mates or an overall dimension.
- Nobody needs to be an expert to start, and everybody should feel like one at the end.

**What every puzzle now has to do**

1. Name a part that people recognize, say what it does, and what goes wrong in service.
2. State the job in service terms. The numbers are on the drawings of the parts it meets, so the player has to look for them. The brief never contains the answer.
3. Ask for a decision that no other puzzle asks for in the same way.
4. End with the machine at work, or failing loudly. The section view comes after that, as the explanation.
5. Keep the live zones, tags and sliders. The owner asked for those, and they show what a frame allows, not whether it is the right one.

`puzzle:check` should warn when a brief contains the reference value, and when two puzzles use the same shape. It does neither yet.

**Learn**

| # | Part | What goes wrong | The decision | From |
|---|---|---|---|---|
| 1 | Excavator bucket pin | It won't go in, or the bucket rattles | Two size limits, each set by the other end of the bushing's size. Straightness is offered and not needed. **Built** | Draft 1 |
| 2 | Reactor control rod | It sticks halfway down its guide tube | Straightness of the surface or of the axis, and at MMC. **Built** | Draft 2 |
| 3 | Cylinder head | The gasket blows | *Correct a colleague's drawing.* The frame points at the thickness, so no value is small enough. **Built** | Draft 3 |
| 4 | Brake disc | The pedal kicks back, or the caliper doesn't go on | Flat, parallel, or a tighter thickness, and the limits for the thickness itself. **Built**, as a draft in the place of puzzle 6 until the set is numbered | Draft 6 |
| 5 | Survey laser on its mount | The beam misses a mark 20 m away | Aim. A tiny lean at the base is a big miss far away, so the player works back from the miss to the frame | New, in place of draft 5. **Built** |
| 6 | Dowel cover | It doesn't drop on | Unchanged, approved as puzzle 8 | Puzzle 8 |
| 7 | Aileron hinge: three brackets on a wing and one long pin | The pin doesn't go in, although every bracket passed inspection | *Only the datums can be changed*, and their order must be the order the bracket seats in. **Built**, as a draft in the place of puzzle 4 until the set is numbered | New |
| 8 | Laser printer drum | A dark band at every turn, or a page that gets paler toward one side | Two faults to tell apart on the page. Which control stops both: one section at a time, the shape alone, or the whole surface. **Built**, as a draft in the place of puzzle 15 until the set is numbered | Draft 15 |
| 9 | Wing access panel | It stands up into the airflow | *Correct a colleague's drawing.* The air may drop off a step of 0.8 but run into one of only 0.4. The width of the zones is right, and they are in the wrong place, in opposite ways at the two ends. Shrinking them is safe and wasteful. **Built** as draft 13 until the set is numbered | Drafts 13 and 14 |

**Apply**

| # | Part | What goes wrong | The decision | From |
|---|---|---|---|---|
| 10 | Diesel fuel rail | The thin side bursts | *Choose between three quotes*, and show with a rail which one bursts and which one wastes parts. **Built**, as a draft in the place of puzzle 12 until the set is numbered | Draft 12 |
| 11 | Cordless drill: two molded halves around a motor | It won't shut, or the motor rattles | *Empty the reject pallet:* two parts form the space for a third, and good halves must not be scrapped | New, in place of draft 11. **Built** |
| 12 | Reactor vessel head on its studs | It hangs up on leaning studs, or gets past them and doesn't reach its seat | *It goes on in a stated order.* The height of a projected zone, which is how far the studs stand out and not how thick the head is, and the datum that centers the head in the end. **Built**, as a draft in the place of puzzle 10 until the set is numbered | Draft 10 |
| 13 | Gearbox in a robot's wrist | The gears bind, or the gripper twitches and drops its egg | Which datum. Measured from the edges, no value is small enough. It has to be the other bore, and with that one first the zone leans along with it. **Built**, as a draft in the place of puzzle 7 until the set is numbered | Draft 7 |
| 14 | Boiler feed pump shaft | The seal leaks, or the balance drum rubs | Two surfaces with different needs on one shaft, so the control that is right for one is wrong for the other. **Built**, as a draft in the place of puzzle 16 until the set is numbered | Draft 16 |
| 15 | Battery module | The lid doesn't close, or the cells rattle | Share one overall length between twelve cells and two plates, and place the holes from the side that the cells touch. **Built** as draft 17 until the set is numbered | New |
| 16 | Turbocharger | The blades touch, or there is no boost | Three frames on three parts, with one gap to share. Each part has to be measured from what centers it, and a bonus doesn't help where the gap may not get too wide either. **Built** as draft 18 until the set is numbered | New |

**Three of these were changed on 24 December 2026.** The owner asked whether the set was falling back into pins in holes and flat faces on flat faces. It was: the crown, the hinge bracket by itself and the flanges asked for no new skill. The laser is about aim, the hinge about parts that line up so that a third one fits, and the drill about two parts that make the space for a third.

- The hinge has **three brackets and not two**. A pin through only two holes can lean until it finds both, so two never show the fault.
- **Loose bolts through two plates** (draft 9, the floating fastener) move to a later package. Their judging and handbook page stay.
- The laser and the drill each needed one new check, with a formula and a search that must agree, and a machine. For the laser that is where the axis of a bore points to at a distance. At 20 m the rounding that inspection allows is multiplied about 400 times, so this search inspects without any. For the drill it is how two halves close around a round part: whether it rides on the rims of both grooves, which holds them much further apart than the error itself, and how much room it has once they meet.

**Drafts 7, 9, 13 and 16 are dropped as they stand.** Their judging is kept and used above. Draft 7 also taught the wrong lesson: gears depend on the distance to the other gear, and its drawing never showed one.

**What it needs, in building order**

| Step | Piece | Puzzles it opens |
|---|---|---|
| 1 | **Parts made from pieces.** A puzzle file lists blocks, discs, bosses, bores, bolt circles and shaft steps with their places. One description gives the engine its features, the sheet its views and dimensions, and the bench its solid. Pieces that are only for show are marked so. **Started on 24 December 2026** and proved on the gearbox: layers with cut corners or round collars, any two bores, a bore as a datum, and the distance between two axes. Bolt circles, holes and shaft steps come with the puzzles that need them | 3, 7, 11 to 16 |
| 2 | **Machines apart from acts.** A puzzle names what stands around the part (gears, pads, a crane, a page) and how it runs or fails. The act and the judge don't change. **Built on 24 December 2026** for pins, rods and discs, and proved on the bucket pin, the control rod and the brake disc. The other acts take a machine when their puzzle comes | 1 to 5 and 7 to 16 |
| 3 | **Kinds of puzzle.** A drawing to start from (**built** with the cylinder head), boxes that can't be changed (**built** with the aileron hinge), a reject pallet (**built** with the cordless drill), a choice between drawings (**built** with the fuel rail) | 3, 7, 9, 10, 11 |
| 4 | **Several features for the player**, on one part or on several. Answers, made parts and simulated batches are kept per feature. **Built on 24 December 2026** for several turned surfaces of one part, and proved on the feed pump shaft, and for several parts, proved on the battery module and the turbocharger | 14, 16, and a harder 12 |
| 5 | **Sums along a chain of parts.** A formula, a search that must agree, and each part's share for the player to see. **Built on 24 December 2026**, and proved on the battery module. The same around a wheel that turns was **built on 25 December 2026**, and proved on the turbocharger | 15, 16 |
| 6 | **Assembly in a stated order**, which stops at whatever fails. **Built on 25 December 2026**, and proved on the reactor vessel head | 12 |

After steps 1 and 2 the drafts can be moved to their new parts in groups of three. Steps 1 and 4 replace the first limit of one act for one surface on one part. Without them each new part costs about another thousand lines.

### The first drafts, as built

Only row 9 is still a first draft, and it moves to a later package. Only puzzle 8 is approved.

| # | Function | Reference answer | Main trap |
|---|---|---|---|
| 1 | The pin of an excavator bucket always enters a Ø40.1–40.2 bushing, with at most 0.25 of play | Pin size 39.95–40.10 | Limits that bind or rattle; a straightness frame that isn't needed |
| 2 | A Ø13.9–14.0 control rod, 600 long, always drops through a Ø14.2 guide tube | Straightness ⌀0.2 at MMC, on the size dimension | On the surface, Rule #1 still applies and nothing is gained |
| 3 | A cylinder head 45 ±0.2 thick leaves at most 0.05 gap at its gasket | Flatness 0.05 on the face | The colleague's frame has the right value beside the thickness, where it controls the median plane instead |
| 4 | One straight ⌀12 pin goes through any three of these brackets, mounted in a row on a wing | Datums A, C, B, with position ⌀0.1 at MMC agreed already | The order of the alphabet, which measures the bracket from its short end |
| 5 | The beam of a laser in this mount lands within 20 of a mark that is 19.8 m up an elevator shaft | Position ⌀0.5 to A, B, C, as the colleague drew it, with perpendicularity ⌀0.05 to A under it | Position by itself, where the lean may use the whole zone; MMC, which lets a larger bore lean more |
| 6 | A brake disc is 9.9 to 10.1 thick everywhere, and varies at most 0.02 on one disc | Thickness 9.9–10.1, parallelism 0.02 to A | Flatness allows tilt; a thickness tight enough to do both scraps nearly every disc |
| 7 | Two gears in a robot's wrist run at 40 ±0.05 between their bores | Position ⌀0.1 to D, A, B, where D is the other bore | Measured from the edges, both bores are off at once |
| 8 | A cover drops over four Ø9.8–10.0 dowels | 4X, position ⌀0.2 at MMC to A | RFS works but scraps good covers; no 4X covers one hole |
| 9 | M8 bolts pass through Ø8.5 minimum holes in two plates | Position ⌀0.5 at MMC on each plate | Splitting the tolerance as if the bolts were fixed |
| 10 | A crane lowers the head of a reactor vessel over twelve M64 studs that stand 240 out, and its lip goes into the bore | 12X, position ⌀2 projected 240, to A, B, C | A zone only as high as the head is thick, which the tips are above; D, the outside, as the datum, where the head gets over the studs and then stands on the rim |
| 11 | The two halves of a drill meet around any motor of ⌀35.95 to 36, and leave it 0.45 of room at most | Profile 0.2 Ⓤ 0.05 to A, B, C, in place of the colleague's 0.1 split evenly | A wider zone that grows toward the motor too; the share after Ⓤ on the wrong side |
| 12 | A ⌀10.0–10.3 bore along a ⌀27.9–28.1 fuel rail leaves a wall of at least 8.5 | The quote with position ⌀0.6 at LMC to A | The numbers put the three in exactly the wrong order: ⌀0.4 at MMC bursts, and ⌀0.5 without a modifier scraps a quarter of the good rails |
| 13 | At its front edge an access panel in a wing stands at most 0.4 above the skin and lies at most 0.8 below it, and at its rear edge the other way round. The skin of the wing uses 0.1 of each | Profile 1 Ⓤ 0.3 from J to K and 1 Ⓤ 0.7 from K to L, both to A, B, C | Narrower zones in place of moved ones, which scrap more than half of the good panels; the same Ⓤ at both ends, as if the air came from both sides |
| 15 | The gap over the ⌀29.9–30.0 drum of a laser printer may change by 0.05, and the developer roller uses 0.01 of that | Total runout 0.04 to A-B | Circular runout stops the bands and leaves the pale side, because the radius may still taper by 0.05. Cylindricity stops the pale side and leaves the drum off its axis. The whole 0.05, with nothing left for the other roller |
| 16 | On the shaft of a boiler feed pump, a seal lip runs on one ring that may move 0.05, and the drum may move 0.08 over all of its length | Circular runout 0.05 on the seal seat and total runout 0.08 on the drum, both to A-B | The same control on both. Circular runout lets the drum taper by another 0.05, and total runout on the seal seat scraps shafts with a harmless taper |
| 17 | Twelve cells and two end plates share 337 ±0.1 between the holes of a cooling plate, with 0 to 2 of room left over | Cells 25.95–26.05 thick, and position ⌀0.3 to A, D, C on the hole of the end plate | The hole measured from the outside of the plate, so that its depth counts twice; limits that look tight for one cell and add up to more than all the room |
| 18 | The wheel of a turbocharger, ⌀51.95–52.05, turns in a cover of ⌀52.95–53.05 with a gap of 0.1 to 0.9 on every side | Circular runout 0.1 to A-B on the wheel, position ⌀0.25 to C on the spigot of the housing, and position ⌀0.15 to A, B on the throat of the cover | The same letters on both housings: on one C is where the shaft turns, and on the other it is only where the hose goes on. MMC on the throat, which lets the widest one be further off |

Notes on them:
- **Puzzle 3** takes the engine as perfectly flat and held level. One that is free to rock on a bowed face can open much wider at one side. The gap is measured with the head at rest, before any bolt is tight. Its holes and chambers are drawn without sizes, and nothing is judged about them.
- **Puzzle 4** seats on face A, then on its long side C, then against its end B. The letters are out of order on purpose, and the locked frames on the other surfaces give it away to a player who reads them. C|B without A holds the hole in every way that matters, so it is made and jams, and is not sent back. Other puzzles still send a frame back whose datums are in another order than the part seats in (`judged-yet`), because only this act can show it.
- **Puzzle 10** judges the studs at their longest and thickest, in the shortest thread. A zone inside the vessel is judged as well, by the fixed fastener formula without a projected zone, `H = F + T1 + T2(1 + 2P/D)`, with P up to the tips. The numbers are ours, on the scale of a real one, not those of any reactor. The two index holes are measured from, and no pin goes through them, so the head may turn as far as its holes let it. The first draft, four screws through a cover, is a test file now (`tests/fixtures/tapped-base.yaml`).
- **Puzzle 12** has the outside of the rail as datum A by itself, and always judges it at its smallest. LMB on it would keep the wall and accept more good rails than the reference. The engine cannot judge that yet. Datum B, the end, and C, the feet, are there for the rest of the rail. The first draft, a nozzle with a boss, is a test now, and the handbook still shows it.
- **Puzzle 18** accepts LMC on the spigot as well. The smallest spigot is the loosest one in the cover, and with LMC that one gets no bonus, so it is exactly as safe, and takes up to 4 more good parts in 1,000. The simulated batch was chosen so that the two tie, and the owner is asked which should be the best answer. The numbers are on the scale of a small turbocharger. Its play and its gap are close to what service sheets give for real ones, and what the shops can hold is made up. MMB on a datum gets the answer that the game cannot judge it yet.
- **Puzzle 11** starts from a drawing that works and wastes, so the player looks for what else could pass. Its simulated mold is worn and cuts the grooves a little deep. The first draft 11, where the player set the size of four holes, is a test now.
- **Puzzle 16** judges the two surfaces apart, and takes the casing, the lip and the bushing as perfectly in line with the axis of the bearings. Only the sizes that have a job are on the drawing. The seat of the impellers and all the lengths come from the model with a general profile. The first draft, one seal on a plain shaft, is a test file now.
- **Puzzle 17** asks for the worst case, as every puzzle does. A real maker of modules might use statistics for twelve cells, and the handbook page says so. The spread of the cells is stated on the module's sheet, so that the player knows what tighter limits would scrap. Only A, D, C is judged: with C before D the plate touches side D at one point and turns, which the engine sends back as something it cannot judge yet.
- **Puzzle 15** takes 0.05 as the change in the gap that shows on the page. Published patents describe the effect, and gaps of about 0.2 to 0.5, but no such limit, so the number is ours. Both rollers turn in fixed side plates. In many real printers the developer roller has spacers that ride on the drum, which would hide a wobble, and the owner is asked about that. Circular runout 0.02 together with cylindricity 0.02 is just as safe, and it scraps drums that use more of one and less of the other, so it is called wasteful. The first draft, a roller under a blade, is a test file now.
- **Puzzle 9** makes both plates to the player's one drawing, so one value is given to each.
- **Puzzles 1, 2, 3 and 6** have their first drafts as test files (`tests/fixtures/`), because the handbook still shows a plain pin, rod, cover and spacer.
- **Puzzle 1** has a pin that is longer than its bushing. The engine takes an opening to be as long as the pin, so a bent pin is judged a little too strictly.
- **Puzzle 6** measures from a perfect plane at face A, as a surface plate would give, although the disc's own face A may be 0.01 out of flat. The holes are only drawn, and nothing is judged about them. Their general profile goes to A and to B, the outside of the disc, and the audit reports drawn holes that no datum places.
- **Puzzle 7** is the first of the real parts. Its first draft, one bore in a plain housing, is now only a test file (`tests/fixtures/gear-center.yaml`). It assumes that the bearings center themselves in the bores at any size, and that the shape of the housing is basic by a general note. A frame that names A, then B, then D is sent back as not judged yet.
- **Puzzle 8** makes the hole pattern datum B and locates the plate outline from it with a locked profile frame. Without that, the pattern would not be tied to the rest of the part. The owner finds edges as datums B and C more common, which they are. The pattern stays for now, because the dowels locate this cover and its edges touch nothing. It does mean that a pattern as a datum is seen here before package 3 explains it.
- **Puzzle 13** takes its limits from one aircraft maker's smoothness specification, 0.38 mm for a step that faces the air and 0.76 for one that faces away, rounded to 0.4 and 0.8. We have only seen an excerpt of it in a search result, not the document, so the owner is asked. For wings with laminar flow the rule is the other way round. The panel and the wing sit against the same stops with no gap, and the skin is the same all along the wing, so datum C holds nothing that matters and A, B is accepted too. The seal, the rivets and how far the panel bends in flight are left out. The numbers of the first drafts 13 and 14 live on in two test files (`tests/fixtures/flush-edge.yaml` and `never-proud.yaml`), because the handbook still shows a plate with a curved edge. There is no puzzle 14 any more.
- **Puzzles 15 and 16** give each bearing journal a locked total runout of 0.01 to A-B.

### Later packages and the engine work each needs

| Package | Topics | New engine capability |
|---|---|---|
| 2 | Refinement and combined frames, a face as primary datum for runout, whole-outline profile | Several frames on one feature, closed outlines |
| 3 | Features of size as datums, datum shift, hole patterns as datums, simultaneous requirements | Extra shift freedom in the worst-part search |
| 4 | Composite frames compared with separate single segments | Different freedoms per segment |
| 5 | Datum targets, movable targets, customized datum reference frames | Point, line and area contact; chosen degrees of freedom |
| 6 | More multi-part stacks | The chain check from package 1, with more kinds of contributors |

Build each capability with tests and closed-form cross-checks before writing its puzzles.

## 9. Assembly animation

The animation is generated from the engine's `motion` result, never made by hand for a puzzle.

**Success**
1. The part settles on its primary datum simulator, then secondary, then tertiary. A counter shows the degrees of freedom left (6 to 3 to 1 to 0 for three perpendicular planes).
2. Marking blue transfers at the contact points the engine reports.
3. Gauge pins at virtual condition slide in.
4. The gauge withdraws and the mating part drops home. If there is datum shift, the part visibly floats by the allowed amount.
5. The view cuts to a section so the remaining clearance can be seen.

**Failure** uses the same sequence with the failing part. It stops at the clash, moves to the section view, and shows the interference in mm.

Every step can be paused, stepped and scrubbed. Honour the reduced-motion setting by using still steps. Sound is optional and off until the player turns it on.

## 10. Visual identity

**Idea:** a toolmaker's bench, drawn like an old illustrated handbook. The subject is dry, so the game must feel warm: paper, oak, brass, green felt and lamplight, with engineer's marking blue as the one accent colour.

Settled by the owner:
- **Direction A, the lamplit bench, with C's round screen turned into a brass magnifying lens.** The player holds it over a hole to see it from above. No coffee cup.
- **Every 3D view is orthographic.** Never use a perspective camera, including in the animation.
- **Cozy, not sterile.** No bare grey stone or steel.
- **The 3D is illustrated, not realistic.** This came with direction A. Ink outlines, flat colour washes and three tones of shade. Geometry stays exact. Magnified deviations read as an explanation in a drawing, and as a bad part in a photograph. `stage/ink.ts` draws it on the graphics card.

| Name | Value | Use |
|---|---|---|
| Paper | `#F3EAD6` | Drawing surface and pages |
| Ink | `#2B1E16` | Linework and text (13.5:1 on paper) |
| Marking blue | `#1F3FA8` | Player's controls, zones, contact (7.5:1 on paper) |
| Red pencil | `#B3261E` | Rule violations and interference only (5.5:1 on paper) |
| Pencil | `#6B4A36` | Notes and earlier attempts (6.6:1 on paper) |
| Steel wash | `#DBE3E4` | The part the player controls |
| Brass wash | `#E7BE70` | Parts it must fit, and part sliders (`#E9BD66`, ink on it 9.2:1) |
| Felt green | `#4B6D4B` | Bench mat and buttons (5.7:1 with light text) |

- **Lettering:** Routed Gothic for drawings and headings. It was traced from Leroy lettering templates. Cabin for body text and Patrick Hand for notes from the shop. All three use the SIL Open Font License.
- **Voice:** the shop writes back in short, friendly notes that say what it made and what happened.
- **Symbols:** draw our own GD&T symbols as SVG. Font support for these characters is unreliable.
- **Layout:** the drawing and the stage are the page. Controls sit at the edges like tools on a bench.
- **Avoid:** photographic textures and reflections, blueprint-cyan grids, decorative gradients, glass effects, rounded card grids, emoji, stock icon sets, component kits and generic marketing copy.
- **Meaning never depends on colour alone.** Pair it with line style, shape or text.

The code that drew the mock-ups is in `spike/mock-ups/`. It is reference material, not production code. `public/art/bench.webp` on the home page is a picture of our own stage.

**Layouts:** desktop and landscape tablet show drawing and stage side by side. Portrait tablet stacks them. Phone shows one at a time with a switch, with the frame editor and the rules below.

**A phone scrolls the page, and nothing else may move with it.** Heights that a drawing or the bench depend on are given in `svh`, not `dvh`, so nothing is laid out again when the bar of the browser hides. Whatever a finger can drag, such as a slider or the lens, moves only once the finger goes sideways (`src/app/thumb.ts`). A puzzle opens at its drawing, however far down the list was, and the list is still there on the way back.

## 11. Progress, hosting and privacy

- Save progress in the browser with a version number and tested migrations. Provide export and import as a file, since browsers can clear stored data.
- Stored progress and installed apps belong to one web address. Use the custom domain from the first public release so a later move to Cloudflare does not lose anyone's progress.
- Keep the output a plain static folder with nothing specific to GitHub. Moving to Cloudflare is then a deployment and DNS change.
- No accounts, no tracking and no server in version 1.
- The first visit saves the whole game on the device, about 1.7 MB. Review packets are saved one at a time, once opened. A new version waits until the player taps the card on the first page or closes the game, so nothing changes in the middle of a puzzle.
- The logo and every icon are drawn by `tools/logo.mjs`: a hole that is off its true place, and the one circle it still clears, its virtual condition. The space beside that circle is the C, and the circle holds the V.
- First puzzle playable after downloading at most 1 MB compressed.

## 12. Milestones

Each milestone ends with a working deployment and a short written summary for the owner.

**M0. Foundation (built).** Repository, lint boundaries, tests, CI, preview deployment.
*Done when* an empty page deploys automatically and a forbidden import fails CI.

**M1. Engine (built).** Model, rules for position, bounds, both judging methods, score.
Extended at the owner's request to cover profile, runout and the under-control audit, with puzzles 13 to 16.
*Done when* the solver test passes in CI, the closed form and search agree, all expected outcomes in the puzzle files pass, and no weakened reference answer passes.

**M2. One finished puzzle (built, accepted by the owner).** Puzzle 8 from brief to animation, with drawing input, typed values, counts, both slider types and the chosen visual design. The mock-ups must also show a profile puzzle and a runout puzzle, so the design is not built around holes alone.
*Done when* the owner and about five engineers or students have played it.
The owner accepted it on 23 December 2026. The other test players are still to try it.

**M3. Handbook and authoring tools (built, accepted by the owner).** The handbook with the pages puzzle 8 needs, part sliders for everything on the drawing, the new, check, sweep and review commands, and the drafts page.
*Done when* a deliberately wrong puzzle is caught, and the owner has approved puzzle 8 from its packet.

**M4. Package 1.** The first drafts of 15 puzzles are built. The owner agreed to the set of real parts in section 8 on 24 December 2026, starting with the gearbox. All 16 are built: the gearbox, the bucket pin, the control rod, the brake disc, the cylinder head, the aileron hinge, the survey laser, the cordless drill, the fuel rail, the feed pump shaft, the battery module, the reactor vessel head, the turbocharger, the laser printer drum, the wing access panel and the dowel cover, which was approved before. What is left is the owner's review, and then to number them in the order of section 8.
*Done when* all 16 are approved by the owner.

**M5. Public release.** Offline use (done early, on 24 December 2026), export and import, keyboard and screen-reader checks, phone pass, contributor guide, custom domain.
*Done when* it installs and runs offline on desktop and tablet, and meets the limits in sections 5 and 11.

**M6 onward.** Packages 2 to 6, one at a time, each starting with its engine capability.

### Tests that must exist

- Solver against brute force on random, asymmetric patterns.
- Closed form against search for every requirement type that has both.
- Loosening a tolerance never improves the margin (property test).
- Removing any frame, datum or count from a reference answer is sent back.
- Any uncontrolled feature added to a complete part is reported.
- Every rule's valid and invalid examples.
- Every puzzle's reference, expected outcomes and just-past-the-limit case.
- Deliberately wrong puzzles, each caught by `puzzle:check`.
- The packet's calculation ends with the margin the judge gives, for every answer in every puzzle.
- Every rule and topic that links to a handbook page links to one that exists.
- The exaggerated scene agrees with the engine on contact.
- Browser tests that solve and fail each published puzzle through the real interface, at desktop, tablet and phone sizes (`e2e/`, run with `npm run build && npm run e2e`).
- `e2e/sizes.spec.ts` opens every puzzle and every sheet at a dozen tight screen sizes, such as a small tablet and a laptop window under its bars. On 24 December 2026 the robot wrist crashed at seven of 28 sizes, because its layout gave up where it found no room. A layout may now make a sheet smaller but never refuse, and `Guard.tsx` shows a message where anything else goes wrong, never an empty page.
- `e2e/phone.spec.ts` swipes over the sliders, the lens, the bench and the film, and hides the bar of the browser. The page scrolls, and nothing on the sheet or the bench may move or change.
- Screenshot comparison for drawings, frames and symbols.

## 13. Name and domain (checked 23 December 2026)

- Searches found no game, app or company called Virtual Condition. This was not a trademark search.
- `virtualcondition.com` was registered in July 2026 and forwards to a domain resale marketplace.
- `.app`, `.dev`, `.org`, `.net` and `.games` showed no registration. Confirm price and availability at a registrar.
- Recommendation: `virtualcondition.app`.
- The npm names `virtualcondition` and `virtual-condition` are unused. GitHub organization names could not be checked.
- The name is a standard GD&T term, which suits the audience but would be hard to protect as a trademark.

## 14. Known limits and risks

| Risk | Response |
|---|---|
| The engine is wrong in a subtle way | Two methods, brute-force tests, owner review |
| The agent misstates the standard | Clause status workflow; only the owner confirms |
| Surface form is simplified | Model form as named shapes (bow, dish, wave, lobes) with a stated size; say so in the game |
| Freeform and flexible parts | Out of scope until after package 6 |
| Drawing input is fiddly on touch | Test on a real tablet during M2, not at the end |
| Scope grows before the core is fun | The M2 stop point |

## 15. Decisions still open

1. Licence. Suggested: MIT for code, CC BY 4.0 for puzzles and text.
2. Domain purchase.
3. The reviewer name to credit in the game, if any.
4. Whether the rule `position-on-size` is worded too strictly. It says that position goes on a size dimension and never on a surface.

## 16. Starting the next session

The working rules are in `CLAUDE.md`. Begin with:

> Read PLAN.md, section 8 above all. Here is what I think of the gearbox, the bucket pin, the control rod, the brake disc, the cylinder head, the aileron hinge, the survey laser, the cordless drill, the fuel rail, the feed pump shaft, the battery module, the reactor vessel head, the turbocharger, the laser printer drum and the wing access panel: ___. Then number the set in the order of section 8.

Known gaps to pick up later:
- Slots, tabs, and holes in side faces or at an angle are in no package. Decide with the owner where they go (section 8, Shapes and assemblies).
- Runout about one journal by itself is good practice on some shafts, but the engine only judges A-B. The game says it cannot judge it yet.
- A second frame that adds nothing, such as perpendicularity looser than the position above it, still gets full marks. The owner was asked about this in puzzle 8's packet and approved the puzzle without a comment on it, so it stays as it is.
- Runout is accepted on the size dimension as well as on the surface. The owner is asked about this in the packets for puzzles 15 and 16.
