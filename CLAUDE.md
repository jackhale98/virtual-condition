# Virtual Condition

A free puzzle game that teaches GD&T, based on ASME Y14.5-2018.

- Read PLAN.md first. Work on one milestone at a time and stop at its review point.
- The engine folder never imports browser, React or three.js code.
- The 3D model never decides pass or fail.
- Every 3D view is orthographic, never perspective. PLAN.md section 10 describes how the 3D is drawn.
- If closed form and search disagree, stop and report it. Do not adjust a tolerance to hide it.
- An under-controlled part must never pass. New feature kinds must be added to `src/engine/rules/audit.ts`.
- Never state a clause number as confirmed. Never mark a puzzle or a handbook page approved.
- Never commit text, figures or tables from the ASME standard.
- Write the failing test first for engine and rule changes.
- A new puzzle brings the handbook pages for what it teaches. Run `npm run puzzle:check` after changing either.
- Check interface work in a real browser at desktop, tablet and phone sizes.

Run `npm run check` before every push. It runs lint, types, tests and the build. For interface changes, then run `npm run e2e`, which plays the built game in a real browser.
