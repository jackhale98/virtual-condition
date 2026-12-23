# Mock-up drawing code

The code that drew the pictures in the three puzzle-screen mock-ups. It is reference material for M2, not production code, and nothing in `src` may import it.

- `scene.js`: the orthographic three.js views. `window.illus` draws the inked bench, `window.ink` the washed view on paper, and `window.photo` the realistic version kept for comparison.
- `draw.cjs`: GD&T symbols, feature control frames, datum symbols and the drawings for puzzles 8, 13 and 15, as SVG.
- `render.cjs`: loads a bundle of `scene.js` in a browser and saves the pictures.
- `adv.json`: letter widths for Routed Gothic, used to size the frames.

`three`, `esbuild` and `playwright` are not dependencies of this project yet, so these files do not run from a fresh checkout.
