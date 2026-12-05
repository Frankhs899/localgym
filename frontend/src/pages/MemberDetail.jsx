import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useLocation, useParams } from 'react-router'
import { api } from '../api.js'
import { useAuth } from '../auth-context.js'
import PageShell from '../components/PageShell.jsx'
import StateBadge from '../components/StateBadge.jsx'
import MemberCreatedNotice from '../components/MemberCreatedNotice.jsx'
import { Field, FieldError } from '../components/Field.jsx'
import { MEMBER_WRITE_ROLES } from '../sections.js'

// T11 · detalle y baja (S1, S4, S12, S14, S15, S21, S23-S25, S27). The ficha
// reads the selected member from /api/members/<pk>/; writes are explicit: a
// saved edit is a PATCH of the form and the baja is a PATCH of only
// `is_active: false`, always through the same session-bound api client. The
// photo bytes come from their own endpoint, never from a public media URL.

const DOCUMENT_TYPES = ['CC', 'CE'] // S8: RC/TI/PP are out of the MVP.
const FORM_KEYS = [
  'first_name',
  'last_name',
  'document_type',
  'document_number',
  'birth_date',
  'phone',
  'email',
  'emergency_contact_first_name',
  'emergency_contact_last_name',
  'emergency_contact_phone',
  'emergency_contact_relationship',
]

const IDS = {
  document_number: 'member-detail-document-number',
  document_type: 'member-detail-document-type',
  first_name: 'member-detail-first-name',
  last_name: 'member-detail-last-name',
  birth_date: 'member-detail-birth-date',
  phone: 'member-detail-phone',
  email: 'member-detail-email',
  emergency_contact_first_name: 'member-detail-emergency-contact-first-name',
  emergency_contact_last_name: 'member-detail-emergency-contact-last-name',
  emergency_contact_phone: 'member-detail-emergency-contact-phone',
  emergency_contact_relationship: 'member-detail-emergency-contact-relationship',
}

// A 403 from S23 is a field error: it must never become a generic failure at
// the top of the form, or the person would not know which datum was refused.
const NOT_A_FIELD = new Set(['detail', 'non_field_errors', 'warnings', 'is_active'])

const blockTitle = 'mb-tight font-display text-head font-semibold text-text'
const blockSub = 'mb-group text-meta text-muted'
const groupLabel = 'mb-tight block text-label tracking-[0.06em] text-muted uppercase'
const hint = 'mt-tight text-meta text-muted'
const ghostButton =
  'inline-flex min-h-[36px] items-center rounded-control border border-line-strong px-stack py-tight text-meta font-semibold text-text transition-colors hover:bg-panel-2'
const dangerButton =
  'inline-flex min-h-[36px] items-center rounded-control border border-danger px-inset py-tight text-body font-semibold text-danger transition-colors hover:bg-panel-2 disabled:opacity-45'

function toForm(member) {
  return Object.fromEntries(FORM_KEYS.map((key) => [key, member[key] ?? '']))
}

function fullName(member) {
  return `${member.first_name} ${member.last_name}`.trim()
}

function initials(member) {
  return `${member.first_name.charAt(0)}${member.last_name.charAt(0)}`.toUpperCase()
}

function fieldMessages(data) {
  if (!data || typeof data !== 'object') {
    return {}
  }
  return Object.fromEntries(
    Object.entries(data).filter(
      ([key, value]) =>
        !NOT_A_FIELD.has(key) && (Array.isArray(value) || typeof value === 'string'),
    ),
  )
}

function genericMessage(data, fallback) {
  if (data && typeof data === 'object') {
    const messages = [
      ...(Array.isArray(data.non_field_errors) ? data.non_field_errors : []),
      ...(typeof data.detail === 'string' ? [data.detail] : []),
    ]
    if (messages.length > 0) {
      return messages.join(' ')
    }
  }
  return fallback
}

function lockIcon() {
  return (
    <svg
      aria-hidden="true"
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className="pointer-events-none absolute right-[6px] top-1/2 -translate-y-1/2 text-muted"
    >
      <rect x="5" y="11" width="14" height="9" rx="1.5" />
      <path d="M8.5 11V8a3.5 3.5 0 0 1 7 0V11" />
    </svg>
  )
}

