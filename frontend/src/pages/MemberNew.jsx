import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { api } from '../api.js'
import PageShell from '../components/PageShell.jsx'
import { Field, FieldError } from '../components/Field.jsx'

// T11 · alta only (S8-S19, S21, S24). Every value is forwarded exactly as the
// person typed it: document/phone normalization, age and uniqueness are the
// backend's job (S10/S16/S18). The client only says what is required and shows
// the messages the backend sends, attached to the field that owns them. The
// detail screen belongs to a later unit; a plain success lands on the listing.

const EMPTY = {
  document_type: 'CC',
  document_number: '',
  first_name: '',
  last_name: '',
  birth_date: '',
  phone: '',
  email: '',
  emergency_contact_first_name: '',
  emergency_contact_last_name: '',
  emergency_contact_phone: '',
  emergency_contact_relationship: '',
}

// Emptiness is the only client-side rule (S8/S18/S19): it is guidance, not a
// replacement for the serializer's shape, age, uniqueness or phone checks.
const REQUIRED = [
  'first_name',
  'last_name',
  'document_type',
  'document_number',
  'birth_date',
  'phone',
  'emergency_contact_first_name',
  'emergency_contact_last_name',
  'emergency_contact_phone',
  'emergency_contact_relationship',
]

const IDS = {
  first_name: 'members-first-name',
  last_name: 'members-last-name',
  document_type: 'members-document-type',
  document_number: 'members-document-number',
  birth_date: 'members-birth-date',
  phone: 'members-phone',
  email: 'members-email',
  emergency_contact_first_name: 'members-emergency-contact-first-name',
  emergency_contact_last_name: 'members-emergency-contact-last-name',
  emergency_contact_phone: 'members-emergency-contact-phone',
  emergency_contact_relationship: 'members-emergency-contact-relationship',
}

const NOT_A_FIELD = new Set(['detail', 'non_field_errors', 'warnings'])

const blockTitle = 'mb-tight font-display text-head font-semibold text-text'
const blockSub = 'mb-group text-meta text-muted'
const groupLabel = 'mb-tight block text-label tracking-[0.06em] text-muted uppercase'
const hint = 'mt-tight text-meta text-muted'
const ghostButton =
  'inline-flex min-h-[36px] items-center rounded-control border border-line-strong px-stack py-tight text-meta font-semibold text-text transition-colors hover:bg-panel-2'

function Advisory({ children }) {
  // design/system.md § Aviso no bloqueante: panel-2 surface, line-strong
  // border, text-2 copy, the datum in text, and role="status" — never danger,
  // never an error slot, never role="alert" (S16/L10).
  return (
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
      <p className="m-0">{children}</p>
    </div>
  )
}

