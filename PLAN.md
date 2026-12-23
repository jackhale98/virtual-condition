# Virtual Condition: build plan

A free, open-source puzzle game that teaches GD&T. The player puts controls on a drawing, watches what those controls allow the part to become, then releases the drawing to a shop that makes the worst part it legally permits.

This plan is written for a Claude Code agent to build from, and for the project owner to review. Numbers marked *measured* came from the scripts in `spike/`.

## 1. Decisions already made

| Topic | Decision |
|---|---|
| Standard | ASME Y14.5-2018 only. Y14.5.1-2019 guides the maths. ISO may come later. |
| Final check | The shop makes the worst legal part and tries to assemble it. |
| While editing | The part and its bounds update live, with sliders. |
| Input | Controls are applied directly to the drawing views. Any reasonable value can be typed. |
| Units | Metric only. |
| Devices | Desktop and tablet first. Phone should work, but does not block a release. |
| Content | The agent drafts the first 12 puzzles. The owner reviews every one before it is published. |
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
| Sent back | The drawing breaks a rule | The callout circled in red pencil, with the rule in plain words |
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

**Two kinds of slider. They must look different.**

| Slider | Changes | Examples | Colour |
|---|---|---|---|
| Drawing slider | The player's drawing | Tolerance value, size limits, projected height | Marking blue |
| Part slider | One example part inside the drawing's limits | Actual size from MMC to LMC, position in the zone, tilt, form | Steel grey |

Moving the actual size away from MMC on a control with the MMC modifier must visibly grow the zone, with a readout such as `0.2 stated + 0.1 bonus = 0.3`.

Every drawing slider is tied to a typed field. Typing a value moves the slider, and the reverse. Part sliders never affect the score.

**Do not give away the answer.** The view shows the consequences for the player's own part. It does not compare them with the mating part until release. The first two or three puzzles may show the mating boundary as a teaching aid (`show_mate_boundary: true`).

**Exaggeration.** Real deviations are too small to see. Use:

    shown = reference + k × (actual − reference)

Mating features must share the same reference size and position, so clearance and interference are magnified equally and a fit never looks like a clash. Always show the factor on screen, for example `Deviations ×25`. Add a test that the exaggerated scene touches, clears or overlaps exactly when the engine says so.

## 4. Applying controls to the drawing

The player picks a tool (datum feature, size limits, or a geometric characteristic), then a target on a drawing view. Valid targets highlight as the pointer approaches. On touch, tap the target first and then choose from a sheet.

**Where a control is attached changes its meaning.** The interface must keep these apart, and several puzzles depend on it:

| Attached to | Controls |
|---|---|
| Surface outline, extension line, or leader to the surface | The surface or its line elements |
| The size dimension of a feature of size | The axis, center plane, or derived median line or plane |
| Datum symbol on the surface or extension line, clear of the dimension line | A datum from that surface |
| Datum symbol in line with the size dimension, or on its frame | A datum axis or center plane |

**Frame editor.** Opens next to the frame on the drawing. Compartments are filled left to right: characteristic, diameter symbol, value, modifiers, datum references with their own modifiers. Everything works by keyboard and by touch.

**Typed values.** Accept 0 to 99.999 with a resolution of 0.001 mm. Display metric style: a leading zero below 1, no trailing zeros, and matching decimal places within a pair of limits. A valid but silly value is allowed, because the shop will show why it is silly.

**Also needed:** undo and redo, clear, compare with the previous attempt, and restoring an unfinished attempt after a reload.

## 5. Architecture

One TypeScript package with strict folder boundaries, enforced by lint:

```
src/
  engine/     Pure TypeScript. No browser, React or three.js imports.
    model/      parts, features, controls, datums, units
    rules/      rules library and drawing checker
    bounds/     zones and boundaries for the live view
    judge/      worst-part search, closed-form checks, score
    motion/     seating order, degrees of freedom, contact points
  parts/      Reusable part shapes (plate, flange, shaft, bracket ...)
  drawing/    SVG drawing views, dimensions, frames, own symbol set
  stage/      three.js scene, bounds display, assembly animation
  app/        React interface, progress, routing
puzzles/      One folder per puzzle: puzzle.yaml and review.yaml
tools/        Check, sweep, review packet and new-puzzle commands
tests/
```

