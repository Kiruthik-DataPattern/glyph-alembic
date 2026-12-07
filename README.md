# Glyph Alembic

A two-level strategy puzzle set in sandstone monolith courts. Move between
obelisk stations, condense vapor fractions into flasks, and keep each flask's
heat inside the safe band long enough to isolate pure elixir.

## Run it

Open `index.html` in a browser. No build step, dependencies or network access.

## Controls

| Action | Key |
| --- | --- |
| Move between stations | `A` / `D` or `←` / `→` |
| Condense at the nearest station | Hold `Space` |
| Restart the level | `R` or the restart button |

Touch controls appear on narrow screens.

## Rules

- Each flask has purity and heat gauges. Purity only rises while heat is in the
  marked band (25–80). Release Space to let a flask cool.
- Heat reaching 100 cracks the flask and fails the level.
- Level 1 has two flasks and calm air. Level 2 has three flasks, periodic desert
  wind gusts that add heat, and floor tiles that crumble two seconds after you
  step on them. A crumbled tile drops you and costs one integrity point.
- Fill every flask to 100% purity to unlock the next court. Three integrity
  points per level.
- Score: 300 per flask, 1500 per court, plus a time bonus.

## Tests

```
node tests/smoke.js
node tests/progression.js
node tests/damage.js
```

The tests run the game loop in Node with a stubbed DOM and canvas.

Built with plain HTML, CSS and JavaScript. No assets or libraries.
