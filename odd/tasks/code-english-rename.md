# English code names, Spanish UI copy

Rename code-facing names (files, identifiers, DOM ids, routes) in `frontend/` to English while every user-visible string stays Spanish; record the convention so it does not regress.

Branch: `issue/code-english-rename` · Source request: L1

## Specs

- S1: "Antes de empezar #63 quiero modificar algo que no me gusta del frontend y es que veo que se usa español para nombrar archivos, variables y rutas. Lo veo como una mala practica y pienso que lo relacionado a código debe ser en ingles y la ui en español, quiero que explores el código y armes un plan al detalle para mejorar esto antes de tocar nada."
- S2: "Mis decisiones son: para rutas renombrar sin más y para el Alcance de design/ incluir el renombre de .baja-scrim en los artboards y 07-checks.mjs"
- S3 (T1 file and symbol renames): `pages/Socios.jsx` -> `pages/Members.jsx` with component `Socios` -> `Members`; `pages/SociosAlta.jsx` -> `pages/MemberNew.jsx` with `SociosAlta` -> `MemberNew`; `pages/SocioDetalle.jsx` -> `pages/MemberDetail.jsx` with `SocioDetalle` -> `MemberDetail`; `pages/Perfil.jsx` -> `pages/Profile.jsx` with `Perfil` -> `Profile`; `pages/SinPermiso.jsx` -> `pages/Forbidden.jsx` with `SinPermiso` -> `Forbidden`; `components/field.jsx` -> `components/Field.jsx` (same `Field` / `FieldError` exports, casing only). Test files: `tests/socios.spec.js` -> `tests/members.spec.js`, `tests/socios-alta.spec.js` -> `tests/members-new.spec.js`, `tests/socios-detalle.spec.js` -> `tests/members-detail.spec.js`. `Member`/`members` is the vocabulary the REST API already uses (`/api/members/`), so no new domain word is invented.
- S4 (T2 identifiers): `SOCIOS_WRITE_ROLES` -> `MEMBER_WRITE_ROLES`; the deactivation modal identifiers `bajaOpen`, `bajaBusy`, `bajaError`, `closeBaja`, `confirmBaja`, `BajaModal` -> `deactivateOpen`, `deactivateBusy`, `deactivateError`, `closeDeactivate`, `confirmDeactivate`, `DeactivateModal`; CSS class `.baja-scrim` -> `.deactivate-scrim` atomically in `frontend/src/index.css`, the component that paints it, its Playwright probe, and (owner decision S2) `design/design-system/07-socio-detalle.html` plus `design/design-system/07-checks.mjs`.
- S5 (T3 DOM ids): `socios-*` -> `members-*`, `socios-detalle-*` -> `member-detail-*`, `perfil-*` -> `profile-*`, in `frontend/src/` and every probe that selects them. Rendered `data-label` values, `id` values that are user-visible copy, and every other Spanish string stay untouched.
- S6 (T4 routes): `/socios` -> `/members`, `/socios/nuevo` -> `/members/new`, `/socios/:pk` -> `/members/:id` (route param and `useParams` key `pk` -> `id`), `/perfil` -> `/profile`, `/membresias` -> `/memberships`, `/pagos` -> `/payments`, `/respaldos` -> `/backups`; `/`, `/login`, `/dashboard` and the `*` catch-all unchanged. No redirects for the old paths (owner decision S2: "renombrar sin más"). Includes the Playwright probes and `backend/config/tests.py`, which GETs `/socios/nuevo` to prove the SPA catch-all.
- S7 (T4 convention): `frontend/AGENTS.md` records the local convention "code-facing names in English (files, identifiers, DOM ids, routes); user-visible copy in Spanish", and the stale living path references in `odd/tasks/design-debt.md` and `odd/tasks/validaciones-es.md` surface lists are updated. Historical `L#` log entries are never rewritten.
- S8 (out of scope, must not change): persisted contract values `role` in {'admin','recepcion','profesor'} (`backend/apps/accounts/models.py`), the free-text `emergency_contact_relationship` values (`'Madre'`, `'Padre'`, ...), the media path prefix `socios/` in `backend/apps/members/models.py`, every user-visible Spanish string, `SECTIONS[].label`, `MENU_ITEMS` labels, `data-label` values, `aria-label`s and the `design/design-system/*.html` filenames.

