# Headless checks

Run from the project root with Node (no packages required):

```
node tests/smoke.js
node tests/progression.js
node tests/damage.js
```

`harness.js` stubs the DOM and canvas and drives the real frame loop, so state
machine regressions are caught without a browser.
