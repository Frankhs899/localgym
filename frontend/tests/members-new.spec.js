import { expect, test } from '@playwright/test'

// T11 · Members alta (S8-S19, S21, S23, S24). The API is stubbed with the shapes
// the backend actually returns: a 201 member body (optionally with the
// top-level `warnings` key from L10), 400 field errors keyed by serializer
// field, and a separate multipart POST to /api/members/<id>/photo/. Every
// assertion reads what a person sees or what the browser actually sent — never
// React state. The values below are deliberately NOT normalized: the backend
// owns separators, uppercasing and age, so the form must forward them as typed.
// S5/S6 (unit C): DRF writes the required-field copy, and every create ends on
// the new member's card with one shared notice handed over by navigation state.

const BASE_USER = {
  id: 1,
  username: 'ana',
  first_name: 'Ana',
  last_name: 'Gómez',
}

const ROLES = {
  admin: 'Administradora',
  recepcion: 'Recepción',
  profesor: 'Profesor',
}

const VALID = {
  first_name: 'Juana',
  last_name: 'Pinzón Ardila',
  document_number: '1.028.337.465',
  birth_date: '1992-05-12',
  phone: '317 408 2936',
  email: 'juana.pinzon@gmail.com',
  emergency_contact_first_name: 'Carmen Elena',
  emergency_contact_last_name: 'Restrepo Vélez',
  emergency_contact_phone: '310 452 6781',
  emergency_contact_relationship: 'Madre',
}

const INPUTS = {
  first_name: '#members-first-name',
  last_name: '#members-last-name',
  document_number: '#members-document-number',
  birth_date: '#members-birth-date',
  phone: '#members-phone',
  email: '#members-email',
  emergency_contact_first_name: '#members-emergency-contact-first-name',
  emergency_contact_last_name: '#members-emergency-contact-last-name',
  emergency_contact_phone: '#members-emergency-contact-phone',
}

function createdMember(overrides = {}) {
  return {
    id: 42,
    ...VALID,
    document_type: 'CC',
    is_active: true,
    photo: null,
    ...overrides,
  }
}

async function boot(page, role = 'recepcion') {
  await page.route(
    (url) => url.pathname === '/api/me/',
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...BASE_USER, role, role_display: ROLES[role] }),
      }),
  )
  // Writes ask the same CSRF endpoint the real api client uses. Without the
  // cookie the POST would be a harness failure, not a screen behaviour.
  await page.route(
    (url) => url.pathname === '/api/auth/csrf/',
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        headers: { 'Set-Cookie': 'csrftoken=test-csrf-token; Path=/' },
        body: '{}',
      }),
  )
}

async function stubCreate(page, handler) {
  await page.route(
    (url) => url.pathname === '/api/members/',
    (route) =>
      handler({
        route,
        respond: (body, status = 201) =>
          route.fulfill({
            status,
            contentType: 'application/json',
            body: JSON.stringify(body),
          }),
      }),
  )
}

async function stubPhoto(page, handler) {
  await page.route(
    (url) => url.pathname === '/api/members/42/photo/',
    (route) =>
      handler({
        route,
        respond: (body, status = 200) =>
          route.fulfill({
            status,
            contentType: 'application/json',
            body: JSON.stringify(body),
          }),
      }),
  )
}

async function stubDetail(page, body = createdMember()) {
  await page.route(
    (url) => url.pathname === '/api/members/42/',
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(body),
      }),
  )
}

async function fillForm(page, values = VALID) {
  await expect(page.getByRole('heading', { name: 'Nuevo socio' })).toBeVisible()
  for (const [key, selector] of Object.entries(INPUTS)) {
    await page.locator(selector).fill(values[key] ?? '')
  }
  await page
    .getByRole('combobox', { name: 'Parentesco' })
    .selectOption(values.emergency_contact_relationship || 'Madre')
}

function openForm(page) {
  return page.goto('/members/new')
}

