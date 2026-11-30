# Feature: members — LocalGym issue #5

Feature document for issue #5 (Member management: CRUD and search). Backend + frontend; slice 1 covers domain, CRUD, permissions and audit.

## Specs

- **S1** — "Alta, edición, baja (lógica) y búsqueda de socios (miembros) desde el panel del staff, con datos de contacto, documento de identidad, fecha de nacimiento, contacto de emergencia y foto opcional. UI responsive (PC, tablets y teléfonos)." (issue #5, Description)
- **S2** — "Los socios **no son usuarios del sistema**: solo el staff inicia sesión." (issue #5, Description)
- **S3** — "Modelo de `Socio` con auditoría completa y estado activo/inactivo." (issue #5, Scope)
- **S4** — "Alta, edición y baja lógica (nunca `DELETE`)." (issue #5, Scope)
- **S5** — "Búsqueda parcial insensible a acentos, paginada." (issue #5, Scope)
- **S6** — "Foto opcional (una por socio, reemplazable), guardada como archivo." (issue #5, Scope)
- **S7** — "Permisos por rol aplicados en el backend." (issue #5, Scope)
- **S8** — R1: "Tipos de documento del MVP: **CC** (numérico, 5-10 dígitos) y **CE** (alfanumérico, máx 20). RC/TI/PP quedan fuera: no hay menores en el MVP y el PP tiene formato variable según el país emisor. El campo queda como lista extensible."
- **S9** — R2: "El número de documento es **único por tipo**: un CC 123 no se repite dentro de CC, pero puede existir en CE. Constraint compuesto `(tipo, número)`."
- **S10** — R3: "El número se **normaliza antes de comparar**: trim, mayúsculas, sin puntos ni espacios." (expanded by owner decision: strip all separators — dots, spaces, hyphens, commas, etc.)
- **S11** — R4: "Estados: **activo / inactivo**. Sin moras en esta versión."
- **S12** — R5: "Baja = `inactivo`. **Nunca** `DELETE`."
- **S13** — R6: "Un socio con membresía vigente **no se puede desactivar** (se activa con #6, ver Dependencias)." (Out of scope for #5; implemented in #6)
- **S14** — R7: "El **número de documento solo lo edita un admin**, validado en el backend (no alcanza con ocultar el botón)."
- **S15** — R8: "`recepcion` **sí** puede dar de baja. `profesor` tiene acceso **solo lectura**."
- **S16** — R9: "Teléfono: **obligatorio y NO único**. Celular colombiano: 10 dígitos que empiezan con 3. Se normaliza (quita espacios, guiones, puntos, paréntesis y prefijo `+57`/`0057`) antes de validar. Si ya existe otro socio con ese teléfono, se **avisa sin bloquear** (puede ser un familiar)."
- **S17** — R10: "Email: **opcional**, **único sin distinguir mayúsculas** y solo entre valores no vacíos."
- **S18** — R11: "Fecha de nacimiento **obligatoria**; el alta solo admite **mayores de 18 años**." (exact calculation: today - 18 years)
- **S19** — R12: "Contacto de emergencia **obligatorio**: nombres, apellidos, teléfono y parentesco."
- **S20** — R13: "Búsqueda: parcial, por nombre/apellidos o documento, **insensible a acentos y mayúsculas** (\"Perez\" encuentra \"Pérez\"), **15 resultados por página**, y **query vacía devuelve cero resultados** (no todo)."
- **S21** — R14: "Foto **opcional**, una por socio, reemplazable (sin historial). Se guarda como archivo en `LOCALGYM_DATA_DIR/media/socios/<uuid>.<ext>` — nunca dentro del repo. Límites: máx 5 MB al subir; se reescala a 800 px del lado largo, JPEG calidad 80. Formatos: jpg, png, webp (HEIC se rechaza con mensaje claro). Se **borran los metadatos EXIF** (sin ubicación GPS), aplicando la rotación de orientación **antes** de borrarlos. Al reemplazar, el archivo anterior se borra después de guardar el nuevo. Se sirve solo a sesiones autenticadas."
- **S22** — R15: "Auditoría en el modelo: `created_by`, `created_at`, `updated_by`, `updated_at`. `created_by` es nullable (registros creados por el sistema, seeds o migraciones de datos)."
- **S23** — AC7 (rewritten, hybrid): "Edición de documento solo admin: una llamada directa a la API con rol `recepcion` que intente cambiar el número de documento devuelve **403 como error de campo** y no modifica nada."
- **S24** — AC10 (rewritten, hybrid): "Permisos: `profesor` recibe **404** al crear, editar, dar de baja o subir foto, indistinguible de un recurso inexistente. `recepcion` y `admin` pueden las tres primeras. Un `recepcion` que intente editar el documento recibe 403 (AC7)."
- **S25** — "Un único punto de desactivación: la baja pasa por un método del modelo (`member.deactivate(actor)`), invocado por la API." (issue #5, Implementation notes)
- **S26** — "No duplicar el estado: nada de `tiene_membresia`, `vigente` ni banderas equivalentes." (issue #5, Implementation notes)
- **S27** — "Celda de estado preparada para un badge: el estado del listado se renderiza como bloque propio, no como texto concatenado." (issue #5, Implementation notes)
- **S28** — Model fields in English. Abstract `AuditableModel` with audit fields reusable across all Fase 1 models. Django app named `members`, model `Member`, API endpoint `/api/members/`.
- **S29** — Accent-insensitive search in SQLite: normalize in Python at query time (sufficient for gym volume).
- **S30** — Photo without EXIF: process anyway. Rescaling should not exceed 5 MB; if it does, reject with clear error.
- **S31** — Email case-insensitive unique: validated in serializer (SQLite does not support case-insensitive constraints natively).
- **S32** — Deactivation point: model method `member.deactivate(actor)`.
- **S33** — Photo as separate slice (slice 3).

## Tasks

### Slice 1 — Domain + CRUD + permissions + audit

- **T1** — Create abstract `AuditableModel` in `apps/core/models.py` (S28). Route: writer. Commit: 82ccd0f.
- **T2** — Create `members` app: structure (models, serializers, views, urls, tests) (S1, S3). Route: writer. Commit: 82ccd0f.
- **T3** — `Member` model: inherits AuditableModel. English fields, constraints, `deactivate()` method, document and phone normalization (S8-S22, S25, S28). Route: writer. Commit: 82ccd0f.
- **T4** — Create/update serializer: validations R3, R9, R10, R11, R12, R7 (document admin-only) (S10, S14, S16-S19, S23). Route: writer. Commit: fe22573.
- **T5** — ViewSet + permissions: RoleRequired, read/write roles, logical deletion via PATCH (S7, S15, S24, S25). Route: writer. Commit: fe22573.
- **T6** — URLs: register in `config/urls.py` (S1). Route: writer. Commit: fe22573.
- **T7** — Tests: AC1-AC8, AC10, AC12 (permissions, normalization, audit) (S23, S24). Route: writer. Commit: fe22573.
- **T8** — Migration: `makemigrations` + `migrate` (S3). Route: writer. Commit: 82ccd0f.

### Slice 2 — Search + pagination

- **T9** — Normalized search + pagination 15/page, empty query = 0 results (S20, S29). Route: writer. Commit: 992bc28.

### Slice 3 — Photo

- **T10** — Photo: Pillow, MEDIA_ROOT, authenticated endpoint, resize 800px JPEG 80, EXIF strip + rotation, HEIC reject, 5MB limit (S21, S30). Route: writer. Commit: 4964f1f.

### Slice 4 — Frontend

- **T11** — Frontend: screens against #44 artboards (alta, detalle, baja, listado) (S1, S4, S27). Route: writer. Commit: pending (chained PRs if exceeds 400 lines).

## Log

- **L1** (owner, 2026-11-28) — "Consolidación del alcance (2026-11-28). Verificación de requisitos contra el código, sin implementación. Resultado: tres correcciones y una dependencia nueva." (comment on issue #5)
- **L2** (owner, 2026-11-29) — "arranquemos la iteración de la #5" — start of code-free iteration.
- **L3** (owner, 2026-11-29) — Iteration decisions: normalization strips all separators; exact age (today - 18 years); search in Python; photo without EXIF processed anyway; document admin-only (disabled in frontend, validated in backend); abstract AuditableModel; photo as separate slice; fields in English; app named `members`.
- **L4** (decision, 2026-11-29) — Slice plan confirmed: 4 sequential slices, each on its own branch, ~400 lines, native review per slice.
- **L5** (decision, 2026-11-29) — Slice 1 delivered on `feat/5-socios-domain` in two work-unit commits (`82ccd0f` domain, `fe22573` HTTP layer). Evidence: `manage.py test` 89 tests OK (66 pre-existing + 23 new), `ruff check .` clean, `makemigrations --check --dry-run` reports no changes. The project deliberately excludes `ruff format` (per `odd/tasks/ruff-backend.md` S7), so the formatter is not a check here.
- **L6** (decision pending owner confirmation, 2026-11-29) — S16's duplicate-phone warning needed a public shape the specs did not fix; the delivery chose `{"warnings": {"phone": ["Another member already uses this phone number."]}}` in the create/update response body, non-blocking. It is the API contract the frontend will consume and stays open to change until confirmed.
- **L7** (decision, 2026-11-29) — S18's 29-February edge: the clamp applies to the cutoff date (`today - 18 years`) when today is 29 February and the cutoff year is not a leap year (e.g. 2024-02-29 → 2006-02-28), not to a birth date of 29 February (adult from 1 March in non-leap years), pinned by a test. Deferred on purpose and unchanged: T9 search/pagination, T10 photo, S13 active-membership deactivation block (owned by #6), T11 frontend.
- **L8** (decision, 2026-11-29) — Slice-1 verification found a bypassable deactivation path (Django admin state editable, create accepting `is_active=false`, admin writes unvalidated) and half-gated document identity; correction commit `a94cb18` closed it: admin state read-only behind an actor-attributed action, create rejects the field, `Member.clean()` shares document/phone/emergency validation, and a changed `document_type` is gated like a changed number. Burned review lineages: `review-041e6b7a1a647a61` (slice 1, approved) and `review-d10f103e02e9b86d` (correction, approved). Measured tests: 50 before the slice, 89 after slice 1, 103 after the correction; L5's "66 pre-existing + 23 new" figure was wrong.
- **L9** (decision, 2026-11-29) — Verification of the correction found one more real defect: the Django admin could still hard-delete a member (delete view and bulk `delete_selected` action), which S4/S12 forbid and which the admin registration added in this slice made reachable. Commit `ad1a487` closed it: `has_delete_permission` refuses deletion and the bulk action is dropped, while the actor-attributed deactivation action stays. The verifier's 8 spec-derived probes landed as committed tests in `backend/apps/members/tests/test_correction_probes.py`, including the S18 February-cutoff clamp no other committed test covered. Review lineage `review-3818a5562de346e3` approved and burned for that candidate, and the closing independent verification returned PASS with no blockers. Tests went from 103 to 113 (10 added), with the full suite, `ruff check .` and `makemigrations --check --dry-run` clean at `ad1a487`. One offered probe is not committed and stays available as later work: a test asserting the admin delete view answers 403 on GET and that the changelist HTML contains no `delete_selected`.
- **L10** (owner, 2026-11-29) — Closes the point L6 left open: S16's duplicate-phone warning keeps the public shape already delivered — a top-level `warnings` key in the create (201) and update (200) bodies, `{"warnings": {"phone": ["Another member already uses this phone number."]}}`, absent when there is no duplicate, for both create and update. This is now the contract the slice-4 frontend consumes; changing it later is a contract change, not an internal detail. Also current behaviour that stays unless the owner says otherwise: the duplicate check does not filter by `is_active`, so a deactivated member with the same phone still raises the warning, and no committed test pins that specific case.
- **L11** (owner, 2026-11-29) — Closes the point L7 raised: S18's leap-day rule stays conservative — the clamp applies to the cutoff (`today - 18 years`), so a member born on 29 February reaches 18 on 1 March in non-leap years, and because the clamp only ever moves the cutoff backwards it can never admit a minor. Pinned by `test_s18_leap_day_birth_date_is_adult_from_march_1` and `test_s18_leap_day_cutoff_is_clamped_to_february_28` in `backend/apps/members/tests/test_correction_probes.py`.
- **L12** (decision, 2026-11-29) — Slice 2 (T9) delivered in `992bc28` on `feat/5-socios-search` (cut from `dev` @ `03f3f78`, the merge of PR #60). Evidence: 124 tests OK (113 before, 11 new), `ruff check .` clean, `makemigrations --check --dry-run` reports no changes. Choices left open by the specs, now settled: the query parameter is `q`, and an absent, empty or whitespace-only value returns zero results (never the whole list); ordering is normalized surname, then normalized first name, then normalized document number, then `id`, so pagination cannot repeat or skip rows; both document types (`CC` and `CE`) are searchable through the model's existing normalizer; the list keeps DRF's default `count`/`next`/`previous`/`results` envelope with a fixed `page_size` of 15 and no client override. Open behaviours not decided by S20: a `page` above the available range answers 404 even when the search itself returned nothing, and the search does not filter by `is_active`, so deactivated members are searchable. Native assess reported the candidate as medium risk with `reviewDue: false` (`under_budget`), so no review was started for this candidate.
- **L13** (decision, 2026-11-29) — Slice 3 (T10) delivered in `4964f1f` with the error-path correction `99857d9`, on `feat/5-socios-search`; slice 2 and 3 stack on that branch and slice 2 is still unmerged. Evidence: 150 tests OK (124 before slice 3, 22 photo tests, 4 more for the corrections), `ruff check .` clean, `makemigrations --check --dry-run` reports no changes, and `members.0002_member_photo` applies from scratch. Contract decisions taken for the slice: `POST /api/members/<pk>/photo/` (multipart `photo`) and `GET /api/members/<pk>/photo/`; upload is a write, so `profesor` gets the uniform 404 while all three roles may download; `photo` is read-only in the normal payloads and is exposed as a URL to that authenticated endpoint; files live at `<LOCALGYM_DATA_DIR>/media/socios/<uuid>.jpg` with `MEDIA_URL` left empty so no static path serves them; Pillow 13.0.0 is pinned as a runtime dependency. Review lineage `review-cae7a5f2866915d0` was approved and burned (risk, resilience, reliability), and the independent verification that followed returned CONCERN with two defects, both fixed in `99857d9`: an image above Pillow's own pixel limit was rejected with the HEIC message instead of the dimensions message, and a failed delete of the previous file turned a committed replacement into an HTML 500. Advisories that stay open as later work: peak memory per accepted upload is roughly 60-240 MB because several full-image buffers are alive at once; processing runs synchronously on the request thread with no timeout or instrumentation; two concurrent replacements can leave a deleted but unreferenced file because the previous-name snapshot is not serialized; the 5 MB limit is expressed in both the view and the processing module; and a leaked previous file is now accepted by design when storage deletion fails. The native assess of the correction reported medium risk with `reviewDue: false` (`under_budget`), so no review was started for it.
