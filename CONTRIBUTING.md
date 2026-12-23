# Contributing

Thanks for taking an interest. This is a small project with no build step, so getting started is quick.

## Setup

1. Clone the repository.
2. Run `python tools/serve.py` and open <http://127.0.0.1:8787/>.
3. Run `npm test` (needs Node.js; there are no packages to install).

## Ground rules

- **No dependencies.** The page uses plain HTML, CSS and ES modules, and loads nothing from the internet. Please keep it that way.
- **Facts in the snapshot, derivations in `js/select.js`.** If the page needs a new number, compute it from existing facts where possible instead of adding a field to the snapshot.
- **Keep pure logic pure.** `js/select.js` and `js/state.js` must not touch the DOM or the clock. Add or update a test in `tests/` when you change them.
- **Never insert snapshot text as markup.** Build elements with `el()` from `js/util.js`.
- **Respect reduced motion.** New animation must be covered by the `prefers-reduced-motion` rule in `css/dashboard.css` or by the `reduceMotion()` check in `js/graph.js`.
- **Changing the snapshot shape** means updating `docs/DATA_CONTRACT.md`, `tools/check-snapshot.mjs`, `tools/make-sample.mjs` and the regenerated `data/snapshot.json` together.

## Before opening a pull request

```
npm test
node tools/check-snapshot.mjs
```

Then open the page and confirm that the browser's developer console shows no errors, that selecting a job lights its path, and that the layout still works in a narrow window.

Do not include real personal data, credentials, or real application records in sample data, screenshots or tests.