test('S8-S19 · a create sends the typed values untouched and shows the outcome on the ficha', async ({
  page,
}) => {
  const posted = []
  await boot(page)
  await stubDetail(page)
  await stubCreate(page, ({ route, respond }) => {
    posted.push({
      json: route.request().postDataJSON(),
      contentType: route.request().headers()['content-type'],
      csrf: route.request().headers()['x-csrftoken'],
    })
    respond(createdMember())
  })

  await openForm(page)
  await fillForm(page)
  await page.getByRole('button', { name: 'Guardar socio' }).click()

  await expect(page).toHaveURL(/\/members\/42$/)
  await expect(page.getByRole('heading', { name: 'Juana Pinzón Ardila' })).toBeVisible()
  const status = page.getByRole('status').filter({ hasText: 'Socio creado' })
  await expect(status).toContainText('Socio creado')
  await expect(status).toContainText('Juana Pinzón Ardila')
  expect(posted).toHaveLength(1)
  expect(posted[0].json).toEqual({ ...VALID, document_type: 'CC' })
  expect(posted[0].contentType).toContain('application/json')
  expect(posted[0].csrf).toBe('test-csrf-token')
})

test('S8/S16/S19 · backend field errors land beside their own field and typed values survive', async ({
  page,
}) => {
  const posted = []
  await boot(page)
  await stubCreate(page, ({ route, respond }) => {
    posted.push(route.request().postDataJSON())
    respond(
      {
        document_number: [
          'Ya existe un socio con este tipo y número de documento.',
        ],
        birth_date: ['El socio debe tener al menos 18 años.'],
      },
      400,
    )
  })

  await openForm(page)
  await fillForm(page)
  await page.getByRole('button', { name: 'Guardar socio' }).click()

  const docError = page.locator('#members-document-number-error')
  const dateError = page.locator('#members-birth-date-error')
  await expect(docError).toHaveText(
    'Ya existe un socio con este tipo y número de documento.',
  )
  await expect(dateError).toHaveText('El socio debe tener al menos 18 años.')
  await expect(page.getByRole('alert')).toHaveCount(2)
  expect(await page.locator('#members-document-number').getAttribute('aria-describedby')).toBe(
    'members-document-number-error',
  )
  expect(await page.locator('#members-birth-date').getAttribute('aria-invalid')).toBe('true')
  expect(await docError.evaluate((node) => getComputedStyle(node).color)).toBe(
    'rgb(255, 122, 110)',
  )

  for (const [key, selector] of Object.entries(INPUTS)) {
    await expect(page.locator(selector)).toHaveValue(VALID[key])
  }
  await expect(page).toHaveURL(/\/members\/new$/)
  await expect(page.getByRole('status')).toHaveCount(0)
  expect(posted).toHaveLength(1)
})

test('S16 · a duplicate-phone warning is a visible non-blocking notice, not a failed create', async ({
  page,
}) => {
  const posted = []
  await boot(page)
  await stubDetail(page)
  await stubCreate(page, ({ route, respond }) => {
    posted.push(route.request().postDataJSON())
    respond(
      createdMember({
        warnings: { phone: ['Otro socio ya usa este número de teléfono.'] },
      }),
    )
  })

  await openForm(page)
  await fillForm(page)
  await page.getByRole('button', { name: 'Guardar socio' }).click()

  await expect(page).toHaveURL(/\/members\/42$/)
  const notice = page.getByRole('status').filter({ hasText: 'Ya existe otro socio' })
  await expect(notice).toBeVisible()
  await expect(notice).toContainText('317 408 2936')
  await expect(notice).toContainText('no bloquea el alta')
  await expect(
    page.getByRole('status').filter({ hasText: 'Socio creado' }),
  ).toContainText('Socio creado')
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(posted).toHaveLength(1)
})

test('S21 · a photo is uploaded after the create and a failed upload does not undo it', async ({
  page,
}) => {
  const calls = []
  await boot(page)
  await stubDetail(page)
  await stubCreate(page, ({ respond }) => {
    calls.push('create')
    respond(createdMember())
  })
  await stubPhoto(page, ({ route, respond }) => {
    calls.push('photo')
    expect(route.request().method()).toBe('POST')
    expect(route.request().headers()['content-type']).toContain('multipart/form-data')
    expect(route.request().postDataBuffer().toString()).toContain('retrato.txt')
    respond(createdMember())
  })

  await openForm(page)
  await fillForm(page)
  await page.locator('input[type="file"]').setInputFiles({
    name: 'retrato.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('retrato de prueba'),
  })
  await page.getByRole('button', { name: 'Guardar socio' }).click()

  await expect(page).toHaveURL(/\/members\/42$/)
  await expect(
    page.getByRole('status').filter({ hasText: 'Socio creado' }),
  ).toContainText('Socio creado')
  expect(calls).toEqual(['create', 'photo'])
})

