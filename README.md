# Virtual Condition

A free puzzle game that teaches geometric dimensioning and tolerancing (GD&T).

You add controls to a drawing, see what they allow the part to become, then release the drawing to a shop that makes the worst part it legally permits. If every legal part works, and few good ones are scrapped, you have solved it.

**Status:** in development and not playable yet. The engine that checks drawings is built. The interface is next.

Based on ASME Y14.5-2018. This project is not affiliated with or endorsed by ASME.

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
- `puzzles` holds one folder per puzzle.
