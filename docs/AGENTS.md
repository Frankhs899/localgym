# docs/AGENTS.md — Documentation

Guide for the `docs/` component. Global rules and context: read `../AGENTS.md`
when starting the task.

## Purpose and boundaries

- Human documentation, the project's three specifications:
  - `product-brief.md`: vision, MVP scope, and phases.
  - `installation.md`: installation on the gym PC.
  - `roles-permisos.md`: roles and permissions matrix both components must obey
    (`backend/` implements it, `frontend/` reflects it in its UI).

## Local conventions

- This directory itself stays in Spanish, like the rest of the repo's documents.
- `installation.md` is written for a non-technical gym owner: no jargon,
  numbered, copyable steps.
- `installation.md` must reflect `scripts/start_server.bat` and the real
  environment variables (`LOCALGYM_*`): if one changes, both change, in the
  same unit of work.

## Commands

- This component has no build and no tests: nothing to run. Its verification is
  that the documented step still holds true in the code; if you touch something
  a doc describes, test that step on the machine before considering the change
  done.

## Interfaces

- It is the authority `backend/` and `frontend/` follow: if a code change
  modifies a documented flow, an `.env` variable, or the permissions matrix,
  the matching doc changes in the same unit of work.