function DataRow({ label, children }) {
  return (
    <div className="grid gap-tight border-t border-line py-stack max-[700px]:grid-cols-1 md:grid-cols-[180px_minmax(0,1fr)]">
      <dt className="text-label uppercase tracking-[0.06em] text-muted">{label}</dt>
      <dd className="m-0 text-body text-text [overflow-wrap:anywhere]">{children}</dd>
    </div>
  )
}

// The dialog is portalled to <body>: the background (#root) is made inert while
// the modal is open, and the modal must stay outside the node it disables.
function DeactivateModal({ name, cancelRef, busy, error, onCancel, onConfirm }) {
  return createPortal(
    <div className="deactivate-scrim">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="member-deactivate-title"
        aria-describedby="member-deactivate-copy"
        className="w-[min(420px,calc(100%_-_var(--spacing-section)))] rounded-panel border border-line-strong bg-panel p-group"
      >
        <h2
          id="member-deactivate-title"
          className="mb-stack font-display text-head font-semibold text-text"
        >
          ¿Dar de baja a {name}?
        </h2>
        <p id="member-deactivate-copy" className="mb-group text-body text-text-2">
          El socio pasa a inactivo y sigue apareciendo en el listado con su estado.
          La foto y sus datos se conservan.
        </p>
        {error && (
          <FieldError id="member-deactivate-error" messages={error} className="mb-group" />
        )}
        <div className="flex flex-wrap justify-end gap-stack">
          <button ref={cancelRef} type="button" onClick={onCancel} className={ghostButton}>
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={dangerButton}
          >
            {busy ? 'Aplicando…' : 'Dar de baja'}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  )
}

