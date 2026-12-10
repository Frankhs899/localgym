# Feature: member edit debt (issue #72)

Three units from the manual browser pass over `/members`, `/members/new` and the
member card. Findings and product decisions are already closed in the issue; what
was missing is execution. Unit A is specified here; B and C get their specs when
their branch opens, and the issue stays the authoritative source meanwhile.

Surfaces are disjoint, so each unit is its own branch from `dev` with its own PR,
merged in sequence: never stacked PRs.

## Specs — unit A (H1 + H2, `frontend/src/pages/Members.jsx`)

**S1 — H1, the pagination says "1 socios" (issue #72, verbatim).**
> **Dónde:** `frontend/src/pages/Members.jsx:397` escribe `{results.count} socios · página {page} de {totalPages}`, y el plural duro aparece también en `:166` (`socios coinciden`).
> **Decisión:** helper local de pluralización (`1 socio` / `N socios`). `:399` ("15 socios por página") no se pluraliza: `PAGE_SIZE` es siempre 15.
> **Aceptación:** con `count = 1` las dos cadenas dicen el singular; con `count = 23`, el plural.

**S2 — H2, `/members?q=...` opened directly does not hydrate the search (issue #72, verbatim).**
> **Dónde:** `Members.jsx:79` inicializa `query` en `''` y nunca lee `searchParams`. La URL se escribe en el `fetch` pero no se lee nunca: F5 borra la búsqueda y los enlaces compartibles abren el estado vacío.
> **Decisión:** la URL lleva `q` **solo al apretar Enter / submit del buscador**, no por tecla. Y una consulta vacía **no dispara request**: se conserva el guard de `S20/R13`, también cuando `q` viene vacío en la URL.
> **Aceptación:** `?q=perez` abre con el campo lleno, una sola request y la tabla pintada; `?q=` vacío no dispara request.

**S3 — Fences for unit A.**
Only `frontend/src/pages/Members.jsx` and its probes move. `PAGE_SIZE` stays 15 and the paginator/card geometry is not redrawn; the read-only listing of invalid rows is a separate follow-up. A whitespace-only `q` in the URL counts as empty: no request, and the field shows what the URL carried. "Once" in S2 means one request for a hydrated boot, never a request per keystroke and never a duplicate from writing the URL back.

**S4 — Verb agreement on the single-result copy (owner decision, 2026-12-05).**
The rendered results line pairs a singular noun with a plural verb after S1 (`1 socio coinciden`). The owner decided to fix it before the PR: with one result the line reads `1 socio coincide`, and with any other count `N socios coinciden`. The paginator keeps S1's shape and carries no verb (`1 socio · página 1 de 1` / `N socios · página …`). One owner decides both inflections; no second ad-hoc conditional.

## Specs — unit C (H4 + H5, `MemberNew.jsx` and `MemberDetail.jsx`)

**S5 — H4, the "required" copy is written by the client (issue #72, verbatim).**
> **Dónde:** `frontend/src/pages/MemberNew.jsx:136-146` filtra los campos vacíos y escribe el literal `'Este dato es obligatorio.'` **sin llamar a la API**; el formulario es `noValidate` (`:245`). Verificado: submit vacío = 9 mensajes en el cliente y cero requests.
>
> Rompe la regla del repo de que **la copia visible la escribe el backend**: hoy hay copy de validación viviendo en React, y si la regla cambia, ese texto se queda atrás sin que nadie lo note.
>
> **Decisión:** matar el pre-chequeo; el submit va siempre a la API y DRF escribe la copia. `noValidate` se queda (la validación nativa del navegador traería el copy del sistema operativo). Antes de implementar, verificar que el catálogo `es` de DRF diga lo mismo que el texto actual; si no coincide, se acepta el texto de DRF.
>
> **Aceptación:** submit vacío = **una** request y los mensajes del backend en los campos correctos.

**S6 — H5, two different endings after a create (issue #72, verbatim).**
> **Dónde:** `MemberNew.jsx:176-190`: con `warnings` (teléfono duplicado) o error de foto se queda en el formulario con un banner; sin nada de eso navega a `/members` con **otro** banner. Dos destinos y dos copias para el mismo hecho.
>
> **Decisión:** siempre a la **ficha del socio recién creado** (`MemberDetail` ya existe). La copia de éxito y el advisory pasan a **un componente compartido**.
>
> **Aceptación:** los tres caminos (sin aviso, con `warnings.phone`, con foto fallida) terminan en la misma pantalla, con la misma copia de éxito y el advisory cuando corresponde.

**S7 — Fences for unit C.**
Only `MemberNew.jsx`, `MemberDetail.jsx`, one new shared component under `frontend/src/components/` and the two probe files move. No backend change: the DRF `es` catalog already owns the copy. `noValidate` stays. The photo lifecycle is untouched. No geometry is redrawn: the banner and the advisory reuse the existing tokens and patterns. The `created` banner that `Members.jsx` still renders becomes unreachable after S6; deleting it is an accepted follow-up, not part of this unit.

## Specs — unit B (H3 + H7, backend validators)

**S8 — H3, `emergency_contact_phone` no se valida (issue #72, verbatim).**
> **Dónde:** no es un olvido de una capa, son tres salteadas de forma consistente:
>
> - `backend/apps/members/serializers.py` tiene `validate_phone` y **no** tiene `validate_emergency_contact_phone`.
> - `backend/apps/members/models.py:137` y `:149` normalizan **solo** `phone`.
> - `models.py:162-163` valida **solo** `phone` en `clean()`.
>
> Verificado: `PATCH` con `"no-es-un-telefono"` devuelve 200 y se guarda.
>
> **Decisión:** regla **idéntica al teléfono del socio** (`normalize_phone_number` + `PHONE_PATTERN`), con su mensaje literal en español. **Sin advisory de duplicados**: dos socios pueden compartir contacto de emergencia. La regla va también en `clean()`, que es el camino del admin de Django.
>
> **Filas viejas — decisión: no tocar los datos, y aceptar el costo.** Sin backfill ni migración: la basura guardada no dice qué quiso decir la persona y reescribirla es una decisión de negocio sobre datos del gimnasio, irreversible.
>
> Consecuencia real, **medida en el navegador** (corrige una lectura anterior de este issue): la ficha reenvía **los 11 campos en cada `PATCH`**, no solo el que se modifica (`MemberDetail.jsx`, `payload = { ...form }`). Con la validación puesta, un socio cuyo `emergency_contact_phone` viejo sea inválido **queda bloqueado en la ficha hasta corregir ese campo**: el 400 aparece junto al campo y la corrección se hace en el momento. El admin de Django se comporta igual, por `clean()`.
>
> Alcance medido en la base local (`dev` @ `c3eedc9`): **4 socios** — ids 1 a 4, documentos `345678`, `123456`, `1023456`. Ninguno de los 30 socios de prueba, ninguno real.
>
> **Aceptado a conciencia (opción a):** 4 filas de prueba y el mensaje dice exactamente qué corregir. No se agrega lógica condicional para "validar solo si el valor cambió".
>
> **Aceptación:** POST/PATCH con cada forma inválida devuelven 400 con el mensaje exacto y **no dejan nada guardado**; la forma válida se guarda normalizada; los límites de la regla están cubiertos. Un socio con el campo en basura responde 400 **nombrando ese campo** (no un error genérico) y no pierde ningún otro dato de la edición.

**S9 — H7, vaciar la fecha de nacimiento dice "formato erróneo" (issue #72, verbatim).**
> **Dónde:** `backend/apps/members/serializers.py`: `birth_date` es un campo del modelo y DRF lo parsea con `DateField`; una cadena vacía no parsea y cae en el error `invalid`.
>
> **Qué se ve:** vaciar el campo y guardar devuelve 400 con **"Fecha con formato erróneo. Use uno de los siguientes formatos en su lugar: YYYY-MM-DD."**, cuando el resto de los campos obligatorios vacíos dicen "Este campo no puede estar en blanco.". Un campo vacío no tiene formato erróneo.
>
> **No es pérdida de datos** (el 400 no guarda nada): es copy que culpa a la persona por el formato cuando el dato simplemente falta.
>
> **Decisión:** un valor vacío debe responder con el mensaje de obligatorio; el de formato erróneo queda para un valor presente que no parsea (`31/02/1990`).
>
> **Aceptación:** `birth_date: ""` devuelve 400 con el mensaje de obligatorio; `birth_date: "no-es-fecha"` sigue devolviendo el de formato; ninguno guarda nada.

**S10 — Fences for unit B.** Only `backend/apps/members/models.py`, `backend/apps/members/serializers.py` and the backend member tests move. The line numbers S8 and S9 quote come from `c3eedc9` and may have shifted: locate the code by symbol, never by line. No migration, no backfill and no data rewrite: the four stored rows stay exactly as they are. `phone` keeps both its rule and its duplicate advisory; H3 adds nothing to the duplicate path, and the two phones stay independent fields. Both messages are literals the repo already produces: the emergency-phone rule reuses the message `validate_phone` already returns, and a missing `birth_date` reuses the blank message the other required fields already render (`Este campo no puede estar en blanco.`). No new copy is invented and no message is translated. The frontend, the design system and the SPA serving are untouched. H7 changes only the wording for a missing value: a present but unparseable date keeps the format message, so `DateField` keeps owning format.

**S11 — R3-1, un `save()` que no toca el teléfono de emergencia no lo reescribe (decisión del owner, 2026-12-07).**
> **Dónde:** `Member.save()` normalizaba `emergency_contact_phone` en cada escritura, así que cambiar otro campo de una fila vieja con basura guardada reescribía ese valor (por ejemplo a `''`) y la operación respondía éxito.
>
> **Decisión:** normalizar solo cuando el socio es nuevo o el valor de la instancia difiere del que hay en la base; si es idéntico al guardado, dejarlo exactamente como está. La validación de formato sigue en el serializer y en `clean()`, sin cambiar el advisory de duplicados. Quedan fuera `document_number` y `phone`, cuya normalización incondicional es preexistente.
>
> **Aceptación:** una fila plantada con `'no-es-un-telefono'` mediante `.update()` conserva ese valor exacto tras un `.save()` de otro campo y tras un `PATCH` de otro campo, sin error y con el campo editado aplicado; un alta y un `PATCH` que sí escriben `'+57 (300) 987-6543'` guardan `3009876543`. Sin backfill: rigen «Filas viejas — decisión: no tocar los datos, y aceptar el costo.» y la frase de S10 «the four stored rows stay exactly as they are».

**S12 — R3-2, una fecha de nacimiento con solo espacios dice «Este campo no puede estar en blanco.» (decisión del owner, 2026-12-07).**
> **Dónde:** `BlankAsRequiredDateField.to_internal_value` solo comparaba `data == ''`, de modo que `' '` caía en `DateField` y respondía el mensaje de formato.
>
> **Decisión:** cualquier cadena vacía o con solo espacios responde el mensaje de obligatorio «Este campo no puede estar en blanco.», el literal ya usado en S9/S10; un valor presente que no parsea mantiene «Fecha con formato erróneo. Use uno de los siguientes formatos en su lugar: YYYY-MM-DD.». El único consumidor del campo es `birth_date`, que sigue siendo `DateField`.
>
> **Aceptación:** `POST /api/members/` y el `PATCH` con `birth_date: ' '` responden 400 con `{'birth_date': ['Este campo no puede estar en blanco.']}` y no guardan nada; `''`, `31/02/1990`, `no-es-fecha` y una fecha válida conservan su veredicto actual.

**S13 — L13, `save()` tampoco reescribe `document_number` ni `phone` que el llamador no toca (decisión del owner, 2026-12-09).**

> **Deuda registrada en L13:** «`document_number` y `phone` siguen normalizándose sin comparar con el valor guardado, con la misma latencia de reescritura que tenía R3-1 antes de este cambio.»
>
> **Decisión:** aplicar a esos dos campos la misma regla que S11 fijó para el teléfono de emergencia: normalizar solo cuando el socio es nuevo o el valor de la instancia difiere del guardado; si es idéntico al guardado, dejarlo exactamente como está. `clean()` no cambia, no hay backfill, y la validación de formato sigue viviendo en el serializer y en `clean()`.

## Tasks — unit A

| ID | Specs | Task | Commit |
|---|---|---|---|
| T1 | S1 | RED then GREEN: one local plural helper drives both `N socio(s)` strings; `1 socio` / `N socios` pinned by probes at `count` 1 and 23 | `fix(members): say "1 socio" when the listing counts one (#72)` |
| T2 | S2 | RED then GREEN: `q` is read from the URL on mount and when the URL changes (F5, shared links, back/forward), written only on submit, and an empty or whitespace-only value fires no request | `fix(members): keep the search in the URL and hydrate it (#72)` |
| T3 | S1, S2, S3 | PRESERVE: `pnpm lint` and `pnpm test` from `frontend/`; the existing empty-query, no-matches and failed-request probes keep their verdicts | same as T2 |
| T4 | S4 | RED then GREEN: the single-result line reads `1 socio coincide` and multi-result reads `N socios coinciden`; the paginator keeps no verb | `fix(members): agree the verb with the single-count copy (#72)` |

## Tasks — unit C

| ID | Specs | Task | Commit |
|---|---|---|---|
| T5 | S5 | RED then GREEN: the empty submit sends one request and renders the backend's per-field messages; the client-side literal disappears | `fix(members): let the backend write the required-field copy (#72)` |
| T6 | S6 | RED then GREEN: all three create endings land on the new member's card with the same success copy, plus the advisory when the phone was duplicated | `fix(members): land every create on the new member's card (#72)` |
| T7 | S5, S6, S7 | PRESERVE: `pnpm lint` and `pnpm test` from `frontend/`; the existing create, detail, role and design probes keep their verdicts | same as T6 |

## Tasks — unit B

| ID | Specs | Task | Commit |
|---|---|---|---|
| T8 | S8 | RED then GREEN: `validate_emergency_contact_phone` mirrors `validate_phone`, `clean()` enforces the same rule on the Django admin path, and `models.py` normalizes the emergency phone wherever it normalizes `phone`; every invalid shape answers 400 naming `emergency_contact_phone` and saves nothing | `fix(members): validate the emergency contact phone like the member phone (#72)` |
| T9 | S9 | RED then GREEN: an empty `birth_date` answers the blank message while `31/02/1990` and `no-es-fecha` keep the format message, and neither saves | `fix(members): answer a missing birth date with the required copy (#72)` |
| T10 | S8, S9, S10 | PRESERVE: the backend suite and `ruff` from `backend/`; the existing member model, serializer and API tests keep their verdicts | same as T9 |
| T11 | S11, S12 | RED then GREEN: una fila vieja conserva el teléfono de emergencia exacto tras `.save()` y `PATCH` de otro campo; `' '` en `birth_date` da el mensaje de blanco en POST y PATCH. PRESERVE: alta y PATCH que sí escriben el teléfono lo normalizan; `''`, los formatos inválidos y una fecha válida mantienen su veredicto | same as T10 |
| T12 | S13 | RED then GREEN: una fila con `document_number` y `phone` guardados sin normalizar conserva ambos byte a byte tras un `.save()` que solo cambia otro campo. PRESERVE: el alta los normaliza; un cambio real de cualquiera de los dos lo normaliza; la unicidad de `(document_type, document_number)` y los mensajes de `clean()`/serializer no cambian | `issue/72-l13-normalization`, one commit |

## Log

**L1** — Original requests, verbatim: «Dejalo como está y empieza por #71»; «No te dije que arranques con 72, haz el merge a dev de PR #73»; «Borralo, vuelve a escribirlo y arranca 72». Authoritative requirement source: GitHub issue #72, whose product decisions the owner closed on 2026-12-05.

**L2** — Unit order A → C → B was chosen by the owner so C rebases on a stable `MemberDetail.jsx`. #71 is already delivered to `dev` as merge commit `3e258b2` (PR #73, issue closed), so this unit branches from that commit and nothing of #71 shows up in its diff.

**L3** — Facts the probes must respect (issue and prior sessions): the listing already guards an empty or whitespace-only query (`S20/R13`) by showing the type-to-search state and fetching nothing; the row collapses to a labelled card on a phone; the failed-request probe expects the error to be visible instead of an empty listing; roles `profesor`/`recepción` see no write affordances.

**L4** — Outcome (2026-12-05). T1 RED: `pnpm exec playwright test tests/members.spec.js -g "the listing says"` → `1 failed / 1 passed` (`S1 · the listing says "1 socio" when a single member matches`). T2 RED: `-g "q in the URL|empty q|whitespace-only q|typing leaves|back and forward"` → `4 failed / 2 passed` (hydration `toHaveValue` empty, whitespace `q` empty, submit not writing the URL, back/forward with no rows). Both GREEN afterwards. Two implementation attempts were rejected and replaced: the first hydrated from an effect and `pnpm lint` refused it (`react-hooks/set-state-in-effect`), the second produced a duplicate `?q=perez` request on Enter; the final URL-keyed derived state fixes both. `pnpm test`: `51 passed`; the parent re-ran it: `51 passed (12.9s)`. Commits `30d3e32` (this document) and `937d67b` (source plus probes). Deviation from the task table: T1 and T2 landed in one commit because their probes share the file and a test-only intermediate commit would not build; the table's two messages collapse into `fix(members): pluralize the count and hydrate the search from the URL (#72)`. Native `assess` over `3e258b2..937d67b`: risk medium, `reviewDue: false` (`under_budget`), no independent verifier.

**L5** — Owner decision after the headed verification, verbatim: «Arreglar el verbo y después el PR». The finding that triggered it: the listing rendered `1 socio coinciden`, reported by the verifier and confirmed in `.playwright-cli/probe/screens/unit-a/01-un-socio.png`. S4 records the resulting copy contract and reopens only T4.

**L6** — Owner instruction (2026-12-05), verbatim: «haz el merge de #74 y arranca con C, tambien delega el verify con el servidor y las credenciales preparados por ti en el navegador para comprobar que los cambios cumplen con lo requerido.». PR #74 merged into dev as **047152e**; the push CI on that merge commit is green (backend ruff + Django tests 1m7s, frontend 51 probes). Unit C branches from it.

**L7** — Owner decision, verbatim: «Alinear el stub primero y después PR». The S5 probe stub now returns the copy the serializer really produces for an empty form (`Este campo no puede estar en blanco.` on the eight text fields, the date-format message on `birth_date`), confirmed against `MemberSerializer(data={...empty...}).errors`. Test-fidelity only: no RED, the probe passed before and after, and the suite stays at 54 passed.

**L8** — Unit C delivered (2026-12-05). Owner instruction, verbatim: «mergea #75 y continuamos con B la proxima sesion». PR #75 merged into `dev` as **c1a916f**; the PR CI was green (backend 1m9s, frontend 53s, run 47583639658). Unit A is already on `dev` (`047152e`). **Remaining for #72: unit B (H3 + H7)** on `backend/apps/members/{models,serializers}.py` plus backend tests, branch cut from the tip of `dev`; the owner decided it opens next session. Follow-ups still open by decision: the now-unreachable `created` banner in `frontend/src/pages/Members.jsx` and the per-keystroke request in the listing.

**L9** — Owner instruction (2026-12-05), verbatim: «con la unidad B de #72». Unit B opens branch `issue/72-unit-b` from the tip of `dev` (`a478132`, which already carries units A and C and the repairs to this document) and is the last unit standing between #72 and its closing comment. Technical note for the writer, not a new requirement: DRF parses `birth_date` at field level, so a `validate_birth_date` method never runs for an empty string — the blank copy has to come from the field.

**L10** — Unit B delivered (2026-12-05). T8 and T9 landed in one commit, `4eee5e2`, because their probes share one file (same reason as L4); the two messages of the task table collapse into `fix(members): validate the emergency contact phone and answer a missing birth date (#72)`. PR #76 is open against `dev`.

RED, before any source edit: `.venv/Scripts/python manage.py test apps.members.tests.test_unit_b_probes` → 13 tests, `FAILED (failures=21)` (`201 != 400` on the bad-phone POST, `200 != 400` on the PATCH, `ValidationError not raised` in `clean()`, and the format message where the blank one belongs).

GREEN took three attempts, each with its observed cause: the legacy probe patched only two fields, so a partial `PATCH` never submits the stored bad value (the card sends all eleven); `clean()` skipped the format error when a word normalized to empty; and the pre-normalization presence check then produced a spurious non-field error next to the field-keyed one. Final GREEN: 13 tests `OK`.

PRESERVE: `manage.py test` → `Ran 207 tests in 76.001s`, `OK`; `ruff check .` first run `1 I001` in the new probe module, fixed, then `All checks passed!`. The parent re-ran the focused module (`13 test(s)`, `OK`) and ruff (`All checks passed!`) as the spot check, and native `assess` over `a478132..4eee5e2` returned risk medium with `reviewDue: false` (`under_budget`), so no native review and no independent verifier ran.

What the unit reused instead of inventing: the phone error is `PHONE_FORMAT_MESSAGE`, the same literal `validate_phone` returns; the date error is DRF own blank message (`serializers.CharField.default_error_messages["blank"]`), so the `es` catalog keeps writing that copy. Two consequences are recorded in S8 and worth a reviewer look: the four legacy rows (ids 1 to 4) stay blocked until corrected, and the emergency phone gets no duplicate advisory. Still open for #72 after this unit: merging PR #76 and posting the delivery comment.

**L11** — Native review of unit B (2026-12-05). Receipt-driven development asked for a review of this candidate. The first `inspect` offered a base-diff from `bad3f4cd` (88 paths, the whole repository) and `start` died in preflight with `lens_context_budget_exceeded`, creating no authority; the candidate was re-cut against the branch point `a478132` (4 paths, 377 lines) and `start` created lineage `review-86003ca39284f674` (medium tier, `review-risk` + `review-reliability`, correction budget 189). The first two group captures admitted nothing: `nan/glm5.3-flash` spent its whole 43,829 and 43,667-token output ceilings on reasoning and returned no text. After the owner lowered the model reasoning level, `review-risk` was admitted on the next group run and `review-reliability` was refused at admission (`reviewer payload contains multiple JSON objects`; payload preserved at `.git/gentle-ai/rejected-results/review-86003ca39284f674/review-reliability-1-6a039d15000f.json`); STATUS reoffered only that slot and the single recapture closed the lineage **approved**, authority burned (`burn_evidence: gentle-ai.review-acknowledged/v1`). No correction transition was offered.

Four advisory findings came back, all non-blocking and reported here as their reviewers wrote them: **R1-1** (risk, `serializers.py:68-69`, WARNING): «The new BlankAsRequiredDateField deliberately rejects an empty string, but to_internal_value still treats other falsy shapes like None by delegating to DateField (which yield the required message); behavior is consistent, no exploit path found.». **R1-2** (risk, `models.py:156-181`, WARNING): «clean() now normalizes emergency_contact_phone in place during validation; for legacy rows with garbage the admin/save path surfaces a field-keyed error rather than silently rewriting data, matching the documented decision to never rewrite stored rows; no data-loss path identified.». **R3-1** (reliability, `models.py:137-141`, SUGGESTION): «save() now normalizes emergency_contact_phone with no format check, so a direct .save() on a row whose stored emergency phone normalizes to empty rewrites that stored value while reporting success; the admin path is protected by clean() but any code path calling save() directly (fixtures, scripts, admin inlines bypassing full_clean) gets silent rewriting ineligible by the S10 fence that stored rows are never rewritten.». **R3-2** (reliability, `serializers.py:47-52`, SUGGESTION): «BlankAsRequiredDateField.to_internal_value only special-cases data == '', so a whitespace-only birth_date (e.g. a form submitting ' ') still falls through to the format message instead of the blank copy. Realistic if the SPA ever sends a trimmed-empty string; the spec acceptance only names '', so this is a boundary note, not a violation.».

R3-1 and R3-2 are open follow-up decisions, not blockers: the S10 fence forbids silent rewrites of stored rows, and the blank/format split is only pinned for the empty string the issue names.
**L12** — Issue #72 closed (2026-12-05). Owner instruction, verbatim: «mergea #76 y el comentario de entrega para cerrar #72, la proxima sesión veremos los follow-up». PR #76 was merged into `dev` as **678de9e**; the delivery comment was posted and the issue closed, listing the three units with their PRs and commits, the accepted consequence for the four legacy rows and the open follow-ups. Units A and C are already on `dev` (`047152e`, `c1a916f`). Remaining work, decided for the next session: the unreachable `created` banner in `frontend/src/pages/Members.jsx`, the per-keystroke request in the listing, R3-1 (a direct `save()` normalizes the emergency phone without a format check) and R3-2 (a whitespace-only `birth_date` still answers the format message). None of them reopens the review of this candidate.

**L13** — Decisión del owner (2026-12-07): arreglar R3-1 y R3-2 ahora, sin reabrir la revisión de la unidad B ni tocar los datos guardados. S11: `save()` consulta el valor guardado y solo normaliza el teléfono de emergencia cuando el socio es nuevo o el valor cambia; `clean()` y los otros dos campos normalizados quedan igual. S12: `BlankAsRequiredDateField` trata cualquier cadena en blanco como ausente, con el mensaje que DRF ya escribía para `''`.

RED, antes de tocar el código: `.venv/Scripts/python manage.py test apps.members.tests.test_unit_b_probes` → `Ran 20 tests in 7.829s`, `FAILED (failures=5)`; tres fallos de fecha con espacios (dos de POST y uno de PATCH, con el mensaje de formato donde debía estar el de blanco) y dos de reescritura (modelo y API, `'' != 'no-es-un-telefono'`). GREEN: el mismo comando → `Ran 20 tests in 7.783s`, `OK`; el único ajuste fue excluir `updated_by` del snapshot del probe de API, porque ese campo sí cambia por auditoría, sin modificar ninguna expectativa previa.

PRESERVE: los probes preexistentes de alta y PATCH que normalizan, de `''`, de fechas inválidas y de fecha válida siguen pasando; `.venv/Scripts/python manage.py test` → `Ran 214 tests in 80.336s`, `OK`; `.venv/Scripts/python -m ruff check .` → `All checks passed!`. Riesgo reportado y dejado fuera de alcance: `document_number` y `phone` siguen normalizándose sin comparar con el valor guardado, con la misma latencia de reescritura que tenía R3-1 antes de este cambio.

**L14** — Pedido del owner (2026-12-09): «Arranquemos por los pendientes», respondiendo a la lista de pendientes del cierre anterior. El primer ítem con trabajo de código es la deuda que L13 dejó registrada: «`document_number` y `phone` siguen normalizándose sin comparar con el valor guardado, con la misma latencia de reescritura que tenía R3-1 antes de este cambio». Alcance: extender el patrón de S11 a esos dos campos, sin tocar `clean()`, sin backfill y sin cambios de copia.