export default function MemberNew() {
  const navigate = useNavigate()
  const [form, setForm] = useState(() => ({ ...EMPTY }))
  const [fieldErrors, setFieldErrors] = useState(null)
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const [photo, setPhoto] = useState(null)
  const [created, setCreated] = useState(null)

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

  function edit(key, setValue) {
    return (event) => {
      setValue(event.target.value)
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
      errorId: `${IDS[key]}-error`,
      error: messages,
    }
  }

  async function submit(event) {
    event.preventDefault()
    if (busy || created) {
      return
    }

    const missing = REQUIRED.filter((key) => !String(form[key] ?? '').trim())
    if (missing.length > 0) {
      // No request at all: the screen says which fields still need a value.
      setFieldErrors(
        Object.fromEntries(missing.map((key) => [key, ['Este dato es obligatorio.']])),
      )
      return
    }

    setFieldErrors(null)
    setFormError('')
    setBusy(true)
    try {
      const payload = { ...form }
      // Email is optional: an untouched field is omitted, not sent as ''.
      if (!payload.email.trim()) {
        delete payload.email
      }
      const { data } = await api('/api/members/', { method: 'POST', body: payload })

      // The create is committed before the photo is attempted (S21): a failed
      // upload must never turn into a failed or rolled-back create.
      let photoError = ''
      if (photo) {
        const multipart = new FormData()
        multipart.append('photo', photo)
        try {
          await api(`/api/members/${data.id}/photo/`, {
            method: 'POST',
            body: multipart,
          })
        } catch {
          photoError = 'La foto no se pudo subir, pero el socio sí quedó creado.'
        }
      }

      if (data?.warnings || photoError) {
        // The artboard's advisory lives on this form, and warnings are not a
        // failure: stay here with the success and the notice side by side.
        setCreated({ member: data, warnings: data?.warnings, photoError })
      } else {
        navigate('/members', {
          state: {
            created: {
              name: `${data.first_name} ${data.last_name}`,
              document: data.document_number,
            },
          },
        })
      }
    } catch (error) {
      const data = error.data
      if (data && typeof data === 'object') {
        const fields = Object.fromEntries(
          Object.entries(data).filter(([key]) => !NOT_A_FIELD.has(key)),
        )
        if (Object.keys(fields).length > 0) {
          setFieldErrors(fields)
        }
        const messages = [...(Array.isArray(data.non_field_errors) ? data.non_field_errors : [])]
        if (typeof data.detail === 'string') {
          messages.push(data.detail)
        }
        if (messages.length > 0) {
          setFormError(messages.join(' '))
        }
      } else {
        setFormError(error.message)
      }
    } finally {
      setBusy(false)
    }
  }

  const warning = created?.warnings?.phone
  const phoneWarning = Array.isArray(warning) ? warning.join(' ') : warning

  return (
    <PageShell title="Nuevo socio">
      <p className="-mt-2 text-meta text-muted">
        Alta de socio · todo obligatorio excepto la foto
      </p>

      {created && (
        <div
          role="status"
          className="mt-group flex flex-wrap items-start gap-stack rounded-control border border-line-strong bg-panel-2 p-stack text-meta text-text-2"
        >
          <span>
            <b className="font-semibold text-text">Socio creado:</b>{' '}
            {created.member.first_name} {created.member.last_name}
            {created.photoError && ` · ${created.photoError}`}
          </span>
          <Link to="/members" className={`${ghostButton} ml-auto`}>
            Ver el listado
          </Link>
        </div>
      )}

      {formError && (
        <p role="alert" className="mt-group text-meta text-danger">
          {formError}
        </p>
      )}

      <form onSubmit={submit} noValidate className="mt-group">
        {/* S21 — photo is optional and goes to its own endpoint after create. */}
        <section
          aria-labelledby="members-photo-title"
          className="mb-group rounded-panel border border-line-strong bg-panel p-stack md:p-group"
        >
          <h2 id="members-photo-title" className={blockTitle}>
            Foto del socio
          </h2>
          <p className={blockSub}>Opcional · una por socio · se reemplaza cuando haga falta</p>
          <div className="flex items-center gap-group rounded-panel border border-dashed border-line-strong p-stack">
            <span
              aria-hidden="true"
              className="grid size-[56px] flex-none place-items-center rounded-pill border border-line-strong bg-panel-2 text-text-2"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <circle cx="12" cy="8.5" r="3.5" />
                <path d="M5 19.5c1.2-3.2 3.9-5 7-5s5.8 1.8 7 5" />
              </svg>
            </span>
            <div>
              <p className="mb-tight text-meta text-text-2">
                Retrato del socio: la cara, nunca el documento de identidad.
              </p>
              <p className="m-0 text-meta text-muted">
                JPG, PNG o WEBP · máximo 5 MB · los metadatos de ubicación se quitan
                al guardar.
              </p>
              <input
                id="members-photo"
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={Boolean(created)}
                onChange={(event) => setPhoto(event.target.files?.[0] || null)}
                className="sr-only"
              />
              <label htmlFor="members-photo" className={`${ghostButton} mt-tight cursor-pointer`}>
                Elegir foto
              </label>
              {photo && (
                <p className="mt-tight text-meta text-text-2">{photo.name}</p>
              )}
            </div>
          </div>
        </section>

        <section
          aria-labelledby="members-data-title"
          className="mb-group rounded-panel border border-line-strong bg-panel p-stack md:p-group"
        >
          <h2 id="members-data-title" className={blockTitle}>
            Datos del socio
          </h2>
          <p className={blockSub}>
            Se guardan tal como se escriben; el documento solo lo edita después un
            administrador.
          </p>
          <div className="grid gap-stack md:grid-cols-2 md:gap-x-group">
            <div>
              <span id="members-document-type-label" className={groupLabel}>
                Tipo de documento
              </span>
              <div
                role="group"
                aria-labelledby="members-document-type-label"
                aria-invalid={errorProps('document_type').invalid || undefined}
                aria-describedby={
                  errorProps('document_type').invalid
                    ? errorProps('document_type').errorId
                    : undefined
                }
                className="inline-flex rounded-control border border-line-strong bg-panel max-[700px]:w-full"
              >
                {['CC', 'CE'].map((type, index) => (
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
              {errorProps('document_type').invalid && (
                <FieldError
                  id={errorProps('document_type').errorId}
                  messages={errorProps('document_type').error}
                  icon={false}
                  className="mt-tight"
                />
              )}
              <p className={hint}>
                CC: 5 a 10 dígitos · CE: alfanumérico, hasta 20 caracteres.
              </p>
            </div>

            <div className="font-mono [&_input]:font-mono [&_input]:tabular-nums">
              <Field
                id={IDS.document_number}
                label="Número de documento"
                type="text"
                autoComplete="off"
                required
                value={form.document_number}
                onChange={edit('document_number', (value) =>
                  setForm((values) => ({ ...values, document_number: value })),
                )}
                {...errorProps('document_number')}
              />
              <p className={hint}>
                El servidor quita puntos, espacios y otros separadores antes de
                comparar; escribilo como está en el documento.
              </p>
            </div>

            <Field
              id={IDS.first_name}
              label="Nombre"
              type="text"
              autoComplete="given-name"
              required
              value={form.first_name}
              onChange={edit('first_name', (value) =>
                setForm((values) => ({ ...values, first_name: value })),
              )}
              {...errorProps('first_name')}
            />

            <Field
              id={IDS.last_name}
              label="Apellidos"
              type="text"
              autoComplete="family-name"
              required
              value={form.last_name}
              onChange={edit('last_name', (value) =>
                setForm((values) => ({ ...values, last_name: value })),
              )}
              {...errorProps('last_name')}
            />

            <div>
              <Field
                id={IDS.birth_date}
                label="Fecha de nacimiento"
                type="date"
                autoComplete="off"
                required
                value={form.birth_date}
                onChange={edit('birth_date', (value) =>
                  setForm((values) => ({ ...values, birth_date: value })),
                )}
                {...errorProps('birth_date')}
              />
              <p className={hint}>
                El alta solo admite mayores de 18 años; la fecha la valida el
                servidor, no el formulario.
              </p>
            </div>

            <div className="font-mono [&_input]:font-mono [&_input]:tabular-nums">
              <Field
                id={IDS.phone}
                label="Teléfono"
                type="tel"
                autoComplete="tel"
                required
                value={form.phone}
                onChange={edit('phone', (value) =>
                  setForm((values) => ({ ...values, phone: value })),
                )}
                {...errorProps('phone')}
              />
              <p className={hint}>
                Celular colombiano: 10 dígitos que empiezan con 3. El servidor
                quita espacios, guiones y prefijos antes de validar.
              </p>
            </div>

            <div className="md:col-span-2">
              <Field
                id={IDS.email}
                label="Correo (opcional)"
                type="email"
                autoComplete="email"
                value={form.email}
                onChange={edit('email', (value) =>
                  setForm((values) => ({ ...values, email: value })),
                )}
                {...errorProps('email')}
              />
              <p className={hint}>Si se usa, no puede repetir el de otro socio.</p>
            </div>
          </div>
        </section>

        {phoneWarning && (
          <Advisory>
            Ya existe otro socio con el teléfono{' '}
            <b className="font-mono font-semibold text-text">{form.phone}</b>: puede
            ser un familiar. Se avisa, pero <b>no bloquea el alta</b>.
          </Advisory>
        )}

        {/* S19 — four required fields in one elevated group, not four loose
            controls. The select reuses Field's label/border/error contract. */}
        <section
          aria-labelledby="members-emergency-title"
          className="rounded-panel border border-line-strong bg-panel p-stack md:p-group"
        >
          <h2 id="members-emergency-title" className={blockTitle}>
            Contacto de emergencia
          </h2>
          <fieldset
            aria-labelledby="members-emergency-title"
            className="m-0 rounded-control bg-panel-2 p-stack md:p-group"
          >
            <legend className="px-tight text-label font-semibold tracking-[0.08em] text-muted uppercase">
              Obligatorio · los cuatro datos
            </legend>
            <div className="grid gap-stack md:grid-cols-2 md:gap-x-group">
              <Field
                id={IDS.emergency_contact_first_name}
                label="Nombres"
                type="text"
                autoComplete="off"
                required
                value={form.emergency_contact_first_name}
                onChange={edit('emergency_contact_first_name', (value) =>
                  setForm((values) => ({ ...values, emergency_contact_first_name: value })),
                )}
                {...errorProps('emergency_contact_first_name')}
              />
              <Field
                id={IDS.emergency_contact_last_name}
                label="Apellidos"
                type="text"
                autoComplete="off"
                required
                value={form.emergency_contact_last_name}
                onChange={edit('emergency_contact_last_name', (value) =>
                  setForm((values) => ({ ...values, emergency_contact_last_name: value })),
                )}
                {...errorProps('emergency_contact_last_name')}
              />
              <div className="font-mono [&_select]:font-mono">
                <Field
                  id={IDS.emergency_contact_phone}
                  label="Teléfono"
                  type="tel"
                  required
                  value={form.emergency_contact_phone}
                  onChange={edit('emergency_contact_phone', (value) =>
                    setForm((values) => ({ ...values, emergency_contact_phone: value })),
                  )}
                  {...errorProps('emergency_contact_phone')}
                />
              </div>
              <Field
                id={IDS.emergency_contact_relationship}
                label="Parentesco"
                as="select"
                required
                value={form.emergency_contact_relationship}
                onChange={edit('emergency_contact_relationship', (value) =>
                  setForm((values) => ({ ...values, emergency_contact_relationship: value })),
                )}
                suffix={
                  <svg
                    aria-hidden="true"
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-muted"
                  >
                    <path d="M7 10l5 5 5-5" />
                  </svg>
                }
                {...errorProps('emergency_contact_relationship')}
              >
                <option value="">Elegí una opción</option>
                <option value="Madre">Madre</option>
                <option value="Padre">Padre</option>
                <option value="Hermano/a">Hermano/a</option>
                <option value="Pareja">Pareja</option>
                <option value="Otro">Otro</option>
              </Field>
            </div>
          </fieldset>
        </section>

        <div className="mt-group flex flex-wrap items-center gap-stack">
          <button
            type="submit"
            disabled={busy || Boolean(created)}
            className="min-h-[36px] rounded-control bg-accent px-inset py-tight text-body font-semibold text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-45"
          >
            {busy ? 'Guardando…' : created ? 'Socio guardado' : 'Guardar socio'}
          </button>
          <Link
            to="/members"
            className="inline-flex min-h-[36px] items-center rounded-control border border-line-strong px-stack py-tight text-meta font-semibold text-text transition-colors hover:bg-panel-2"
          >
            Cancelar
          </Link>
          <span className="text-meta text-muted">
            Guardar no crea membresía: eso se hace desde el socio guardado.
          </span>
        </div>
      </form>
    </PageShell>
  )
}