test('S21 · when the photo upload fails the member still exists and the screen says so', async ({
  page,
}) => {
  const calls = []
  await boot(page)
  await stubDetail(page)
  await stubCreate(page, ({ respond }) => {
    calls.push('create')
    respond(createdMember())
  })
  await stubPhoto(page, ({ respond }) => {
    calls.push('photo')
    respond({ detail: 'Foto rechazada.' }, 400)
  })

  await openForm(page)
  await fillForm(page)
  await page.locator('input[type="file"]').setInputFiles({
    name: 'retrato.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('retrato de prueba'),
  })
  await page.getByRole('button', { name: 'Guardar socio' }).click()

  await expect(page).toHaveURL(/\/members\/42$/)
  const status = page.getByRole('status').filter({ hasText: 'Socio creado' })
  await expect(status).toContainText('Socio creado')
  await expect(status).toContainText('foto no se pudo subir')
  await expect(page.getByRole('alert')).toHaveCount(0)
  expect(calls).toEqual(['create', 'photo'])
})

// The empty form posts '' values, so DRF's `es` catalog writes the blank message
// (and the date-format message for birth_date) — never the old client literal
// 'Este dato es obligatorio.'. Nine field errors, one request.
const BLANK_MESSAGE = 'Este campo no puede estar en blanco.'
const BLANK_DATE_MESSAGE =
  'Fecha con formato erróneo. Use uno de los siguientes formatos en su lugar: YYYY-MM-DD.'

test('S5 · an empty submit asks the backend once and shows its per-field messages', async ({
  page,
}) => {
  const posted = []
  await boot(page)
  await stubCreate(page, ({ route, respond }) => {
    posted.push(route.request().postDataJSON())
    respond(
      {
        first_name: [BLANK_MESSAGE],
        last_name: [BLANK_MESSAGE],
        document_number: [BLANK_MESSAGE],
        birth_date: [BLANK_DATE_MESSAGE],
        phone: [BLANK_MESSAGE],
        emergency_contact_first_name: [BLANK_MESSAGE],
        emergency_contact_last_name: [BLANK_MESSAGE],
        emergency_contact_phone: [BLANK_MESSAGE],
        emergency_contact_relationship: [BLANK_MESSAGE],
      },
      400,
    )
  })

  await openForm(page)
  // Immediate guidance still lives on the screen before the submit.
  await expect(page.getByText('CC: 5 a 10 dígitos', { exact: false })).toBeVisible()
  await expect(page.getByText('10 dígitos que empiezan con 3', { exact: false })).toBeVisible()
  await expect(page.getByText('mayores de 18 años', { exact: false })).toBeVisible()
  await expect(page.getByText('Obligatorio · los cuatro datos')).toBeVisible()
  expect(await page.locator('form').getAttribute('novalidate')).not.toBe(null)

  await page.getByRole('button', { name: 'Guardar socio' }).click()

  for (const key of Object.keys(INPUTS).filter((key) => key !== 'email')) {
    const errorId = `${INPUTS[key].slice(1)}-error`
    const message = key === 'birth_date' ? BLANK_DATE_MESSAGE : BLANK_MESSAGE
    await expect(page.locator(`#${errorId}`)).toHaveText(message)
    expect(await page.locator(INPUTS[key]).getAttribute('aria-invalid')).toBe('true')
    expect(await page.locator(INPUTS[key]).getAttribute('aria-describedby')).toBe(errorId)
  }
  await expect(page.locator('#members-emergency-contact-relationship-error')).toHaveText(
    BLANK_MESSAGE,
  )
  await expect(page.getByRole('alert')).toHaveCount(9)
  await expect(page.locator('#members-email-error')).toHaveCount(0)
  expect(await page.locator('#members-email').getAttribute('aria-invalid')).toBe(null)
  await expect(page.getByText('Este dato es obligatorio.')).toHaveCount(0)
  await expect(page).toHaveURL(/\/members\/new$/)
  expect(posted).toHaveLength(1)
  expect(posted[0]).not.toHaveProperty('email')
})