export default function MemberDetail() {
  const { id } = useParams()
  const { state: locationState } = useLocation()
  const { user } = useAuth()
  const canWrite = MEMBER_WRITE_ROLES.includes(user.role)
  const created = locationState?.created
  // S14/S23: recepción writes the rest of the ficha, but only admin owns the
  // document identity; the two affordances are deliberately not the same one.
  const canEditDocument = user.role === 'admin'
  const [member, setMember] = useState(null)
  const [form, setForm] = useState(null)
  const [loadedPk, setLoadedPk] = useState(null)
  const loading = loadedPk !== id
  const [loadError, setLoadError] = useState('')
  const [editing, setEditing] = useState(false)
  const [fieldErrors, setFieldErrors] = useState(null)
  const [saveError, setSaveError] = useState('')
  const [saving, setSaving] = useState(false)
  const [status, setStatus] = useState('')
  const [missingPhotoUrl, setMissingPhotoUrl] = useState(null)
  const [photoVersion, setPhotoVersion] = useState(0)
  const [photoError, setPhotoError] = useState('')
  const [uploading, setUploading] = useState(false)
  const [deactivateOpen, setDeactivateOpen] = useState(false)
  const [deactivateBusy, setDeactivateBusy] = useState(false)
  const [deactivateError, setDeactivateError] = useState('')
  const triggerRef = useRef(null)
  const cancelRef = useRef(null)

  const photoUrl = member?.photo
    ? `/api/members/${member.id}/photo/${photoVersion ? `?v=${photoVersion}` : ''}`
    : null
  // The 404 belongs to one URL: a later replacement must be shown without a
  // reset effect, and an old failure must not hide the new bytes.
  const photoMissing = Boolean(photoUrl) && missingPhotoUrl === photoUrl

  useEffect(() => {
    let active = true
    api(`/api/members/${id}/`)
      .then(({ data }) => {
        if (active) {
          setMember(data)
          setForm(toForm(data))
          setLoadError('')
          setLoadedPk(id)
        }
      })
      .catch((error) => {
        if (active) {
          setLoadError(genericMessage(error.data, error.message))
          setLoadedPk(id)
        }
      })
    return () => {
      active = false
    }
  }, [id])

  // Closing always restores the background first: focusing an element inside
  // an inert root is a no-op, so the order here is part of the contract.
  const closeDeactivate = useCallback((focusTrigger = true) => {
    const root = document.getElementById('root')
    if (root) {
      root.inert = false
    }
    setDeactivateOpen(false)
    setDeactivateBusy(false)
    setDeactivateError('')
    if (focusTrigger && triggerRef.current) {
      triggerRef.current.focus()
    }
  }, [])

  useEffect(() => {
    if (!deactivateOpen) {
      return undefined
    }
    const root = document.getElementById('root')
    if (root) {
      root.inert = true
    }
    if (cancelRef.current) {
      cancelRef.current.focus()
    }
    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        event.preventDefault()
        closeDeactivate()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('keydown', handleKeyDown)
      if (root) {
        root.inert = false
      }
    }
  }, [deactivateOpen, closeDeactivate])

  function clearError(key) {
    setFieldErrors((errors) => {
      if (!errors || !errors[key]) {
        return errors
      }
      const rest = { ...errors }
      delete rest[key]
      return Object.keys(rest).length > 0 ? rest : null
    })
  }

  function edit(key) {
    return (event) => {
      const value = event.target.value
      setForm((values) => ({ ...values, [key]: value }))
      clearError(key)
    }
  }

  function setDocumentType(type) {
    setForm((values) => ({ ...values, document_type: type }))
    clearError('document_type')
  }

  function errorProps(key) {
    const messages = fieldErrors?.[key]
    return {
      invalid: Boolean(messages),
      // The document type has two presentations (segmented for admin, read-only
      // for recepción); one error id serves both.
      errorId: key === 'document_type' ? 'member-detail-document-type-error' : `${IDS[key]}-error`,
      error: messages,
    }
  }

  async function save(event) {
    event.preventDefault()
    if (!member || saving) {
      return
    }
    setFieldErrors(null)
    setSaveError('')
    setStatus('')
    setSaving(true)
    try {
      const payload = { ...form }
      // Only admin sends the document: the backend gates a *change*, and the
      // other roles do not even get an editable control (S14/S23).
      if (!canEditDocument) {
        delete payload.document_type
        delete payload.document_number
      }
      const { data } = await api(`/api/members/${member.id}/`, {
        method: 'PATCH',
        body: payload,
      })
      const updated = data && typeof data === 'object' ? data : { ...member, ...payload }
      setMember(updated)
      setForm(toForm(updated))
      setEditing(false)
      setStatus('Datos guardados.')
    } catch (error) {
      const fields = fieldMessages(error.data)
      if (Object.keys(fields).length > 0) {
        setFieldErrors(fields)
      } else {
        setSaveError(genericMessage(error.data, error.message))
      }
    } finally {
      setSaving(false)
    }
  }

  async function replacePhoto(event) {
    const file = event.target.files?.[0]
    if (!file || !member) {
      return
    }
    setPhotoError('')
    setStatus('')
    setUploading(true)
    const multipart = new FormData()
    multipart.append('photo', file)
    try {
      const { data } = await api(`/api/members/${member.id}/photo/`, {
        method: 'POST',
        body: multipart,
      })
      if (data && typeof data === 'object') {
        setMember((current) => ({ ...current, ...data }))
      }
      setPhotoVersion((version) => version + 1)
      setMissingPhotoUrl(null)
      setStatus('Foto reemplazada.')
    } catch (error) {
      const photo = error.data?.photo
      const reason = photo
        ? Array.isArray(photo)
          ? photo.join(' ')
          : photo
        : genericMessage(error.data, error.message)
      setPhotoError(`La foto no se pudo reemplazar: ${reason}`)
    } finally {
      setUploading(false)
      // Selecting the same file twice must still fire a change event.
      event.target.value = ''
    }
  }

  async function confirmDeactivate() {
    if (!member || deactivateBusy) {
      return
    }
    setDeactivateBusy(true)
    setDeactivateError('')
    try {
      const { data } = await api(`/api/members/${member.id}/`, {
        method: 'PATCH',
        body: { is_active: false },
      })
      const updated = data && typeof data === 'object' ? data : { ...member, is_active: false }
      setMember(updated)
      setForm(toForm(updated))
      setEditing(false)
      setStatus('Socio dado de baja. Pasa a inactivo; sus datos y su foto se conservan.')
      closeDeactivate()
    } catch (error) {
      setDeactivateError(genericMessage(error.data, error.message))
      setDeactivateBusy(false)
    }
  }

  if (loading) {
    return (
      <PageShell title="Socios">
        <p role="status" className="text-meta text-muted">
          Cargando ficha…
        </p>
      </PageShell>
    )
  }

  if (loadError || !member) {
    return (
      <PageShell title="Socios">
        <p role="alert" className="rounded-panel border border-line-strong bg-panel p-stack text-meta text-danger">
          {loadError || 'No se pudo cargar la ficha.'}
        </p>
      </PageShell>
    )
  }

  const docNumberError = errorProps('document_number')
  const docTypeError = errorProps('document_type')
  const readonlyDoc =
    'font-mono [&_input]:font-mono [&_input]:tabular-nums [&_input]:text-text-2 [&_input]:pr-[calc(var(--text-meta)+var(--spacing-tight)+6px)]'

  return (
    <PageShell title={fullName(member)}>
      <p className="-mt-2 font-mono text-meta text-muted">
        Socio #{member.id} · alta {member.created_at?.slice(0, 10)} ·{' '}
        {member.document_type} {member.document_number}
      </p>

      {created && <MemberCreatedNotice created={created} />}

      {status && (
        <p
          role="status"
          className="mt-group rounded-control border border-line-strong bg-panel-2 p-stack text-meta text-text-2"
        >
          {status}
        </p>
      )}

      {!canWrite && (
        <p className="mt-group rounded-control border border-l-[3px] border-line-strong border-l-accent bg-panel px-inset py-stack text-meta text-text-2">
          <b className="font-semibold text-text">Rol profesor: solo lectura.</b> Podés
          consultar el listado y la ficha.
        </p>
      )}

      <section
        aria-labelledby="member-detail-photo-title"
        className="mt-group rounded-panel border border-line-strong bg-panel p-stack md:p-group"
      >
        <h2 id="member-detail-photo-title" className={blockTitle}>
          Foto del socio
        </h2>
        <p className={blockSub}>La cara, nunca el documento de identidad</p>
        <div className="flex flex-wrap items-center gap-group">
          {photoUrl && !photoMissing ? (
            <img
              src={photoUrl}
              alt={`Foto de ${fullName(member)}`}
              onError={() => setMissingPhotoUrl(photoUrl)}
              className="size-[56px] flex-none rounded-pill border border-line-strong bg-panel-2 object-cover"
            />
          ) : (
            <span
              aria-hidden="true"
              className="grid size-[56px] flex-none place-items-center rounded-pill border border-line-strong bg-panel-2 text-body font-bold text-text-2"
            >
              {initials(member)}
            </span>
          )}
          <div>
            <p className="mb-tight text-meta text-text-2">
              Retrato del socio: la cara, nunca el documento de identidad.
            </p>
            <p className="m-0 text-meta text-muted">
              {photoUrl && !photoMissing
                ? 'Servida por la sesión; la baja la conserva. JPG, PNG o WEBP, máximo 5 MB.'
                : 'Sin foto disponible.'}
            </p>
            {canWrite && (
              <>
                <input
                  id="member-detail-photo"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  disabled={uploading}
                  onChange={replacePhoto}
                  className="sr-only"
                />
                <label
                  htmlFor="member-detail-photo"
                  className={`${ghostButton} mt-tight cursor-pointer`}
                >
                  {uploading ? 'Subiendo…' : 'Reemplazar foto'}
                </label>
              </>
            )}
          </div>
        </div>
        {photoError && (
          <FieldError id="member-detail-photo-error" messages={photoError} className="mt-stack" />
        )}
      </section>

      <section
        aria-labelledby="member-detail-record-title"
        className="mt-group rounded-panel border border-line-strong bg-panel p-stack md:p-group"
      >
        <h2 id="member-detail-record-title" className={blockTitle}>
          Ficha del socio
        </h2>
        <p className={blockSub}>Lo que los tres roles ven al abrir el registro.</p>

        {!editing ? (
          <>
            <dl className="m-0">
              <DataRow label="Documento">
                <span className="mr-tight inline-block rounded-control border border-line-strong px-tight text-label font-bold tracking-[0.05em] text-text-2">
                  {member.document_type}
                </span>
                <span className="font-mono tabular-nums">{member.document_number}</span>
              </DataRow>
              <DataRow label="Nacimiento">
                <span className="font-mono tabular-nums">{member.birth_date}</span>
              </DataRow>
              <DataRow label="Teléfono">
                <span className="font-mono tabular-nums">{member.phone}</span>
              </DataRow>
              <DataRow label="Correo">
                <span className="text-text-2">{member.email || '—'}</span>
              </DataRow>
              <DataRow label="Contacto de emergencia">
                {member.emergency_contact_first_name} {member.emergency_contact_last_name}
                {' · '}
                {member.emergency_contact_relationship}
                {' · '}
                <span className="font-mono tabular-nums">
                  {member.emergency_contact_phone}
                </span>
              </DataRow>
              <DataRow label="Estado">
                <StateBadge active={member.is_active} />
              </DataRow>
            </dl>

            {canWrite && (
              <div className="mt-group flex flex-wrap gap-stack">
                <button
                  type="button"
                  onClick={() => {
                    setForm(toForm(member))
                    setFieldErrors(null)
                    setSaveError('')
                    setEditing(true)
                  }}
                  className="inline-flex min-h-[36px] items-center rounded-control bg-accent px-inset py-tight text-body font-semibold text-accent-ink transition-colors hover:bg-accent-hover"
                >
                  Editar datos
                </button>
                <button
                  ref={triggerRef}
                  type="button"
                  disabled={!member.is_active}
                  onClick={() => {
                    setDeactivateError('')
                    setDeactivateOpen(true)
                  }}
                  aria-haspopup="dialog"
                  className={dangerButton}
                >
                  Dar de baja
                </button>
              </div>
            )}
          </>
        ) : (
          <form onSubmit={save} noValidate>
            <div className="grid gap-stack md:grid-cols-2 md:gap-x-group">
              <div className={readonlyDoc}>
                <Field
                  id={IDS.document_number}
                  label="Número de documento"
                  type="text"
                  autoComplete="off"
                  readOnly={!canEditDocument}
                  aria-readonly={canEditDocument ? undefined : 'true'}
                  describedBy={canEditDocument ? undefined : 'member-detail-document-hint'}
                  suffix={canEditDocument ? undefined : lockIcon()}
                  value={form.document_number}
                  onChange={edit('document_number')}
                  {...docNumberError}
                />
              </div>

              <div>
                <span id="member-detail-document-type-label" className={groupLabel}>
                  Tipo de documento
                </span>
                {canEditDocument ? (
                  <>
                    <div
                      role="group"
                      aria-labelledby="member-detail-document-type-label"
                      aria-invalid={docTypeError.invalid || undefined}
                      aria-describedby={
                        docTypeError.invalid ? docTypeError.errorId : undefined
                      }
                      className="inline-flex rounded-control border border-line-strong bg-panel max-[700px]:w-full"
                    >
                      {DOCUMENT_TYPES.map((type, index) => (
                        <button
                          key={type}
                          type="button"
                          aria-pressed={form.document_type === type}
                          onClick={() => setDocumentType(type)}
                          className={[
                            'inline-flex min-h-[34px] flex-1 items-center justify-center px-stack py-inset text-body leading-4 transition-colors',
                            index === 1 ? 'border-l border-line' : '',
                            form.document_type === type
                              ? 'bg-accent-soft font-semibold text-accent'
                              : 'text-text-2 hover:bg-panel-2 hover:text-text',
                          ].join(' ')}
                        >
                          {type}
                        </button>
                      ))}
                    </div>
                    {docTypeError.invalid && (
                      <FieldError
                        id={docTypeError.errorId}
                        messages={docTypeError.error}
                        icon={false}
                        className="mt-tight"
                      />
                    )}
                  </>
                ) : (
                  <div className={readonlyDoc}>
                    <Field
                      id={IDS.document_type}
                      label="Tipo de documento"
                      type="text"
                      autoComplete="off"
                      readOnly
                      aria-readonly="true"
                      describedBy="member-detail-document-hint"
                      suffix={lockIcon()}
                      value={form.document_type}
                      onChange={() => {}}
                      {...docTypeError}
                    />
                  </div>
                )}
                {!canEditDocument && (
                  <p id="member-detail-document-hint" className={hint}>
                    El documento lo edita un administrador; tu rol lo ve, pero no lo
                    modifica.
                  </p>
                )}
              </div>

              <Field
                id={IDS.first_name}
                label="Nombre"
                type="text"
                autoComplete="given-name"
                required
                value={form.first_name}
                onChange={edit('first_name')}
                {...errorProps('first_name')}
              />
              <Field
                id={IDS.last_name}
                label="Apellidos"
                type="text"
                autoComplete="family-name"
                required
                value={form.last_name}
                onChange={edit('last_name')}
                {...errorProps('last_name')}
              />
              <Field
                id={IDS.birth_date}
                label="Fecha de nacimiento"
                type="date"
                autoComplete="off"
                required
                value={form.birth_date}
                onChange={edit('birth_date')}
                {...errorProps('birth_date')}
              />
              <div className="font-mono [&_input]:font-mono [&_input]:tabular-nums">
                <Field
                  id={IDS.phone}
                  label="Teléfono"
                  type="tel"
                  autoComplete="tel"
                  required
                  value={form.phone}
                  onChange={edit('phone')}
                  {...errorProps('phone')}
                />
              </div>
              <div className="md:col-span-2">
                <Field
                  id={IDS.email}
                  label="Correo (opcional)"
                  type="email"
                  autoComplete="email"
                  value={form.email}
                  onChange={edit('email')}
                  {...errorProps('email')}
                />
              </div>
            </div>

            <fieldset
              aria-labelledby="member-detail-emergency-title"
              className="m-0 mt-group rounded-control bg-panel-2 p-stack md:p-group"
            >
              <legend className="px-tight text-label font-semibold tracking-[0.08em] text-muted uppercase">
                Contacto de emergencia · los cuatro datos
              </legend>
              <div className="grid gap-stack md:grid-cols-2 md:gap-x-group">
                <Field
                  id={IDS.emergency_contact_first_name}
                  label="Nombres"
                  type="text"
                  autoComplete="off"
                  required
                  value={form.emergency_contact_first_name}
                  onChange={edit('emergency_contact_first_name')}
                  {...errorProps('emergency_contact_first_name')}
                />
                <Field
                  id={IDS.emergency_contact_last_name}
                  label="Apellidos"
                  type="text"
                  autoComplete="off"
                  required
                  value={form.emergency_contact_last_name}
                  onChange={edit('emergency_contact_last_name')}
                  {...errorProps('emergency_contact_last_name')}
                />
                <div className="font-mono [&_input]:font-mono [&_input]:tabular-nums">
                  <Field
                    id={IDS.emergency_contact_phone}
                    label="Teléfono"
                    type="tel"
                    required
                    value={form.emergency_contact_phone}
                    onChange={edit('emergency_contact_phone')}
                    {...errorProps('emergency_contact_phone')}
                  />
                </div>
                <Field
                  id={IDS.emergency_contact_relationship}
                  label="Parentesco"
                  as="select"
                  required
                  value={form.emergency_contact_relationship}
                  onChange={edit('emergency_contact_relationship')}
                  {...errorProps('emergency_contact_relationship')}
                >
                  <option value="">Elegí una opción</option>
                  {['Madre', 'Padre', 'Hermano/a', 'Pareja', 'Otro'].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </Field>
              </div>
            </fieldset>

            {saveError && (
              <FieldError id="member-detail-save-error" messages={saveError} className="mt-stack" />
            )}

            <div className="mt-group flex flex-wrap items-center gap-stack">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex min-h-[36px] items-center rounded-control bg-accent px-inset py-tight text-body font-semibold text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-45"
              >
                {saving ? 'Guardando…' : 'Guardar cambios'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setForm(toForm(member))
                  setFieldErrors(null)
                  setSaveError('')
                  setEditing(false)
                }}
                className={ghostButton}
              >
                Cancelar
              </button>
            </div>
          </form>
        )}
      </section>

      {deactivateOpen && (
        <DeactivateModal
          name={fullName(member)}
          cancelRef={cancelRef}
          busy={deactivateBusy}
          error={deactivateError}
          onCancel={() => closeDeactivate()}
          onConfirm={confirmDeactivate}
        />
      )}
    </PageShell>
  )
}