## Tasks

- T1 — file and symbol renames (S3) — commit: `a30027a`
- T2 — identifier renames, `.deactivate-scrim` across code and artboards (S4) — commit: `7788496`
- T3 — DOM id renames in code and probes (S5) — commit: `ea635e2`
- T4 — route renames, catch-all test, convention and stale docs (S6, S7) — commit: `98b084a`
- T5 — pin the route contract in a probe and finish the English identifier cleanup in the probes (S6; verifier advisories 1-3) — commit: `85c41eb`

## Log

- L1: "Antes de empezar #63 quiero modificar algo que no me gusta del frontend y es que veo que se usa español para nombrar archivos, variables y rutas. Lo veo como una mala practica y pienso que lo relacionado a código debe ser en ingles y la ui en español, quiero que explores el código y armes un plan al detalle para mejorar esto antes de tocar nada."
- L2: Owner decisions after review: "Mis decisiones son: para rutas renombrar sin más y para el Alcance de design/ incluir el renombre de .baja-scrim en los artboards y 07-checks.mjs" — routes renamed with no legacy redirects; the artboard and `07-checks.mjs` follow the class rename.
- L3: Owner: "Ya añadí usuarios en la base de datos para verificar los trabajos hechos, pero no tengo problema con que esos datos sean borrados, ¿que me recomiendas?" — answered and accepted: no unit of this slice touches the database (no model, migration or stored value change), so the existing dev data stays and is used to verify the role matrix after T4. Renaming the persisted `role` values is a separate, permission-adjacent contract change and stays out of scope (S8).
- L4: Parent decision during T2: design/system.md was added to the edit surface so the two prose mentions of the old scrim class follow the code rename — the design authority may not document a class the artboard no longer has. The artboard-local harness ids (baja-trigger, baja-cancel, baja-confirm, baja-dlg-t, baja-dlg-txt, btn-baja) stay: they live only in the static mockup and its self-check, never in shipped product code.
- L5: Parent decisions during T4: (a) the two system artboards 01-command-dark.html and 02-neutral-signal.html carry the route table in their NAV data arrays, so they were renamed in the same unit — an artboard that promises /socios after the app moved to /members is the drift this slice exists to remove; (b) check-7 grep matches inside the L# log entries of design-debt.md and validaciones-es.md are the expected result, not a failure: the Log is a record of what was said at the time and is never rewritten, so the check applies to living text only; (c) the T3 inventory correction: the deactivation modal ids socio-baja-* were missing from the original plan and were renamed to member-deactivate-* so they do not stay Spanish next to the deactivate* identifiers.
- L6: Independent verification of T4 (Risk item 3) returned S6/S7/S8 MET with no blockers and three advisories: unpinned routes, no probe for retired paths, Spanish identifiers left in design-contract.spec.js. T5 closes all three.

## Remainders

- Artboard harness ids (baja-trigger, baja-cancel, baja-confirm, baja-dlg-t, baja-dlg-txt, btn-baja) stay Spanish in design/design-system/07-socio-detalle.html and 07-checks.mjs: mockup wiring only, never shipped in product code (L4).
- Persisted values stay as they are (S8): role in {admin, recepcion, profesor}, the free-text emergency_contact_relationship values, and the socios/ media path prefix. Renaming the role values is a permission-adjacent contract change with a data migration, proposed as its own slice, not this one.
- Slice boundary: this branch was cut from dev, so a "changed lines since origin/main" counter measures dev's history too; the four units of this slice are a30027a, 7788496, ea635e2 and 98b084a, each reviewable on its own.
- Pre-existing drift left alone: the path:line references inside design-debt.md's S4 drift a few lines from today's Profile.jsx; the rename did not cause it and no line number was invented.
