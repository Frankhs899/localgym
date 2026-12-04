# frontend/AGENTS.md — React SPA

Guide for the `frontend/` component. Global rules and context: read
`../AGENTS.md` when starting the task.

## Purpose and boundaries

- React 19 SPA (JavaScript, no TypeScript), Vite 8 + Tailwind 4, pnpm manager.
- Same-origin always: in development Vite's dev server proxies `/api` and
  `/admin` to `127.0.0.1:8000`; in production Django serves the compiled `dist/`.

## Structure

- `src/api.js` — client for the session contract (fetch + CSRF) against the
  `backend/` API.
- `src/auth.jsx` · `src/auth-context.js` — staff session in the SPA.
- `src/components/` (`Shell`, `PageShell`, `StateBadge`, `Field`) and
  `src/pages/` (`Login`, `Members`, `MemberNew`, `MemberDetail`, `Profile`,
  `Home`, `Section`, `Forbidden`) · `src/sections.js`.
- `tests/` — Playwright probes (`design-contract.spec.js` and member specs).
- `vite.config.js` · `playwright.config.js` · `eslint.config.js`.

## Local conventions

- Code-facing names are English: module files, components, identifiers, DOM
  ids and route paths are all part of that surface; user-visible copy stays
  Spanish.
- Visible validation copy is written by the backend: the SPA renders it as-is,
  without rewriting or translating it (there are no message maps); new UI copy
  goes in Spanish because the product is Spanish.
- Playwright probes run with `channel: 'chrome'` against the real `vite build`,
  without downloading browsers; `pnpm test` always builds before measuring.
- Design-contract probes re-measure the values in `design/system.md`: if you
  change a system value, change it on both `design/` and `frontend/` sides in
  the same unit of work.

## Commands

All from `frontend/`:

- `pnpm lint` — ESLint.
- `pnpm build` — the `dist/` artifact Django serves in production.
- `pnpm test` — `vite build` + Playwright probes in Chrome.

## Interfaces

- The API is consumed through `src/api.js`; the contract is owned by
  `backend/`.
- Design is implemented from `design/system.md` (authoritative) and its
  artboards; probed values are re-measured in `tests/design-contract.spec.js`.