**The 3D model never decides pass or fail.** The engine works on feature parameters. The 3D view and the drawing both display engine results.

| Need | Choice | Reason |
|---|---|---|
| Build | Vite, TypeScript strict mode | Static output, simple hosting |
| Interface | React with hand-written CSS | Familiar to contributors; no stock component look |
| 3D | three.js, used directly | The stage is a timeline, not a component tree |
| Solid shapes | Manifold (WebAssembly) | 225 KB compressed; test flange rebuilt in about 19 ms (*measured*) |
| 2D views | SVG generated from the feature list | Crisp, selectable, no projection step |
| Heavy work | Web Worker | Sliders stay smooth |
| Puzzle schema | Zod, exported as JSON Schema | Editor autocomplete and clear errors |
| Offline | vite-plugin-pwa | Works without a connection after the first visit |
| Tests | Vitest, fast-check, Playwright | Unit, property and browser tests |

OpenCascade is not shipped. It is 7.2 MB compressed, and a similar flange took about 290 ms in an unoptimised test (*measured*). If a later part needs true hidden-line views, use it at build time only.

### Core types

```ts
type Control = {
  id: string
  characteristic: Characteristic            // 'position', 'flatness', ...
  target: { features: FeatureId[]; attach: 'surface' | 'size' }
  segments: Segment[]                       // one normally; several for composite frames
  composite: boolean
}
type Segment = {
  value: number
  diameter: boolean
  modifier?: 'M' | 'L'                      // absent means RFS
  projected?: number
  datums: { letter: string; boundary?: 'M' | 'L' }[]   // order is precedence
}
type Verdict = {
  outcome: 'sent-back' | 'jams' | 'wasteful' | 'solved'
  rules: RuleHit[]
  margin?: number                           // mm; negative means it fails
  worstPart?: PartState                     // replayed by the stage
  score?: number
}
```

Segments are a list from the first day so composite frames do not force a rewrite.

### Engine functions

| Function | Purpose | Time limit on a mid-range tablet |
|---|---|---|
| `checkDrawing` | Rule violations | 5 ms |
| `bounds` | Zones and boundaries for the live view | 4 ms |
| `worstPart` | The legal part closest to failing, or failing worst | 150 ms |
| `score` | Accepted working parts from the seeded batch | 150 ms |
| `motion` | Seating steps, degrees of freedom, contact points | 20 ms |

## 6. How pass or fail is decided

Each puzzle names one or more functional requirements. Each requirement type is engine code with its own tests:

`assembles`, `max_clearance`, `max_offset`, `max_tilt`, `max_gap`, `min_wall`

Every requirement is checked two ways:

1. **Closed form.** Virtual and resultant condition, fixed and floating fastener formulas, and linear worst-case stacks.
2. **Search.** Look for the legal part with the smallest margin. For pins and holes, find the best rigid shift and rotation of one part against the other, then find the deviations that make even that best fit worst.

**Rules for combining them**
- "Solved" requires the closed form to prove it, wherever a closed form exists.
- "Jams" requires an actual failing part from the search, because the player has to see it.
- If the two disagree, the build fails. Never pick one silently.
- A requirement with no closed form is labelled `search-only` in the review packet, and CI runs it with many more starting points than the browser does.

**Evidence so far (*measured*).** For four Ø10 pins with Ø0.1 position at MMC, entering Ø10.3 minimum holes, both methods put the limit at Ø0.2. A verdict took about 11 ms for four holes and 28–54 ms for eight, on the planning machine. The solver matched brute force to about 0.000001 mm on 120 random cases.

