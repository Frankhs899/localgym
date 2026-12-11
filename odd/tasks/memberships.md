# Memberships — catalog (issue #6, slice 1)

Membership plan catalog: creation and edition by the admin, reading for reception,
and the enabling, uniqueness and deletion rules. Assignment to members, calculated
states and the S13 deactivation block stay out of this slice.

## Specs

**S1 — Permissions: the admin creates and edits; reception only reads (owner decision, 2026-12-09).**

> «Solo el admin crea y edita, recepción puede ver las que estan creadas.»
>
> «Recepción no puede desactivar membresías.»

**S2 — Plan fields and their limits (owner decision, 2026-12-09).**

> «Nombre de la membresía (Valor unico, no deben haber 2 membresias con el mismo nombre), Duración (esta será en dias), Descripción (Para describir que incluye, campo opcional), Valor o precio (Puede aceptar valor cero, pero nunca negativos, ya que segun el gimnasio puede otorgar dias de prueba sin costo), Estado (si esta esta vigente o no, por defecto es activa), los campos de auditoria de 'AuditableModel'.»

> «Duración en días no debe ser igual a cero o negativo, Precio: COP sin decimales.»

> «largo máximo del nombre podemos dejarlo en 255 caracteres, para la descripción puede ser multilínea, como duración maxima que sea 365 dias y sin tope de precio.»

> «el valor de 2.100 millones de COP se puede decir que es valido [...] es posible ampliar ese rango»

Owner's answer: `PositiveBigIntegerField` as the real ceiling, accepted.

**S3 — Name normalization and uniqueness over the normalized name.**

> «tambien hay que hacer que los nombres de las membresias se almacenen con cada palabra con inicial mayúscula y sin espacios al inicio o final.»

> «hay que colapsar espacios internos dobles.»

> «La comparación de unicidad usa el nombre normalizado.»

Consequence accepted by the owner: the rule is strict capital case, so `VIP` is stored as `Vip`.

**S4 — Disabling does not touch the members who already have it (owner decision, 2026-12-09).**

> «Se puede desactivar una membresía incluso si hay miembros que la tienen vigente, al hacer esto solo la inhabilita para ser asignada a otros socios desde que se desactiva.»

**S5 — The status can always be changed, even when disabled.**

> «Se puede cambiar el estado de la membresía incluso si esta está desactivada.»

**S6 — The data can be edited; the assignment copies what was charged.**

> «Los datos de la membresias pueden ser editadas.»

> «La asignación copia duración y precio al momento de asignar en otra tabla.»

The assignment also copies the plan's name and id.

**S7 — Hard delete only if never assigned.**

> «borrado duro solo si nunca se asignó.»

It is an admin action; if the plan already has assignments, it is rejected with a message in Spanish. Deleting loses the audit trail of that plan (accepted by the owner).

**S8 — What reception sees in the listing and in the assignment selector.**

> «Ve también las deshabilitadas, Y en el selector de asignación: solo habilitadas.»

Listing sorted alphabetically by name, with the enabled flag as a column, no pagination and no search box (defaults accepted by the owner).

**S9 — Vocabulary: two concepts that do not mix.**

The plan is **habilitada / deshabilitada** (field `is_enabled`, never «vigente»). «Vigente» stays
reserved for the calculated state of a member's membership (activa / por vencer / vencida),
which belongs to the next slice. No status flag is added to `Member`, per S26 of
`odd/tasks/socios.md`.

**S10 — The permissions matrix is amended.**

`docs/roles-permisos.md` today says «Membresías | Admin: CRUD | Recepción: CRUD | Profesor: —»; it becomes
«Admin: CRUD | Recepción: lectura | Profesor: —». Without this amendment the fail-closed contract
(`read_roles`/`write_roles`) and the document contradict each other.

**S11 — The plan is not the source of truth of what was charged.**

The `membership_id` stored in the assignment is only a link for grouping and reporting; name,
duration and price are read from the copy made at assignment time. A payment never reads the price from the catalog.

