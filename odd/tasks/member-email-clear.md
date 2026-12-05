# Feature: member email clearing (issue #71)

`bug` + `fase-1`. Branch `issue/71-member-email-clear`, cut from `dev` at `c3eedc9`.
Scope is the SPA edit screen only: no backend, no schema, no data migration.

## Specs

**S1 — The report (issue #71, verbatim).**
> En la ficha de un socio, **borrar el campo "Correo (opcional)" y guardar no borra nada**: el `PATCH` devuelve 200, el banner dice "Datos guardados." y el correo anterior sigue en la ficha y en la base. Hoy no hay ninguna forma de dejar a un socio sin correo desde la interfaz.
>
> Es peor que un error: la pantalla confirma un cambio que descartó, así que quien da de baja un correo equivocado cree que lo hizo.

Reproduced against real Django with member #9 (CC `2000000001`): `PATCH /api/members/9/` returns 200, banner "Datos guardados.", the card still shows the old email, the base too (`updated_at` does change), and reopening "Editar datos" brings the old value back.

**S2 — Cause.**
`frontend/src/pages/MemberDetail.jsx`, in `save()`:

```js
if (!payload.email.trim()) {
  delete payload.email
}
```

A `PATCH` without the `email` key means "do not touch the email". The same line in `MemberNew.jsx` is correct for creation: a member created without email must not send `''`. Only the edit path is wrong.

**S3 — Expected contract (issue #71, verbatim).**
> - Dejar un socio sin correo desde la ficha: se manda `email: ''` cuando el campo está vacío; la omisión de la clave queda solo para el alta.
> - La ficha muestra "—" en Correo cuando queda vacío (`MemberDetail.jsx:530` ya lo hace).
> - Un correo vacío no participa de la unicidad case-insensitive (S17) ni del advisory de duplicados.
> - **Sin cambio de esquema**: la columna queda como cadena vacía, igual que hoy se guarda al crear un socio sin correo.
> - Si el borrado no se pudo hacer, la pantalla no puede decir "Datos guardados.".

The backend already accepts the blank: `MemberSerializer().fields['email']` is `allow_blank=True, required=False`, and `MemberSerializer(instance=m, data={'email': ''}, partial=True).is_valid()` is `True` with `validated_data['email'] == ''`. A field holding only whitespace counts as empty.

**S4 — Tests (issue #71, verbatim).**
> - Borrar el correo guarda `''` y la ficha muestra "—".
> - El `PATCH` incluye la clave `email` vacía (afirmar el cuerpo enviado, no solo el resultado).
> - Regresión: poner un correo válido sigue funcionando; un correo inválido sigue devolviendo 400 con el campo marcado y la base intacta.
> - Alta sin correo: sigue omitiendo la clave y no se rompe.

**S5 — Scope fence.**
Probes stub the API through `page.route`, so "la base intacta" is asserted as the request body and the rendered state, never as a real write. If a claim in S3 about the backend turns out to be false (empty email reaching the uniqueness check or the duplicates advisory), report it as a finding for the parent instead of widening scope into `backend/`.

## Tasks

| ID | Specs | Task | Commit |
|---|---|---|---|
| T1 | S1, S4 | RED: probes in `frontend/tests/members-detail.spec.js` asserting the `PATCH` body carries `email: ''` when the field is emptied, the card then shows "—", plus the invalid-email 400 regression; and in `frontend/tests/members-new.spec.js` asserting the create `POST` still omits the `email` key | `test(members): pin the email contract of the edit and create screens (#71)` |
| T2 | S2, S3 | GREEN: drop the `delete payload.email` from `MemberDetail.save()` only; keep `MemberNew`'s omission | `fix(members): clear the member email when the field is emptied (#71)` |
| T3 | S4, S5 | PRESERVE and full check: `pnpm lint` and `pnpm test` from `frontend/`; report each probe that exercises the touched screens | same as T2 |

## Log

**L1** — Original request, verbatim: «Dejalo como está y empieza por #71». Authoritative requirement source: GitHub issue #71.

**L2** — Facts established before the first write (2026-12-05 session, verified in the browser and against real Django): `email` is the only one of the 11 edit fields silently dropped when emptied; every other emptied field sends `""` and gets a 400 with the Spanish message; the card re-sends all 11 fields on each `PATCH` (`payload = { ...form }`), which is why the fix belongs to the edit path only. Evidence: `.playwright-cli/probe/screens/empty-fields/` (git-ignored).

**L3** — Outcome (2026-12-05). T1 RED, from `frontend/`: `pnpm exec playwright test tests/members-detail.spec.js tests/members-new.spec.js --grep email` → `2 failed`, `3 passed`, exit 1, both failures reading an empty received path at `email` in the PATCH body. T2 GREEN, same command: `5 passed`, exit 0. T3: `pnpm lint` exit 0 with no findings; `pnpm test` (`vite build` + all probes) `44 passed`, exit 0, re-run by the parent with the same result. The whitespace-only case needed no extra trimming: the email input already sanitizes whitespace, so sending the field once is enough. Commits `fe7ad27` (this document) and `e525501` (tests plus fix: `frontend/src/pages/MemberDetail.jsx` 3 deletions, 103 insertions across the two probe files). `MemberNew.jsx` untouched. Native `assess` over `c3eedc9..e525501`: risk medium, `reviewDue: false` (`under_budget`), no independent verifier.
