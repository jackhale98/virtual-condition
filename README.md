<img src="public/icons/logo.svg" alt="" width="96">

# Virtual Condition

A free puzzle game that teaches geometric dimensioning and tolerancing (GD&T).

You add controls to a drawing, see what they allow the part to become, then release the drawing to a shop that makes the worst part it legally permits. If every legal part works, and few good ones are scrapped, you have solved it.

**Status:** in development. The first puzzle has been reviewed and can be [played now](https://jackhale98.github.io/virtual-condition/). Sixteen more are playable drafts.

It can be installed on a computer, tablet or phone, and works without a connection after the first visit.

Based on ASME Y14.5-2018. This project is not affiliated with or endorsed by ASME.

Found a mistake? Press "Report a problem" in the puzzle, and your drawing goes along with the report. You can also [suggest a puzzle](https://github.com/jackhale98/virtual-condition/issues/new?template=idea.yml).

## Development

Needs Node 22.12 or later.

```bash
npm install
```

```bash
npm run check
```

- [PLAN.md](PLAN.md) covers the design, architecture and milestones.
- `src/engine` decides pass or fail and has no dependencies.
- `puzzles` holds one folder per puzzle, and `handbook` one per reference page. `puzzles/order.yaml` says in which order the puzzles are played.
- `npm run puzzle:check` checks them all. PLAN.md section 8 explains how to write and review one.