**A lesson to keep.** The first fast solver agreed perfectly with the closed form on symmetric patterns, yet was wrong by up to 0.22 mm on random ones. Always test solvers on random, asymmetric cases against brute force. `spike/verify-solver.mjs` is that test; move it into the test suite first.

## 7. Compliance with the standard

**Rules library.** Each rule is one file with an ID, a plain-language explanation in our own words, the clause number, and at least one valid and one invalid example that run as tests.

```yaml
id: form-no-datums
applies_to: [flatness, straightness, circularity, cylindricity]
message: Form controls describe a feature by itself, so they take no datum references.
clause: { edition: ASME-Y14.5-2018, number: null, status: unconfirmed }
```

**Clause numbers.** The agent must not state a clause number from memory as fact. It leaves `number: null`, or enters a guess with `status: proposed`. Only the owner sets `status: confirmed`, after checking their copy. Unconfirmed numbers never appear to players.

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
title: Dowel cover
standard: ASME-Y14.5-2018
teaches: [position, mmc, bonus]
brief: The cover must drop over all four dowels, every time.
parts:
  base:
    use: plate-with-pins
    layout: { rect: [80, 80] }
    pins: { size: [9.8, 10.0], position: { value: 0.1, modifier: M, datums: [A] } }
  cover:
    use: plate-with-holes
    layout: { rect: [80, 80] }
    holes: { size: [10.3, 10.5] }
player:
  may_edit: [cover.holes.controls]
  tools: [position, perpendicularity]
  locked_datums: [A]
must_hold: [{ assembles: [base, cover] }]
reference: { position: { value: 0.2, modifier: M, datums: [A] } }
expect:
  - { answer: { position: { value: 0.2, datums: [A] } }, outcome: wasteful }
  - { answer: { position: { value: 0.3, modifier: M, datums: [A] } }, outcome: jams }
hints:
  - What is the largest boundary a dowel can occupy, counting size and position?
