// S6 · one owner for the copy that follows a create to the ficha. MemberNew
// shows it while the photo upload finishes; MemberDetail renders the same
// component from the navigation state the create handed over. The banner and
// the advisory reuse the existing panel-2/line-strong tokens — no new geometry.

export default function MemberCreatedNotice({ created }) {
  const warning = created.warnings?.phone
  const phoneWarning = Array.isArray(warning) ? warning.join(' ') : warning

  return (
    <>
      <div
        role="status"
        className="mt-group flex flex-wrap items-start gap-stack rounded-control border border-line-strong bg-panel-2 p-stack text-meta text-text-2"
      >
        <span>
          <b className="font-semibold text-text">Socio creado:</b>{' '}
          {created.name}
          {created.document && (
            <>
              {' · '}
              <span className="font-mono tabular-nums">{created.document}</span>
            </>
          )}
          {created.photoError && ` · ${created.photoError}`}
        </span>
      </div>

      {phoneWarning && (
        <div
          role="status"
          className="mt-group flex items-start gap-inset rounded-control border border-line-strong bg-panel-2 p-stack text-meta text-text-2"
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
            className="mt-px flex-none text-muted"
          >
            <circle cx="12" cy="12" r="9" />
            <path d="M12 11v5M12 7.5v.5" />
          </svg>
          <p className="m-0">
            Ya existe otro socio con el teléfono{' '}
            <b className="font-mono font-semibold text-text">{created.phone}</b>: puede
            ser un familiar. Se avisa, pero <b>no bloquea el alta</b>.
          </p>
        </div>
      )}
    </>
  )
}
