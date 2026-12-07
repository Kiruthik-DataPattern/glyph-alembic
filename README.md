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
  marked teal band (20–85). The gauge reads WARMING, CONDENSING or COOL NOW, so
  you can see exactly what is happening. Release Space to let a flask cool.
- Heat climbs more slowly above 85, giving you about a second to release before
  the flask cracks at 100.
- Level 1 has two flasks and calm air. Level 2 has three flasks, desert wind
  gusts that add heat, and floor tiles that crumble two seconds after you step
  on them. The entrance tile and tiles under the obelisk stations are reinforced
  and never crumble. A fall costs one integrity point; broken tiles return after
  2.5 seconds.
- Fill every flask to 100% purity to unlock the next court. Three integrity
  points per level.
- Score: 300 per flask, 1500 per court, plus a time bonus.

## Playing tips

- Hold Space until heat reaches the upper part of the band, then let go and
  move to another flask while it cools. You do not need to fill one flask in a
  single hold.
- Cooling is faster than heating, so stepping away is always safe.
- On level 2, park on the reinforced station tiles. Only the travel tiles
  crumble.

## Tests

```
node tests/smoke.js
node tests/progression.js
node tests/damage.js
```

The tests run the game loop in Node with a stubbed DOM and canvas.

Built with plain HTML, CSS and JavaScript. No assets or libraries.