```

### Authoring commands

| Command | Does |
|---|---|
| `npm run puzzle:new` | Creates a puzzle from a template |
| `npm run puzzle:check` | Validates the schema, reference answer, expected outcomes and rules |
| `npm run puzzle:sweep` | Tries a grid of values, modifiers, datums and attachment points, and lists every passing answer |
| `npm run puzzle:review` | Builds the review packet |

`puzzle:check` must also fail if the answer just past the limit (reference value plus 0.01 mm) still passes, or if any answer in the sweep scores higher than the reference.

### Review by the owner

The packet is one page per puzzle: the drawing, the brief, the reference answer, the calculation written out step by step, every passing answer from the sweep, the rules used with their clause status, and a checklist.

`review.yaml` records the status (`draft`, `changes-requested` or `approved`), reviewer, date and a content hash. Approval lapses if the puzzle, its rules or its requirement code changes. CI publishes approved puzzles only. Drafts appear on a separate preview page.

The agent must never set a puzzle to `approved`.

### Package 1: first 12 puzzles

`spike/package1-arithmetic.mjs` checks the limits for every puzzle except 4. All still need the owner's review.

| # | Function | Reference answer | Main trap |
|---|---|---|---|
| 1 | A pin always enters a Ø10.0–10.1 bushing, with at most 0.15 clearance | Pin size 9.95–10.00 | Limits that bind or rattle |
| 2 | Slightly bent Ø9.9–10.0 rods are being scrapped, though they pass a Ø10.06 guide | Straightness ⌀0.06 at MMC, on the size dimension | On the surface, Rule #1 still applies and nothing is gained |
| 3 | A cover 8 ±0.2 thick leaves at most 0.05 gap at its sealing face | Flatness 0.05 on the face | On the thickness dimension, it controls the median plane instead |
| 4 | A bracket seats on its large face, then a ledge, then an end stop | Datums A, B, C in that order, with position locked | Right faces in the wrong order |
| 5 | A Ø11.9–12.0 boss enters a Ø12.1 boundary while the faces seat | Perpendicularity ⌀0.1 at MMC to A | Missing diameter symbol |
| 6 | A 25 ±0.1 spacer varies at most 0.04 across its face | Parallelism 0.04 to A | Flatness allows tilt; 0.2 adds nothing beyond size |
| 7 | A bearing bore (Ø22.00–22.02) keeps its axis within 0.05 of true position | Position ⌀0.1 RFS to A, B, C | MMC lets the axis reach 0.06 |
| 8 | A cover drops over four Ø9.8–10.0 dowels | Position ⌀0.2 at MMC to A | RFS works but scraps good covers |
| 9 | M8 bolts pass through Ø8.5 minimum holes in two plates | Position ⌀0.5 at MMC on each plate | Splitting the tolerance as if the bolts were fixed |
| 10 | M8 screws in tapped holes pass a 12 mm cover with Ø8.6 minimum holes held to ⌀0.3 | Position ⌀0.3 with a 12 mm projected zone | Without projection, it misses by 0.45 |
| 11 | Same dowels as 8, but the player also sets hole size, up to Ø10.5 | Size 10.1–10.5, position ⌀0 at MMC | Believing zero tolerance is impossible |
| 12 | A Ø12.0–12.2 bore in a Ø20.0–20.2 boss leaves a wall of at least 3.6 | Position ⌀0.6 at LMC to A, B | MMC thins the wall by 0.1 too much |

Notes for the reviewer:
- **Puzzle 10** assumes 16 mm thread engagement and uses the fixed fastener formula without a projected zone, `H = F + T1 + T2(1 + 2P/D)`.
- **Puzzle 12** keeps its datum references locked. If the player could put LMB on datum B, that would accept more good parts than the reference.
- **Puzzle 7** assumes the bearing centers itself in the bore at any size.

### Later packages and the engine work each needs

| Package | Topics | New engine capability |
|---|---|---|
| 2 | Profile, runout, refinement | Extruded profile zones, rotation about a datum axis |
| 3 | Features of size as datums, datum shift, hole patterns as datums, simultaneous requirements | Extra shift freedom in the worst-part search |
| 4 | Composite frames compared with separate single segments | Different freedoms per segment |
| 5 | Datum targets, movable targets, customized datum reference frames | Point, line and area contact; chosen degrees of freedom |
| 6 | Multi-part stacks | Chained parts and contributor breakdown |

Build each capability with tests and closed-form cross-checks before writing its puzzles.

## 9. Assembly animation

The animation is generated from the engine's `motion` result, never made by hand for a puzzle.

**Success**
1. The part settles on its primary datum simulator, then secondary, then tertiary. A counter shows the degrees of freedom left (6 to 3 to 1 to 0 for three perpendicular planes).
2. Marking blue transfers at the contact points the engine reports.
3. Gauge pins at virtual condition slide in.
4. The gauge withdraws and the mating part drops home. If there is datum shift, the part visibly floats by the allowed amount.
5. The camera cuts to a section view so the remaining clearance can be seen.

**Failure** uses the same sequence with the failing part. It stops at the clash, moves to the section view, and shows the interference in mm.

Every step can be paused, stepped and scrubbed. Honour the reduced-motion setting by using still steps. Sound is optional and off until the player turns it on.

## 10. Visual identity

**Idea:** an inspection room. A granite surface plate, gauge steel, drafting film, and engineer's marking blue as the one accent colour.

| Name | Value | Use |
|---|---|---|
| Film | `#E3E8E6` | Drawing surface |
| Ink | `#1C2224` | Linework and text (13.0:1 on film) |
| Granite | `#343A3B` | 3D stage and frame |
| Steel | `#A9B1B0` | Parts and part sliders (5.3:1 on granite) |
| Marking blue | `#1F3FA8` | Player's controls, zones, contact (7.3:1 on film) |
| Marking blue, light | `#8FA8F5` | The same, on granite (5.0:1) |
| Red pencil | `#B3261E` | Rule violations and interference only (5.3:1 on film) |

