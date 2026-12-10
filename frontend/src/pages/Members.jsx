import { useEffect, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router'
import { api } from '../api.js'
import { useAuth } from '../auth-context.js'
import PageShell from '../components/PageShell.jsx'
import StateBadge from '../components/StateBadge.jsx'
import { Field } from '../components/Field.jsx'
import { MEMBER_WRITE_ROLES } from '../sections.js'

// T11 · listing only (S1, S20, S24, S27). Search, accent/case folding, ordering
// and the 15-row page size belong to the backend: this screen sends `q` and
// follows the `next`/`previous` URLs in DRF's envelope, and never filters or
// re-matches the rows it receives. A row (and each of its actions) opens the
// member's ficha; the edit and baja controls live on that screen.

const PAGE_SIZE = 15

// One pluralization decision for the two counts a person sees: the results
// line agrees both noun and verb, the paginator uses the noun only (S4).
// The `PAGE_SIZE` line stays plural (S1).
function memberCount(count) {
  const singular = count === 1
  return {
    label: `${count} ${singular ? 'socio' : 'socios'}`,
    results: `${count} ${singular ? 'socio coincide' : 'socios coinciden'}`,
  }
}

function pageNumberOf(url) {
  if (!url) {
    return 1
  }
  try {
    // DRF sends absolute URLs; a relative one is legal too, so resolve both
    // against the app's own origin before reading the page parameter.
    const page = Number(new URL(url, window.location.origin).searchParams.get('page'))
    return Number.isInteger(page) && page > 1 ? page : 1
  } catch {
    return 1
  }
}

// The artboard's mobile card labels come from `data-label` through a CSS
// pseudo-element, so the label is visible to a person without being appended
// to the cell's text (S27 keeps the state cell's text exactly "Activo").
const mobileCell = 'max-[700px]:block max-[700px]:border-0 max-[700px]:p-inset'
const mobileLabel =
  'max-[700px]:before:block max-[700px]:before:mb-tight max-[700px]:before:text-label max-[700px]:before:uppercase max-[700px]:before:tracking-[0.05em] max-[700px]:before:text-muted max-[700px]:before:content-[attr(data-label)]'

function StateBox({ title, children }) {
  return (
    <div className="px-stack pb-group md:px-section">
      <div className="rounded-panel border border-dashed border-line-strong p-section text-center text-text-2">
        <div
          aria-hidden="true"
          className="mx-auto mb-stack grid size-[34px] place-items-center rounded-panel border border-line-strong bg-panel-2 text-text"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.35-4.35" />
          </svg>
        </div>
        <h2 className="mb-tight font-display text-head font-semibold text-text">
          {title}
        </h2>
        <p className="mx-auto max-w-[52ch] text-body">{children}</p>
      </div>
    </div>
  )
}

export default function Members() {
  const { user } = useAuth()
  const readOnly = !MEMBER_WRITE_ROLES.includes(user.role)
  const navigate = useNavigate()
  const { state: locationState } = useLocation()
  const created = locationState?.created
  const [searchParams, setSearchParams] = useSearchParams()
  const urlQuery = searchParams.get('q') ?? ''
  // Typed values and page links are keyed to the URL they belong to: when the
  // URL changes (boot, F5, shared link, back/forward, submit) it wins without a
  // state-setting effect, so a hydrated boot fetches exactly once (S2/S3).
  const [typed, setTyped] = useState(null)
  const query = typed?.urlQuery === urlQuery ? typed.value : urlQuery
  // `null` means "the first page of this query"; a string is a `next`/`previous`
  // URL handed back by the API, never a page number invented by the client.
  const [pageRequest, setPageRequest] = useState(null)
  const pageUrl = pageRequest?.urlQuery === urlQuery ? pageRequest.url : null

  // The term travels with each answer so a late response for an old query can
  // never repaint the current one. `empty` and `loading` are derived, not state
  // set from an effect: no unfiltered request at boot, on whitespace or after
  // clear (S20/R13), and no synchronous render cascade.
  const [request, setRequest] = useState({ term: '', kind: 'empty' })
  const term = query.trim()
  const state = !term
    ? { kind: 'empty' }
    : request.term === term
      ? request
      : { kind: 'loading' }

  useEffect(() => {
    if (!term) {
      return undefined
    }

    let active = true
    const url = pageUrl || `/api/members/?q=${encodeURIComponent(term)}`
    api(url)
      .then(({ data }) => {
        if (active) {
          setRequest({ term, kind: 'results', data, page: pageNumberOf(url) })
        }
      })
      .catch((error) => {
        if (active) {
          setRequest({ term, kind: 'error', message: error.message })
        }
      })
    return () => {
      active = false
    }
  }, [term, pageUrl])

  function edit(event) {
    setTyped({ urlQuery, value: event.target.value })
    setPageRequest(null)
  }

  function clear() {
    setTyped({ urlQuery, value: '' })
    setPageRequest(null)
  }

  function goToPage(url) {
    setPageRequest({ urlQuery, url })
  }

  // Only the search form writes `q`; typing and pagination do not touch the
  // URL. An empty or whitespace-only submit drops `q` and fetches nothing.
  function submit(event) {
    event.preventDefault()
    const submitted = query.trim()
    setPageRequest(null)
    setSearchParams(submitted ? { q: submitted } : {})
  }

  const results = state.kind === 'results' ? state.data : null
  const countCopy = results ? memberCount(results.count) : null
  const page = state.kind === 'results' ? state.page : 1
  const totalPages = results ? Math.ceil(results.count / PAGE_SIZE) : 0

  return (
    <PageShell title="Socios" wide>
      {/* The alta hands the outcome here through navigation state: the detail
          screen is a later unit, so the listing is the visible landing place. */}
      {created && (
        <div
          role="status"
          className="-mt-2 flex items-start gap-inset rounded-control border border-line-strong bg-panel-2 px-inset py-stack text-meta text-text-2"
        >
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            className="mt-px flex-none text-text"
          >
            <path d="M4 12.5l5 5L20 6.5" />
          </svg>
          <span>
            <b className="font-semibold text-text">Socio creado:</b>{' '}
            {created.name}
            {created.document && (
              <>
                {' · '}
                <span className="font-mono tabular-nums">{created.document}</span>
              </>
            )}
          </span>
        </div>
      )}

      {results && (
        <p className="-mt-2 font-mono text-meta text-muted">{countCopy.results}</p>
      )}

      <div className="flex flex-wrap items-start gap-stack border-b border-line bg-bg px-stack py-stack md:px-section">
        <div className="min-w-[240px] max-w-[420px] flex-1 basis-full md:basis-[340px]">
          <form role="search" onSubmit={submit}>
            <Field
              id="members-q"
              label="Buscar socios"
              type="search"
              placeholder="Nombre, apellidos o documento"
              autoComplete="off"
              inputMode="search"
              value={query}
              onChange={edit}
            />
          </form>
          <p className="mt-tight text-meta text-muted max-[700px]:sr-only">
            Ignora acentos y mayúsculas · sin búsqueda no hay resultados
          </p>
        </div>

        {/* S24: profesor reads only; no write affordance at all. The buttons for
            the other roles are the placeholders next units will wire. */}
        {!readOnly && (
          <div className="flex flex-wrap items-center gap-inset md:ml-auto">
            <button
              type="button"
              onClick={() => navigate('/members/new')}
              className="min-h-[36px] rounded-control bg-accent px-inset py-tight text-body font-semibold text-accent-ink transition-colors hover:bg-accent-hover"
            >
              Nuevo socio
            </button>
          </div>
        )}
      </div>

      {readOnly && (
        <p className="mx-stack my-group rounded-control border border-l-[3px] border-line-strong border-l-accent bg-panel px-inset py-stack text-meta text-text-2 md:mx-section">
          <b className="font-semibold text-text">Rol profesor: solo lectura.</b> Podés
          consultar el listado y la ficha.
        </p>
      )}

      {state.kind === 'empty' && (
        <StateBox title="Escribí para buscar">
          La búsqueda vacía no devuelve resultados. Escribí al menos una letra de un
          nombre, apellidos o documento.
        </StateBox>
      )}

      {state.kind === 'loading' && (
        <p role="status" className="px-stack py-group text-meta text-muted md:px-section">
          Buscando…
        </p>
      )}

      {state.kind === 'error' && (
        <div className="px-stack pb-group md:px-section">
          <div className="rounded-panel border border-dashed border-line-strong p-section text-center">
            <p role="alert" className="text-meta text-danger">
              {state.message}
            </p>
          </div>
        </div>
      )}

      {state.kind === 'results' && results.count === 0 && (
        <div className="px-stack pb-group md:px-section">
          <div className="rounded-panel border border-dashed border-line-strong p-section text-center text-text-2">
            <div
              aria-hidden="true"
              className="mx-auto mb-stack grid size-[34px] place-items-center rounded-panel border border-line-strong bg-panel-2 text-text"
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.35-4.35" />
                <path d="M8.5 11h5" />
              </svg>
            </div>
            <h2 className="mb-tight font-display text-head font-semibold text-text">
              Ningún socio coincide con <b>“{term}”</b>
            </h2>
            <p className="mx-auto mb-stack max-w-[52ch] text-body">
              Revisá si hay tildes omitidas o probá con el apellido en vez del
              nombre. La búsqueda ignora acentos y mayúsculas.
            </p>
            <button
              type="button"
              onClick={clear}
              className="min-h-[36px] rounded-control border border-line-strong px-inset py-tight text-body text-text transition-colors hover:bg-panel-2"
            >
              Limpiar búsqueda y filtros
            </button>
          </div>
        </div>
      )}

      {results && results.count > 0 && (
        <>
          <div className="overflow-x-auto px-stack pb-inset md:px-section">
            <table className="w-full border-collapse text-body">
              <caption className="sr-only">
                Listado de socios: nombre completo, documento, teléfono y estado;
                15 resultados por página.
              </caption>
              <thead className="max-[700px]:hidden">
                <tr className="border-b border-line-strong text-left text-label font-semibold tracking-[0.07em] text-muted uppercase">
                  <th scope="col" className="p-inset whitespace-nowrap">
                    Socio
                  </th>
                  <th scope="col" className="p-inset">
                    Documento
                  </th>
                  <th scope="col" className="p-inset">
                    Teléfono
                  </th>
                  <th scope="col" className="p-inset">
                    Estado
                  </th>
                  {!readOnly && (
                    <th scope="col" className="p-inset text-right">
                      Acciones
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="max-[700px]:block">
                {results.results.map((member) => (
                  <tr
                    key={member.id}
                    tabIndex={0}
                    onClick={() => navigate(`/members/${member.id}`)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault()
                        navigate(`/members/${member.id}`)
                      }
                    }}
                    className="cursor-pointer border-b border-line hover:bg-panel max-[700px]:mb-stack max-[700px]:block max-[700px]:rounded-panel max-[700px]:border max-[700px]:bg-panel max-[700px]:p-inset"
                  >
                    <th
                      scope="row"
                      data-label="Socio"
                      className={`p-inset text-left align-middle font-normal max-[700px]:before:content-none ${mobileCell}`}
                    >
                      <span className="block font-semibold text-text">
                        {member.first_name} {member.last_name}
                      </span>
                      {member.email && (
                        <span className="block truncate text-meta text-text-2">
                          {member.email}
                        </span>
                      )}
                    </th>
                    <td
                      data-label="Documento"
                      className={`p-inset align-middle max-[700px]:before:mt-tight ${mobileLabel} ${mobileCell}`}
                    >
                      <span className="mr-tight inline-block rounded-control border border-line-strong px-tight text-label font-bold tracking-[0.05em] text-text-2">
                        {member.document_type}
                      </span>
                      <span className="font-mono tabular-nums">
                        {member.document_number}
                      </span>
                    </td>
                    <td
                      data-label="Teléfono"
                      className={`p-inset align-middle font-mono tabular-nums ${mobileLabel} ${mobileCell}`}
                    >
                      {member.phone}
                    </td>
                    <td
                      data-label="Estado"
                      className={`p-inset align-middle ${mobileLabel} ${mobileCell}`}
                    >
                      <StateBadge active={member.is_active} />
                    </td>
                    {!readOnly && (
                      <td
                        data-label="Acciones"
                        className={`p-inset text-right align-middle max-[700px]:text-left ${mobileLabel} ${mobileCell}`}
                      >
                        <div className="flex justify-end gap-tight max-[700px]:justify-between">
                          {/* Both actions land on the ficha: editing and the
                              baja modal belong to that screen, not here. */}
                          <button
                            type="button"
                            title="Editar la ficha"
                            onClick={(event) => {
                              event.stopPropagation()
                              navigate(`/members/${member.id}`)
                            }}
                            className="rounded-control border border-line-strong px-inset py-tight text-meta font-semibold text-text transition-colors hover:bg-panel-2"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            title="Dar de baja desde la ficha"
                            onClick={(event) => {
                              event.stopPropagation()
                              navigate(`/members/${member.id}`)
                            }}
                            className="rounded-control border border-danger px-inset py-tight text-meta font-semibold text-danger transition-colors hover:bg-panel-2"
                          >
                            Dar de baja
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <nav
            aria-label="Paginación de socios"
            className="flex flex-wrap items-center gap-stack px-stack pt-stack pb-section font-mono text-meta text-muted md:px-section"
          >
            <span>
              <span className="font-semibold text-text">
                {countCopy.label} · página {page} de {totalPages}
              </span>{' '}
              · {PAGE_SIZE} socios por página
            </span>
            <div className="ml-auto flex gap-tight max-[700px]:ml-0">
              <PageButton
                disabled={!results.previous}
                onClick={() => goToPage(results.previous)}
              >
                ‹ Anterior
              </PageButton>
              {Array.from({ length: totalPages }, (_, index) => index + 1).map(
                (number) => (
                  <PageButton
                    key={number}
                    current={number === page}
                    onClick={() =>
                      goToPage(`/api/members/?q=${encodeURIComponent(term)}&page=${number}`)
                    }
                  >
                    {number}
                  </PageButton>
                ),
              )}
              <PageButton
                disabled={!results.next}
                onClick={() => goToPage(results.next)}
              >
                Siguiente ›
              </PageButton>
            </div>
          </nav>
        </>
      )}
    </PageShell>
  )
}

function PageButton({ children, current = false, disabled = false, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-current={current ? 'page' : undefined}
      className={[
        'min-w-[30px] rounded-control border px-inset py-tight text-text transition-colors',
        'hover:bg-panel-2 disabled:opacity-35',
        current
          ? 'border-accent bg-accent font-bold text-accent-ink'
          : 'border-line-strong',
      ].join(' ')}
    >
      {children}
    </button>
  )
}