**S12 — No renewal in this version.**

> «En esta versión no pienso incluir renovación, asi que si un usario va a renovar su membresia la recepción solo puede asignar las membresias vigentes.»

## Tasks

| ID | Specs | Task | Commit |
| --- | --- | --- | --- |
| T1 | S2, S3 | RED then GREEN: the plan model with `name` unique over the normalized value (trim, internal double spaces collapsed, capital case, `VIP` → `Vip`), `duration_days` 1..365, `price_cop` ≥ 0 in `PositiveBigIntegerField`, `description` optional ≤ 500, `is_enabled` defaulting to enabled and `AuditableModel` audit, with its migration. PRESERVE: no existing table changes and `Member` is untouched | e713a8a |
| T2 | S1, S2, S3, S4, S5, S6, S8, S9 | API under the matrix: writes admin-only, reading also for reception, Spanish validation messages for a duplicate name (backed by the unique index, not only the serializer), duration and price out of range, and editing and enabling/disabling allowed at any time, and renaming re-normalizing the name and re-checking uniqueness against the already stored ones. Uniform 404 for the teacher and 403 only for CSRF, like the rest | aa96a87 |
| T3 | S7 | Restricted hard delete: rejected with a Spanish message when the plan already has assignments and allowed when it was never assigned | edd8d0b |
| T4 | S10 | Amendment of the Membresías row in `docs/roles-permisos.md` | b1ba29f |
| T5 | all | PRESERVE: `manage.py test` and `ruff check .` from `backend/`, and `pnpm lint` + `pnpm test` from `frontend/` if the slice touched the frontend (it should not) | b1ba29f (evidence in L8) |

## Out of this slice

- Assigning a membership to a member: who assigns, start and expiry dates, and the table that copies name, duration and price next to the `membership_id`.
- Calculated states (activa / por vencer / vencida) and the «por vencer» threshold, which no document defines yet.
- One active membership per member, or the full assignment history.
- The deactivation block for a member with an active membership, which S13 of `odd/tasks/socios.md` delegates to #6.
- The membership state in the members listing and the «sin membresía vigente» badge.
- Renewal, and all of #7 (payments, debts, defaulters).
- The memberships screens: the `/memberships` route is reserved and the placeholder exists, but the artboard ratified in `design/system.md` is still missing before implementing UI.

## Log

**L1** — Owner request (2026-12-09): «Empecemos por la creación y edición de membresías:» with these rules: only the admin creates and edits; fields name (unique), duration in days, optional description, a price that accepts zero and never negatives, status defaulting to active and the `AuditableModel` audit fields; «Se puede desactivar una membresía incluso si hay miembros que la tienen vigente» without affecting those members; the data «pueden ser editadas»; and the status can be changed «incluso si esta está desactivada».

**L2** — Owner answers to the first round of inconsistencies (2026-12-09): «Solo el admin crea y edita, recepción puede ver las que estan creadas»; «La asignación copia duración y precio al momento de asignar en otra tabla»; uniqueness also among the disabled ones and the name stored in capital case without leading or trailing spaces; no renewal in this version; reception cannot deactivate; duration greater than zero; price in COP without decimals.

**L3** — Second round (2026-12-09): the name is also copied to the assignment and the id is stored; internal double spaces are collapsed and uniqueness is compared over the normalized name; 255 for the name, multiline description, 365 days maximum duration and no price cap; hard delete only if never assigned; reception sees the disabled ones too and the selector only offers the enabled ones.

**L4** — Decision closure (2026-12-09): strict capital case even though `VIP` becomes `Vip`; 500-character description; `PositiveBigIntegerField` as the price ceiling; accepted the alphabetical-order defaults without pagination or search, the Spanish duplicate error backed by the unique index, and the amendment to the roles matrix. The owner also asked to leave written that the `membership_id` «es solo un vínculo para agrupar y reportar, nunca fuente de verdad de lo que se cobró».

