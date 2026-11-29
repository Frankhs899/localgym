# Feature: socios-design — LocalGym issue #44

Feature document for issue #44 (alta, detalle y baja de socios: design). Route: design first; the screens themselves are implemented in issue #5. Risk: item 3 — `design/system.md` and the artboards are the contract every later socios screen derives from.

## Specs

- **S1** — Route chosen by the owner: artboards for the missing screens first, in their own branch with chained PRs so no native review gets a mixed candidate. Verbatim: "Diseñar primero los 3 faltantes, eso si en otra rama y con PRs encadenados para no tener conflictos al hacer las review, ¿crees necesario crear una issue para esto?" The tracking issue is #44.
- **S2** — The **listing is already ratified and is not redesigned**: `design/design-system/02-neutral-signal.html` is the chosen direction (#27, L22), with filter bar, segmented estado control, table, mobile card layout and empty state, plus the responsive contract of #27 L15-L18. What is missing is only: alta, detalle/edición, the baja modal, and the read-only field state.
- **S3** — The photo is a **portrait of the member, not the identity document** (owner, 2026-11-28). Verbatim: "Los 3 roles la ven, la baja conserva el archivo, pero no quiero incluir la foto del documento, solo la cara del socio." The upload control must not suggest scanning a document. EXIF stripping stays mandatory: that metadata carries the member's home GPS.
- **S4** — Domain rules from issue #5 that shape these screens, verbatim:
  - "Baja = `inactivo`. **Nunca** `DELETE`." (R5) — the baja modal says "dar de baja", never "eliminar".
  - "El **número de documento solo lo edita un admin**, validado en el backend (no alcanza con ocultar el botón)." (R7) — for `recepcion` the field is **visible but not editable**, with an explanation, never hidden.
  - "`recepcion` **sí** puede dar de baja. `profesor` tiene acceso **solo lectura**." (R8)
  - "Si ya existe otro socio con ese teléfono, se **avisa sin bloquear** (puede ser un familiar)." (R9) — the advisory is not a field error and needs its own place in the form.
  - "el alta solo admite **mayores de 18 años**." (R11) — a business error on the birth date, not a format error.
  - "Contacto de emergencia **obligatorio**: nombres, apellidos, teléfono y parentesco." (R12) — a four-field block, not a single field.
  - Photo optional, one per socio, replaceable, stored as a file (R14), served only to authenticated sessions.
- **S5** — No membership data. Issue #6 owns the derived "sin membresía vigente" badge, so no membership column is drawn and the listing's estado cell stays **its own block**, never concatenated text, so #6 can add the badge without rewriting the table.
- **S6** — `design/system.md` is the reference every artboard derives from, so it must stop asserting what is no longer true **before** anything derives from it. Scope of this first slice: prose in `design/system.md` only — no tokens, no artboards, no production code, no `design/system.html`.
- **S7** — "Read-only" and "disabled" are different states. Disabled means the action does not apply; read-only means the person may see the value but not change it (R7). Today the system only has `opacity:.45`, which cannot tell them apart and drops the value below AA contrast.
- **S8** — A contract stated in the document is not a ratified visual. Anything documented before its artboard exists is marked as such, so no implementer reads prose as approval.
- **S9** — Delivery stays inside the review budget: chained PRs once a slice exceeds 400 authored lines (#27 S4 precedent).

## Tasks

- **T1** — Sync `design/system.md` (prose only, S6): correct the "componentes ausentes" entry, which conflates *absent from artboard 02* with *not ratified in any artboard*, and document the read-only field state (S7) and the baja modal contract (S4/R5), marking both as stated-but-artboard-pending (S8). Route: writer. Commit: `0950508`.
- **T2** — Define the read-only field state as a component rule with tokens already in the system, and prove it in an artboard. Route: writer. Commit: pending.
- **T3** — Artboard: alta de socio, including the R9 duplicate-phone advisory that is not a field error. Route: writer. Commit: pending.
- **T4** — Artboard: detalle y edición de socio, including the R7 read-only document variant for `recepcion`. Route: writer. Commit: pending.
- **T5** — Artboard: modal de baja — `--scrim` backdrop, `inert` on the background content, Escape closes, focus returns to the trigger, copy says "dar de baja". Route: writer. Commit: pending.
- **T6** — Executable probes for what is ratified but unproven: listing row height, estado cell as its own block, mobile card layout, empty state, and the modal's `inert`/Escape/focus behaviour. Route: writer. Commit: pending.

## Log

- **L1** (owner, 2026-11-28) — "Diseñar primero los 3 faltantes, eso si en otra rama y con PRs encadenados para no tener conflictos al hacer las review, ¿crees necesario crear una issue para esto?"
- **L2** (owner, 2026-11-28) — Photo scope for the design: "Los 3 roles la ven, la baja conserva el archivo, pero no quiero incluir la foto del documento, solo la cara del socio."
- **L3** (owner, 2026-11-28) — Start #44 with the step-1 sync and stop there for review: "Arrancar #44 por el paso 1, y parar ahí".
- **L4** (evidence, 2026-11-28) — Verified on `dev` @ `dafd5fc`: `gentle_design list` reports `design/system.md` as up to date **by source mtime**, which does not read its content. The content is stale in a specific way: `design/system.md` "Known Gaps" says "Componentes ausentes del artboard: Login, Perfil, formulario de alta de socio y cualquier pantalla de membresías/pagos. Su diseño visual se deriva de estas tokens, pero no están ratificados en un artboard todavía." Login and Perfil **are** ratified, in `03-login.html` and `04-perfil.html` (#27 T8); what is true is only that they are absent from artboard 02. The same section declares the baja modal not extracted and "deshabilitado más allá de `opacity:.45`", both still accurate. Probes: `frontend/tests/design-contract.spec.js` holds 8 probes over form fields only.
- **L5** (decision, 2026-11-28) — T1 documents the modal and read-only contracts as **stated, artboard pending** (S8) instead of deleting the gap entries: deleting them would hide a real absence, and leaving them unqualified is what lets an implementer read prose as approval. No tokens, artboards, or code are touched in T1.
- **L6** (T1, 2026-11-28) — Spec committed as `b488a80`, T1 delivered as `0950508` on branch `docs/44-system-sync` (uncommitted → committed, no PR yet: the PR waits until the artboards exist so the contract and its proof are reviewed together). `design/system.md` only, +55/−6. Two defects were caught by spot check after the first draft: the document asserted a single disabled opacity while board 02 carries two (`.45` buttons at `02-neutral-signal.html:94,109`, `.35` paginator at `:271`), and the paginator had no component row at all, so its disabled state was an artboard literal with no rule. Both corrected, plus a Paginador row extracted from the board. Deliberately **not** invented: the static visual marker that tells a read-only input from an editable one — no existing token carries it, so the document names the gap and assigns it to T2/T4 instead of introducing a value.
