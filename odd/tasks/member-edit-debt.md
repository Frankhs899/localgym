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

## Tasks — unit A

| ID | Specs | Task | Commit |
|---|---|---|---|
| T1 | S1 | RED then GREEN: one local plural helper drives both `N socio(s)` strings; `1 socio` / `N socios` pinned by probes at `count` 1 and 23 | `fix(members): say "1 socio" when the listing counts one (#72)` |
| T2 | S2 | RED then GREEN: `q` is read from the URL on mount and when the URL changes (F5, shared links, back/forward), written only on submit, and an empty or whitespace-only value fires no request | `fix(members): keep the search in the URL and hydrate it (#72)` |
| T3 | S1, S2, S3 | PRESERVE: `pnpm lint` and `pnpm test` from `frontend/`; the existing empty-query, no-matches and failed-request probes keep their verdicts | same as T2 |
| T4 | S4 | RED then GREEN: the single-result line reads `1 socio coincide` and multi-result reads `N socios coinciden`; the paginator keeps no verb | `fix(members): agree the verb with the single-count copy (#72)` |

## Log

**L1** — Original requests, verbatim: «Dejalo como está y empieza por #71»; «No te dije que arranques con 72, haz el merge a dev de PR #73»; «Borralo, vuelve a escribirlo y arranca 72». Authoritative requirement source: GitHub issue #72, whose product decisions the owner closed on 2026-12-05.

**L2** — Unit order A → C → B was chosen by the owner so C rebases on a stable `MemberDetail.jsx`. #71 is already delivered to `dev` as merge commit `3e258b2` (PR #73, issue closed), so this unit branches from that commit and nothing of #71 shows up in its diff.

**L3** — Facts the probes must respect (issue and prior sessions): the listing already guards an empty or whitespace-only query (`S20/R13`) by showing the type-to-search state and fetching nothing; the row collapses to a labelled card on a phone; the failed-request probe expects the error to be visible instead of an empty listing; roles `profesor`/`recepción` see no write affordances.

**L4** — Outcome (2026-12-05).T1 RED: `pnpm exec playwright test tests/members.spec.js -g "the listing says"` → `1 failed / 1 passed` (`S1 · the listing says "1 socio" when a single member matches`). T2 RED: `-g "q in the URL|empty q|whitespace-only q|typing leaves|back and forward"` → `4 failed / 2 passed` (hydration `toHaveValue` empty, whitespace `q` empty, submit not writing the URL, back/forward with no rows). Both GREEN afterwards. Two implementation attempts were rejected and replaced: the first hydrated from an effect and `pnpm lint` refused it (`react-hooks/set-state-in-effect`), the second produced a duplicate `?q=perez` request on Enter; the final URL-keyed derived state fixes both. `pnpm test`: `51 passed`; the parent re-ran it: `51 passed (12.9s)`. Commits `30d3e32` (this document) and `937d67b` (source plus probes). Deviation from the task table: T1 and T2 landed in one commit because their probes share the file and a test-only intermediate commit would not build; the table's two messages collapse into `fix(members): pluralize the count and hydrate the search from the URL (#72)`. Native `assess` over `3e258b2..937d67b`: risk medium, `reviewDue: false` (`under_budget`), no independent verifier.

**L5** — Owner decision after the headed verification, verbatim: «Arreglar el verbo y después el PR». The finding that triggered it: the listing rendered `1 socio coinciden`, reported by the verifier and confirmed in `.playwright-cli/probe/screens/unit-a/01-un-socio.png`. S4 records the resulting copy contract and reopens only T4.
