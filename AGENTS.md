# AGENTS.md — LocalGym

## What this repo is

LocalGym: a management system for small and mid-size gyms. API built on Django
5.2 + Django REST Framework (`backend/`) and a React 19 SPA with Vite and
Tailwind (`frontend/`). Runs offline on a single PC inside the gym's local
network.

## Lazy loading

- Read this file when starting any task.
- Read a component's guide only if the task touches that component or needs to
  understand its interface: the roster table says exactly when each one applies.
- For cross-component work, read only the guides involved.
- Never load every guide by default.

## Roster

| Guide | Component | Responsibility | Read this guide when |
|---|---|---|---|
| [`backend/AGENTS.md`](backend/AGENTS.md) | Django API | REST API, business apps, settings, and serving the SPA | You touch `backend/`; you change or consult the REST API; roles, permissions, or settings |
| [`frontend/AGENTS.md`](frontend/AGENTS.md) | React SPA | UI (pages, components) and Playwright probes over the build | You touch `frontend/`; the UI consumes a new endpoint; `tests/`, Vite, or Playwright |
| [`design/AGENTS.md`](design/AGENTS.md) | Design system | `system.md`, HTML artboards, and the measuring probe | You touch `design/`; you change visual values that `frontend/` implements; artboards |
| [`docs/AGENTS.md`](docs/AGENTS.md) | Documentation | Product brief, roles matrix, and installation guide | You touch `docs/`; a code change alters a documented flow, the roles matrix, or env vars |

## Global rules

- Branches: `main` (stable, receives changes only via PR), `dev` (integration,
  where issue branches `issue/N-slug` are born).
- PR required for `main`; merging requires the CI checks in
  `.github/workflows/ci.yml`, one job per component: `backend` and `frontend`.
- Commits: Conventional Commits.
- Toolchain pinned by CI: Python 3.14.8 · Node 24.21.0 · pnpm 10.33.2
  (pinned via `packageManager` in `frontend/package.json`).
- Outside git: `data/` (SQLite DB and backups), `backend/.venv/`,
  `frontend/node_modules/`.
- All user-visible UI copy is in Spanish.

## Work state

Every substantial change has a feature doc in `odd/tasks/` with its specs, log,
and status: task progress lives there, not in PRs.

## Directories without a guide

- `scripts/`: a single `.bat` (`start_server.bat`); the operational content is
  in `docs/installation.md`.
- `data/`: runtime data (DB and backups), out of git.
- `odd/`: workflow tracking; covered by the section above.
- `.github/`: a single CI workflow; its facts already live in "Global rules".
- `.agents/`: agent skill tooling, not product code.