**L5** — Owner request (2026-12-09): «Empieza por actualizar la issue con las decisiones tomadas y luego arma el spec.» Issue #6 was updated with the same record of decisions.

**L6** — Delivery record (2026-12-11): T1 is completed and committed as `e713a8a` (the plan model with the normalized name behind a unique index and its migration); T4 is completed and committed as `b1ba29f` (the Membresías row of `docs/roles-permisos.md` now says Admin: CRUD | Recepción: lectura | Profesor: —). Slice boundary: with T1 and T4 in place the branch already reached 413 authored changed lines across 3 commits since `origin/main`, past the ~400-line slice, so the delivery shape has to be chosen at publish time.

**L7** — Delivery record (2026-12-11): T2 is completed and committed as `aa96a87` (the catalog API under the matrix: admin writes, reception reads, the Spanish duplicate message, the duration and price ranges, and renaming re-normalized); T3 is the working unit of this record (the restricted hard delete). The native review of T2 approved under lineage `review-bde048ec24a2df39` with five non-blocking advisory findings:

- **R3-1** (review-reliability): the write reported every integrity failure as a duplicate name — closed by this unit.
- **R3-2** (review-reliability): nothing asserted that an absent or blank name is rejected in Spanish with nothing persisted — closed by this unit.
- **R3-3** (review-reliability, `backend/apps/memberships/views.py:31-33`): «DELETE is excluded from http_method_names pending T3, but no test pins the observable result (an admin DELETE should answer the framework's 405, not 404 or a silent success)» — closed by this unit: DELETE exists and `test_delete.py` pins the observable behaviour.
- **R4-misattributed-integrity** (review-resilience): a NOT NULL or any other constraint failure still came back labelled as a duplicate name — closed by this unit.
- **R4-rename-skip-on-partial-update** (review-resilience, `backend/apps/memberships/serializers.py:44-48`): «if a PATCH omits 'name' entirely, attrs.get('name') is None and no duplicate check runs, but the unique index still guards persistence via `_save`'s IntegrityError net» and «no production gap is reachable» — left open, not addressed by this slice, as accepted-by-analysis: no code change is planned.

What the closures changed: the duplicate message is now reserved for a real collision on the normalised name, every other integrity failure is re-raised as itself, the required name has its own assertion, and the delete route has its own permission and CSRF cases. Deferred requirement for the assignment slice: "S7's guard — a plan with assignments cannot be hard-deleted — becomes enforceable only once the assignment table exists; until then DELETE has nothing to check, and the next slice MUST add the rejection with its Spanish message."

**L8** — Delivery record (2026-12-11): T3 is completed and committed as `edd8d0b` (the admin-only hard delete of a plan; S7's rejection of a plan that already has assignments is not implemented because the assignment table does not exist yet — see the deferred requirement in L7). The native review of T3 approved under lineage `review-29538868c0914e08`, authority burned, with one non-blocking advisory finding:

- **R3-integrity-name-collision-overlap** (review-reliability, `backend/apps/memberships/serializers.py:100-105`, SUGGESTION): «If a write produces a non-name IntegrityError while the attempted name coincidentally matches a row already in the table, the failure is still mislabelled as a duplicate name; the guard cannot distinguish which constraint fired. Reachable only when the serializer check is bypassed or race-conditioned, so no realistic-_candidate regression is provable.» Accepted-by-analysis: no code change is planned.

T5 verification evidence for the whole slice, run from `backend/`: `.venv/Scripts/python manage.py test` → "Ran 276 tests ... OK"; `.venv/Scripts/python -m ruff check .` → "All checks passed!"; `.venv/Scripts/python manage.py makemigrations --check --dry-run` → "No changes detected". `frontend/` was not touched by this slice, so the frontend checks (`pnpm lint`, `pnpm test`) do not apply.

Slice totals: 5 commits and 1157 authored changed lines since `origin/main`, past the ~400-line slice, so the delivery shape is chosen at publish time; that decision belongs to the owner.

Still outside this slice: assignment to members, the calculated states, renewal and the memberships UI, as the "Out of this slice" section lists, plus S7's deferred guard.

**L9** — Verification record (2026-12-12): the independent verification of T2 and T3 (the `gentle-ai-verify` pass over this slice) found a real defect that reached the client, and this entry records the defect, its cause, the fix and the tests that now pin it. `POST /api/memberships/` with `{"price_cop": 1000.5}` answered `400 {"price_cop": ["A valid biginteger is required."]}`: a sentence in English reaching the SPA, which contradicts S2 (`Precio: COP sin decimales`) and the rule in `backend/AGENTS.md` that business copy is written directly in Spanish. The same happened with `{"price_cop": true}`, with `"ochenta"` and with a numerically enormous string. Cause, observed and not assumed: `price_cop` is the API's only `BigIntegerField` (the only BigInteger field of the whole backend), and DRF 3.18.1 gives `BigIntegerField` its own `invalid` message (`A valid biginteger is required.`) which its `es` catalog does not translate, while `IntegerField` — the class `duration_days` maps to — does have one, which is why that field of the same form already answered in Spanish. The fix lives in `apps/memberships/serializers.py`: `price_cop` pins a Spanish message for the `invalid` key alone, `Introduzca un número entero válido.`, the exact sentence DRF's catalog already produces for `duration_days`, so both fields of the same form read alike; `required`, `null`, `min_value`, `max_value` and `max_string_length` keep coming from the catalog, with no blanket `error_messages` dict shadowing it (`odd/tasks/validaciones-es.md`). Observation while fixing the same report: `max_string_length` turned out to be translated already (`Cadena demasiado larga.`) and a 40-digit numeric string fails as `max_value` (`Asegúrese de que este valor es menor o igual a 9223372036854775807.`), also Spanish, so only `invalid` needed a literal; both are pinned so the English never returns unnoticed. Five new regression tests now pin what the verification proved by hand, all through `/api/memberships/`: (1) a decimal price, a boolean, a non-numeric string and a 1001-digit string are rejected with the Spanish messages above, with no English word in the payload and nothing persisted (`tests/test_serializers.py`, `PriceScalarTests`); (2) a valid CSRF token does not upgrade a role — reception, profesor and an anonymous caller still get the same 404 body for POST, PATCH and DELETE while carrying a token, and nothing changes (`tests/test_permissions.py`, `CsrfTokenDoesNotUpgradeRoleTests`, whose `CsrfTests` neighbour already proves the same token lets the admin write, so the 404 is the role gate and not a CSRF 403); (3) an anonymous caller gets the identical 404 body a missing plan produces for list, detail, POST, PUT and DELETE, with nothing changed (`tests/test_permissions.py`, `AnonymousTests`); (4) forged `id`, `created_by`, `updated_by`, `created_at` and `updated_at` on POST and on PATCH are ignored — the stored actor is the authenticated admin, the forged id never becomes the row's id, and a PATCH keeps the original `created_at`/`created_by` (`tests/test_serializers.py`, both `CreateTests` and `EditTests`); (5) with 20 extra plans, the listing keeps answering a bare JSON array of the whole catalog — 21 rows, disabled plans included, alphabetical — even with `limit`, `offset`, `page`, `page_size` and `ordering` in the query string (`tests/test_listing.py`). Checks, run from `backend/`: `.venv/Scripts/python manage.py test apps.memberships` → "Ran 54 tests ... OK" (the same run before the fix reported the four English failures, the decimal, the boolean and the non-numeric string among them); `.venv/Scripts/python manage.py test` → "Ran 282 tests ... OK"; `.venv/Scripts/python -m ruff check .` → "All checks passed!"; `.venv/Scripts/python manage.py makemigrations --check --dry-run` → "No changes detected". No other field of this app shows the same gap: `duration_days` is an `IntegerField`, already covered by the catalog, and no other field of `apps/memberships/` maps to a DRF field class whose messages the `es` catalog leaves in English.
