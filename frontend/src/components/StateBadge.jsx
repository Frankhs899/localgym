// S27/S5(#44): the member's state is a block of its own, never text appended
// to a cell or a row. One owner for the listing and the ficha, so the chip's
// surface, radius and wording cannot drift between the two screens.
export default function StateBadge({ active }) {
  return (
    <span
      className={[
        'inline-flex items-center gap-tight rounded-pill border px-inset py-tight',
        'text-meta font-semibold whitespace-nowrap',
        active
          ? 'border-ok-line bg-ok-bg text-ok-text'
          : 'border-off-line bg-off-bg text-off-text',
      ].join(' ')}
    >
      <svg
        aria-hidden="true"
        width="11"
        height="11"
        viewBox="0 0 12 12"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        className="flex-none"
      >
        {active ? <path d="M2 6.5l2.5 2.5L10 3.5" /> : <path d="M2.5 6h7" />}
      </svg>
      {active ? 'Activo' : 'Inactivo'}
    </span>
  )
}
