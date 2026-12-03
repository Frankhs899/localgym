# design/AGENTS.md — Design system

Guide for the `design/` component. Global rules and context: read
`../AGENTS.md` when starting the task.

## Purpose and boundaries

- Source of truth for the visual system and the HTML artboards the real UI is
  built from; `design/system.md` is the authority.
- `design/design-system/*.html` are the artboards; `design/tools/probe.mjs`
  measures them so anyone can reproduce its numbers.

## Structure

- `system.md` — tokens and decisions of the visual system.
- `system.html` — presentation dashboard for the design system.
- `design-system/` — artboards (`01-command-dark.html` … `07-socio-detalle.html`),
  `shell.js`, canvas metadata (`comments.json`, `handoffs.json`, `layout.json`,
  `parts.json`, `design.json`) and auxiliary self-checks (`07-checks.mjs`,
  `08-probe-selftest.mjs`), with screenshots in `.screenshots/`.
- `tools/probe.mjs` — measuring probe (headless Chrome).
- `references/` — visual reference material.

## Local conventions

- Every number `system.md` asserts must be reproducible with `tools/probe.mjs`:
  if the number changes, the measurement changes, not the other way around.
- Artboards carry state screens (focus, error, disabled…), not just the ideal
  state.
- `comments.json` and `handoffs.json` are canvas metadata, not product code.

## Commands

From the repo root:

- `node design/tools/probe.mjs design/design-system/02-neutral-signal.html`
  — prints the artboard's measurements; accepts an optional width as second
  argument (default 1440 px) and `CHROME=/path/to/chrome` if autodetection
  fails.

## Interfaces

- `frontend/` implements these artboards from `system.md`; its
  `tests/design-contract.spec.js` re-measures the same values as this probe.
- A change here can break the `frontend/` suite directly: slide the new
  measurements in with that suite in mind.