- **Lettering:** Routed Gothic (SIL Open Font License) for drawings and headings. It was traced from Leroy lettering templates. Try B612, designed for cockpit displays, for body text, after confirming its licence.
- **Symbols:** draw our own GD&T symbols as SVG. Font support for these characters is unreliable.
- **Layout:** the drawing and the stage are the page. Controls sit at the edges like tools beside a surface plate.
- **Avoid:** blueprint-cyan grids, gradients, glass effects, rounded card grids, emoji, stock icon sets, component kits and generic marketing copy.
- **Meaning never depends on colour alone.** Pair it with line style, shape or text.

Before building the interface, produce three static mock-ups of the puzzle screen and have the owner choose one.

**Layouts:** desktop and landscape tablet show drawing and stage side by side. Portrait tablet stacks them. Phone shows one at a time with a switch, and the frame editor becomes a bottom sheet.

## 11. Progress, hosting and privacy

- Save progress in the browser with a version number and tested migrations. Provide export and import as a file, since browsers can clear stored data.
- Stored progress and installed apps belong to one web address. Use the custom domain from the first public release so a later move to Cloudflare does not lose anyone's progress.
- Keep the output a plain static folder with nothing specific to GitHub. Moving to Cloudflare is then a deployment and DNS change.
- No accounts, no tracking and no server in version 1.
- First puzzle playable after downloading at most 1 MB compressed.

## 12. Milestones

Each milestone ends with a working deployment and a short written summary for the owner.

**M0. Foundation.** Repository, lint boundaries, tests, CI, preview deployment.
*Done when* an empty page deploys automatically and a forbidden import fails CI.

**M1. Engine for puzzle 8.** Model, rules for position, bounds, both judging methods, score.
*Done when* the solver test from the spike passes in CI, the closed form and search agree, and all expected outcomes in the puzzle file pass.

**M2. One finished puzzle.** Puzzle 8 from brief to animation, with drawing input, typed values, both slider types and the chosen visual design.
*Done when* the owner and about five engineers or students have played it.
**Stop here and review.** If the live bounds and the release step are not clear and enjoyable, fix them before adding content.

**M3. Authoring tools.** New, check, sweep and review commands, and the draft preview page.
*Done when* a deliberately wrong puzzle is caught, and the owner has approved puzzle 8 from its packet.

**M4. Package 1.** The remaining 11 puzzles, delivered for review in groups of three or four.
*Done when* all 12 are approved by the owner.

**M5. Public release.** Offline use, export and import, keyboard and screen-reader checks, phone pass, contributor guide, custom domain.
*Done when* it installs and runs offline on desktop and tablet, and meets the limits in sections 5 and 11.

**M6 onward.** Packages 2 to 6, one at a time, each starting with its engine capability.

### Tests that must exist

- Solver against brute force on random, asymmetric patterns.
- Closed form against search for every requirement type that has both.
- Loosening a tolerance never improves the margin (property test).
- Every rule's valid and invalid examples.
- Every puzzle's reference, expected outcomes and just-past-the-limit case.
- The exaggerated scene agrees with the engine on contact.
- Browser tests that solve and fail each published puzzle through the real interface.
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

## 16. Starting the build agent

Put these rules in `CLAUDE.md`:

```
- Read PLAN.md first. Work on one milestone at a time and stop at its review point.
- The engine folder never imports browser, React or three.js code.
- The 3D model never decides pass or fail.
- If closed form and search disagree, stop and report it. Do not adjust a tolerance to hide it.
- Never state a clause number as confirmed. Never mark a puzzle approved.
- Never commit text, figures or tables from the ASME standard.
- Write the failing test first for engine and rule changes.
- Check interface work in a real browser at desktop, tablet and phone sizes.
```

First prompt:

> Read PLAN.md and the scripts in spike/. Build milestone M0, then M1. Move spike/verify-solver.mjs into the test suite before writing any other engine code. Stop after M1 and show me the test results and the worst part found for puzzle 8 with a position tolerance of 0.3 at MMC.