test('S24 · profesor cannot reach the form; admin and recepcion can', async ({ page }) => {
  const posted = []
  await boot(page, 'profesor')
  await stubCreate(page, ({ route, respond }) => {
    posted.push(route.request().url())
    respond(createdMember())
  })

  await openForm(page)
  await expect(page.getByRole('heading', { name: 'Sin permiso' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Nuevo socio' })).toHaveCount(0)
  await expect(page.locator('input[type="file"]')).toHaveCount(0)
  expect(posted).toEqual([])
})

test('S24 · a role allowed to write reaches every section of the form', async ({ page }) => {
  await boot(page, 'admin')
  await openForm(page)
  await expect(page.getByRole('heading', { name: 'Nuevo socio' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Tipo de documento' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Contacto de emergencia' })).toBeVisible()
  await expect(page.locator('input[type="file"]')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Guardar socio' })).toBeVisible()
})

test('S4 · creating without email still omits the key from the POST', async ({ page }) => {
  const posted = []
  await boot(page)
  await stubDetail(page)
  await stubCreate(page, ({ route, respond }) => {
    posted.push(route.request().postDataJSON())
    respond(createdMember({ email: '' }))
  })

  await openForm(page)
  await fillForm(page, { ...VALID, email: '' })
  await page.getByRole('button', { name: 'Guardar socio' }).click()

  await expect(page).toHaveURL(/\/members\/42$/)
  await expect(
    page.getByRole('status').filter({ hasText: 'Socio creado' }),
  ).toContainText('Socio creado')
  expect(posted).toHaveLength(1)
  expect(posted[0]).not.toHaveProperty('email')
})

test('S6 · a plain create lands on the new member card with the shared success copy', async ({
  page,
}) => {
  const posted = []
  await boot(page)
  await stubCreate(page, ({ route, respond }) => {
    posted.push(route.request().postDataJSON())
    respond(createdMember())
  })
  // The card's own GET carries a normalized document: the notice must show the
  // value the create handed over, not a recomputation from the ficha.
  await stubDetail(page, createdMember({ document_number: '1028337465' }))

  await openForm(page)
  await fillForm(page)
  await page.getByRole('button', { name: 'Guardar socio' }).click()

  await expect(page).toHaveURL(/\/members\/42$/)
  await expect(page.getByRole('heading', { name: 'Juana Pinzón Ardila' })).toBeVisible()
  const status = page.getByRole('status').filter({ hasText: 'Socio creado' })
  await expect(status).toContainText('Socio creado:')
  await expect(status).toContainText('Juana Pinzón Ardila')
  await expect(status).toContainText('1.028.337.465')
  await expect(page.getByRole('status').filter({ hasText: 'Ya existe otro socio' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Guardar socio' })).toHaveCount(0)
  expect(posted).toHaveLength(1)
})

test('S6 · a duplicate-phone warning is handed to the card as a non-blocking advisory', async ({
  page,
}) => {
  const posted = []
  await boot(page)
  await stubCreate(page, ({ route, respond }) => {
    posted.push(route.request().postDataJSON())
    respond(
      createdMember({
        warnings: { phone: ['Otro socio ya usa este número de teléfono.'] },
      }),
    )
  })
  await stubDetail(page)

  await openForm(page)
  await fillForm(page)
  await page.getByRole('button', { name: 'Guardar socio' }).click()

  await expect(page).toHaveURL(/\/members\/42$/)
  const notice = page.getByRole('status').filter({ hasText: 'Ya existe otro socio' })
  await expect(notice).toBeVisible()
  await expect(notice).toContainText('317 408 2936')
  await expect(notice).toContainText('no bloquea el alta')
  const status = page.getByRole('status').filter({ hasText: 'Socio creado' })
  await expect(status).toContainText('Socio creado:')
  await expect(status).toContainText('Juana Pinzón Ardila')
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Guardar socio' })).toHaveCount(0)
  expect(posted).toHaveLength(1)
})

test('S6 · a failed photo upload still lands on the card with the same success copy', async ({
  page,
}) => {
  const calls = []
  await boot(page)
  await stubCreate(page, ({ respond }) => {
    calls.push('create')
    respond(createdMember())
  })
  await stubPhoto(page, ({ respond }) => {
    calls.push('photo')
    respond({ detail: 'Foto rechazada.' }, 400)
  })
  await stubDetail(page)

  await openForm(page)
  await fillForm(page)
  await page.locator('input[type="file"]').setInputFiles({
    name: 'retrato.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('retrato de prueba'),
  })
  await page.getByRole('button', { name: 'Guardar socio' }).click()

  await expect(page).toHaveURL(/\/members\/42$/)
  const status = page.getByRole('status').filter({ hasText: 'Socio creado' })
  await expect(status).toContainText('Socio creado:')
  await expect(status).toContainText('Juana Pinzón Ardila')
  await expect(status).toContainText('La foto no se pudo subir, pero el socio sí quedó creado.')
  await expect(page.getByRole('status').filter({ hasText: 'Ya existe otro socio' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Guardar socio' })).toHaveCount(0)
  expect(calls).toEqual(['create', 'photo'])
})
