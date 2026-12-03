# backend/AGENTS.md — Django API

Guide for the `backend/` component. Global rules and context: read
`../AGENTS.md` when starting the task.

## Purpose and boundaries

- REST API on Django 5.2 + DRF; SQLite under `data/`, a persistent data folder
  outside the app directory (redirectable via `LOCALGYM_DATA_DIR`).
- Owns the REST API contract and the session/CSRF that `frontend/` consumes.
- Also serves the compiled SPA (`frontend/dist/`) via WhiteNoise in a single
  process (waitress): the coupling ends there, all UI logic belongs to
  `frontend/`.

## Structure

- `config/` — settings, urls (the SPA catch-all goes LAST, always), `wsgi.py`/
  `asgi.py`, and the view serving `frontend/dist/`.
- `apps/accounts/` — session, roles, permissions; fail-closed enforcement: an
  undeclared resource responds with the same 404 as a nonexistent one.
- `apps/members/` — members: serializers, photos (lifecycle with open issue
  #63: don't implement it without reading the issue), and admin.
- `apps/core/` — shared base model.
- `requirements.txt` (runtime) · `requirements-dev.txt` (dev tooling).
- `pyproject.toml` — ruff config only: line 100, rules E, F, I, DJ, UP;
  migrations exempt from E501 and DJ001.

## Local conventions

- Fail-closed settings: `LOCALGYM_SECRET_KEY` has no default value. Without
  `backend/.env` (or the variable in the environment) nothing boots, by design.
  Other variables: `LOCALGYM_DEBUG`, `LOCALGYM_ALLOWED_HOSTS`,
  `LOCALGYM_DATA_DIR`.
- A literal `error_messages` in a serializer overrides DRF's `es` catalog and
  returns the message untranslated: the verified antipattern in
  `odd/tasks/validaciones-es.md`. Business copy is written directly in Spanish.
- Tests live in `apps/<app>/tests/`, using the Django test runner.

## Commands

All from `backend/`:

- `.venv/Scripts/python -m ruff check .` — clean lint, required by the CI
  `backend` job.
- `.venv/Scripts/python manage.py test` — requires `LOCALGYM_SECRET_KEY`
  (provided by the local `backend/.env`; CI passes a dummy): without it nothing
  boots, by design.

## Interfaces

- The REST API contract is owned here; `frontend/` consumes it only through its
  `src/api.js`.
- Roles and permissions authority: `docs/roles-permisos.md` — the code
  implements that matrix; on divergence, fix one of the two.
- Member photo lifecycle: open issue (#63).
