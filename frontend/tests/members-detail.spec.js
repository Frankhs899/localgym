import { expect, test } from '@playwright/test'

// T11 · Members detalle y baja (S1, S4, S12, S14, S15, S21, S23-S25, S27).
// The stubs speak the backend's real shapes: a serialized member at
// /api/members/<pk>/, its photo bytes at /api/members/<pk>/photo/ (404 when
// absent), field errors keyed by serializer field, and a PATCH with only
// `is_active: false` for the baja. Every assertion reads what a person sees or
// what the browser actually sent — never React state.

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

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==',
  'base64',
)

function member(id, overrides = {}) {
  return {
    id,
    first_name: 'Juana',
    last_name: 'Pinzón Ardila',
    document_type: 'CC',
    document_number: '1028337465',
    birth_date: '1992-05-12',
    phone: '3174082936',
    email: 'juana.pinzon@gmail.com',
    emergency_contact_first_name: 'Carmen Elena',
    emergency_contact_last_name: 'Restrepo Vélez',
    emergency_contact_phone: '3104526781',
    emergency_contact_relationship: 'Madre',
    is_active: true,
    photo: null,
    created_by: 1,
    created_at: '2024-03-14T10:00:00Z',
    updated_by: 1,
    updated_at: '2024-03-14T10:00:00Z',
    ...overrides,
  }
}

function envelope(results) {
  return { count: results.length, next: null, previous: null, results }
}

async function boot(page, role = 'admin') {
  await page.route(
    (url) => url.pathname === '/api/me/',
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ...BASE_USER, role, role_display: ROLES[role] }),
      }),
  )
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

async function stubDetail(page, body, records = [], patchBody = body) {
  await page.route(
    (url) => url.pathname === '/api/members/42/',
    (route) => {
      const request = route.request()
      if (request.method() === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(body),
        })
      }
      records.push({
        method: request.method(),
        json: request.postDataJSON(),
        csrf: request.headers()['x-csrftoken'],
      })
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(patchBody),
      })
    },
  )
}

async function stubDetailError(page, records, status, body) {
  await page.route(
    (url) => url.pathname === '/api/members/42/',
    (route) => {
      const request = route.request()
      if (request.method() === 'GET') {
        return route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(member(42)),
        })
      }
      records.push({
        method: request.method(),
        json: request.postDataJSON(),
      })
      return route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify(body),
      })
    },
  )
}

async function stubPhoto(page, { getStatus = 200, postStatus = 200, postBody } = {}) {
  await page.route(
    (url) => url.pathname === '/api/members/42/photo/',
    (route) => {
      if (route.request().method() === 'GET') {
        return getStatus === 200
          ? route.fulfill({ status: 200, contentType: 'image/png', body: PNG })
          : route.fulfill({
              status: getStatus,
              contentType: 'application/json',
              body: JSON.stringify({ detail: 'No encontrado.' }),
            })
      }
      return route.fulfill({
        status: postStatus,
        contentType: 'application/json',
        body: JSON.stringify(postBody ?? member(42, { photo: '/api/members/42/photo/' })),
      })
    },
  )
}

function openDetail(page) {
  return page.goto('/members/42')
}

function dataRow(page, label) {
  return page.locator('dl > div').filter({ has: page.locator('dt', { hasText: label }) })
}

async function startEdit(page) {
  await page.getByRole('button', { name: 'Editar datos' }).click()
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeVisible()
}

test('S1/S27 · a listing row opens the selected ficha with the state as its own badge', async ({
  page,
}) => {
  await boot(page)
  await page.route(
    (url) => url.pathname === '/api/members/',
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(
          envelope([
            member(1, { first_name: 'Primera', last_name: 'Persona' }),
            member(42, { first_name: 'Juana', last_name: 'Pinzón Ardila' }),
          ]),
        ),
      }),
  )
  await stubDetail(page, member(42))
  await stubPhoto(page, { getStatus: 404 })

  await page.goto('/members')
  await page.getByRole('searchbox', { name: 'Buscar socios' }).fill('ju')
  const row = page.locator('tbody tr').filter({ hasText: 'Juana Pinzón Ardila' })
  await expect(row).toHaveCount(1)
  await row.click()

  await expect(page).toHaveURL(/\/members\/42$/)
  await expect(page.getByRole('heading', { name: 'Juana Pinzón Ardila' })).toBeVisible()
  await expect(page.getByText('Socio #42', { exact: false })).toBeVisible()
  await expect(dataRow(page, 'Documento')).toContainText('CC')
  await expect(dataRow(page, 'Documento')).toContainText('1028337465')
  await expect(dataRow(page, 'Nacimiento')).toContainText('1992-05-12')
  await expect(dataRow(page, 'Teléfono')).toContainText('3174082936')
  await expect(dataRow(page, 'Correo')).toContainText('juana.pinzon@gmail.com')
  await expect(dataRow(page, 'Contacto de emergencia')).toContainText('Carmen Elena')
  await expect(dataRow(page, 'Contacto de emergencia')).toContainText('Madre')
  await expect(dataRow(page, 'Contacto de emergencia')).toContainText('3104526781')

  const state = dataRow(page, 'Estado').locator('dd span')
  await expect(state).toHaveCount(1)
  await expect(state).toHaveText('Activo')
  expect((await dataRow(page, 'Estado').locator('dd').textContent()).trim()).toBe('Activo')
  const paint = await state.evaluate((element) => {
    const style = getComputedStyle(element)
    return { display: style.display, radius: style.borderRadius }
  })
  expect(paint.display).toBe('inline-flex')
  expect(paint.radius).toBe('999px')
})

test('S21 · the photo comes from the session-only endpoint; a 404 shows the placeholder', async ({
  page,
}) => {
  const gets = []
  await boot(page)
  await stubDetail(page, member(42, { photo: '/api/members/42/photo/' }))
  await page.route(
    (url) => url.pathname === '/api/members/42/photo/',
    (route) => {
      gets.push(route.request().method())
      return route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'No encontrado.' }),
      })
    },
  )

  await openDetail(page)
  await expect(page.getByText('Sin foto disponible.')).toBeVisible()
  await expect(page.locator('img[src*="/api/members/42/photo/"]')).toHaveCount(0)
  expect(gets).toContain('GET')
})

test('S21 · a present photo renders from the endpoint and a replacement is a multipart POST', async ({
  page,
}) => {
  const posts = []
  await boot(page)
  await stubDetail(page, member(42, { photo: '/api/members/42/photo/' }))
  await page.route(
    (url) => url.pathname === '/api/members/42/photo/',
    (route) => {
      if (route.request().method() === 'GET') {
        return route.fulfill({ status: 200, contentType: 'image/png', body: PNG })
      }
      const request = route.request()
      posts.push({
        contentType: request.headers()['content-type'],
        csrf: request.headers()['x-csrftoken'],
        body: request.postDataBuffer().toString(),
      })
      return route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(member(42, { photo: '/api/members/42/photo/' })),
      })
    },
  )

  await openDetail(page)
  const image = page.locator('img[src*="/api/members/42/photo/"]')
  await expect(image).toBeVisible()
  expect(await image.evaluate((element) => element.naturalWidth)).toBeGreaterThan(0)

  await page.locator('#member-detail-photo').setInputFiles({
    name: 'nuevo-retrato.png',
    mimeType: 'image/png',
    buffer: PNG,
  })
  await expect(page.getByRole('status').filter({ hasText: 'Foto reemplazada' })).toBeVisible()
  expect(posts).toHaveLength(1)
  expect(posts[0].contentType).toContain('multipart/form-data')
  expect(posts[0].csrf).toBe('test-csrf-token')
  expect(posts[0].body).toContain('nuevo-retrato.png')
  await expect(image).toBeVisible()
})

test('S21 · a failed upload says what failed and leaves the ficha intact', async ({ page }) => {
  const patches = []
  await boot(page)
  await stubDetail(page, member(42, { photo: '/api/members/42/photo/' }), patches)
  await page.route(
    (url) => url.pathname === '/api/members/42/photo/',
    (route) =>
      route.request().method() === 'GET'
        ? route.fulfill({ status: 200, contentType: 'image/png', body: PNG })
        : route.fulfill({
            status: 400,
            contentType: 'application/json',
            body: JSON.stringify({ photo: ['Formato no soportado.'] }),
          }),
  )

  await openDetail(page)
  await page.locator('#member-detail-photo').setInputFiles({
    name: 'mal.heic',
    mimeType: 'image/heic',
    buffer: Buffer.from('no es una imagen'),
  })

  const alert = page.getByRole('alert').filter({ hasText: 'Formato no soportado.' })
  await expect(alert).toBeVisible()
  await expect(alert).toContainText('La foto no se pudo reemplazar')
  await expect(dataRow(page, 'Documento')).toContainText('1028337465')
  await expect(dataRow(page, 'Teléfono')).toContainText('3174082936')
  await expect(page.locator('img[src*="/api/members/42/photo/"]')).toBeVisible()
  expect(patches).toEqual([])
})

test('S14/S23 · admin edits the document; recepción sees both document fields read-only', async ({
  page,
}) => {
  for (const role of ['admin', 'recepcion']) {
    const patches = []
    await boot(page, role)
    const saved = member(42, {
      document_type: role === 'admin' ? 'CE' : 'CC',
      document_number: role === 'admin' ? 'AB123456' : '1028337465',
      phone: role === 'admin' ? '3174082936' : '3001112233',
    })
    await stubDetail(page, saved, patches)
    await stubPhoto(page, { getStatus: 404 })

    await openDetail(page)
    await startEdit(page)
    const number = page.locator('#member-detail-document-number')

    if (role === 'admin') {
      await expect(number).toBeEditable()
      await expect(page.getByRole('group', { name: 'Tipo de documento' })).toBeVisible()
      await number.fill('AB123456')
      await page.getByRole('group', { name: 'Tipo de documento' }).getByRole('button', { name: 'CE' }).click()
    } else {
      await expect(number).toHaveAttribute('readonly', '')
      await expect(number).toHaveAttribute('aria-readonly', 'true')
      await expect(page.getByText('El documento lo edita un administrador', { exact: false })).toBeVisible()
      await expect(
        page.getByRole('group', { name: 'Tipo de documento' }),
      ).toHaveCount(0)
      const colour = await number.evaluate((node) => getComputedStyle(node).color)
      expect(colour).toBe('rgb(198, 203, 212)')
      await page.locator('#member-detail-phone').fill('3001112233')
    }

    await page.getByRole('button', { name: 'Guardar cambios' }).click()
    await expect(page.getByRole('button', { name: 'Editar datos' })).toBeVisible()
    expect(patches).toHaveLength(1)
    expect(patches[0].method).toBe('PATCH')
    if (role === 'admin') {
      expect(patches[0].json).toMatchObject({
        document_type: 'CE',
        document_number: 'AB123456',
      })
      await expect(dataRow(page, 'Documento')).toContainText('AB123456')
      await expect(dataRow(page, 'Documento')).toContainText('CE')
    } else {
      expect(patches[0].json).not.toHaveProperty('document_number')
      expect(patches[0].json).not.toHaveProperty('document_type')
      expect(patches[0].json).toMatchObject({ phone: '3001112233' })
    }
  }
})

test('S23 · a backend 403 is shown on the document fields, never as a generic failure', async ({
  page,
}) => {
  const patches = []
  await boot(page, 'recepcion')
  await stubDetailError(page, patches, 403, {
    document_number: ['Solo un administrador puede cambiar el número de documento.'],
    document_type: ['Solo un administrador puede cambiar el tipo de documento.'],
  })
  await stubPhoto(page, { getStatus: 404 })

  await openDetail(page)
  await startEdit(page)
  await page.locator('#member-detail-phone').fill('3001112233')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  const numberError = page.locator('#member-detail-document-number-error')
  const typeError = page.locator('#member-detail-document-type-error')
  await expect(numberError).toHaveText('Solo un administrador puede cambiar el número de documento.')
  await expect(typeError).toHaveText('Solo un administrador puede cambiar el tipo de documento.')
  expect(await page.locator('#member-detail-document-number').getAttribute('aria-invalid')).toBe('true')
  expect(await page.locator('#member-detail-document-type').getAttribute('aria-invalid')).toBe('true')
  await expect(page.getByRole('alert')).toHaveCount(2)
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeVisible()
  await expect(page.locator('#member-detail-phone')).toHaveValue('3001112233')
  expect(patches).toHaveLength(1)
})

test('S4/S15 · the baja modal owns its scrim, inerts the background and closes safely', async ({
  page,
}) => {
  const patches = []
  await boot(page, 'recepcion')
  await stubDetail(page, member(42), patches)
  await stubPhoto(page, { getStatus: 404 })

  await openDetail(page)
  const trigger = page.getByRole('button', { name: 'Dar de baja' })
  await expect(trigger).toBeVisible()
  await trigger.click()

  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await expect(dialog).toHaveAttribute('aria-modal', 'true')
  await expect(dialog.getByRole('heading', { name: /Dar de baja a Juana Pinzón Ardila/ })).toBeVisible()
  await expect(
    dialog.getByText(
      'El socio pasa a inactivo y sigue apareciendo en el listado con su estado. La foto y sus datos se conservan.',
      { exact: true },
    ),
  ).toBeVisible()
  await expect(dialog.getByText('puede volverse a activar', { exact: false })).toHaveCount(0)
  await expect(page.getByText('eliminar', { exact: false })).toHaveCount(0)

  const veil = page.locator('.deactivate-scrim')
  await expect(veil).toHaveCount(1)
  expect(await veil.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
    'rgba(4, 6, 9, 0.55)',
  )
  expect(
    await page.evaluate(() => document.getElementById('root').inert),
  ).toBe(true)

  const cancel = dialog.getByRole('button', { name: 'Cancelar' })
  await expect(cancel).toBeFocused()
  await page.keyboard.press('Tab')
  const confirm = dialog.getByRole('button', { name: 'Dar de baja' })
  await expect(confirm).toBeFocused()
  expect(await confirm.evaluate((element) => getComputedStyle(element).color)).toBe(
    'rgb(255, 122, 110)',
  )

  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  expect(await page.evaluate(() => document.getElementById('root').inert)).toBe(false)
  await expect(trigger).toBeFocused()
  expect(patches).toEqual([])

  await trigger.click()
  await dialog.getByRole('button', { name: 'Cancelar' }).click()
  await expect(dialog).toHaveCount(0)
  await expect(trigger).toBeFocused()
  expect(patches).toEqual([])
})

test('S4/S12/S25 · only the explicit confirmation deactivates and the ficha stays', async ({
  page,
}) => {
  const patches = []
  const methods = []
  page.on('request', (request) => methods.push(request.method()))
  await boot(page, 'admin')
  await stubDetail(page, member(42), patches, member(42, { is_active: false }))
  await stubPhoto(page, { getStatus: 404 })

  await openDetail(page)
  await page.getByRole('button', { name: 'Dar de baja' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Dar de baja' }).click()

  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await page.evaluate(() => document.getElementById('root').inert)).toBe(false)
  await expect(page).toHaveURL(/\/members\/42$/)
  await expect(page.getByRole('heading', { name: 'Juana Pinzón Ardila' })).toBeVisible()
  await expect(dataRow(page, 'Documento')).toContainText('1028337465')
  const state = dataRow(page, 'Estado').locator('dd span')
  await expect(state).toHaveText('Inactivo')
  expect(patches).toHaveLength(1)
  expect(patches[0]).toEqual({
    method: 'PATCH',
    json: { is_active: false },
    csrf: 'test-csrf-token',
  })
  expect(methods).not.toContain('DELETE')
})

test('S24 · profesor reads the ficha with no edit, photo or baja affordance', async ({
  page,
}) => {
  await boot(page, 'profesor')
  await stubDetail(page, member(42))
  await stubPhoto(page, { getStatus: 404 })

  await openDetail(page)
  await expect(page.getByRole('heading', { name: 'Juana Pinzón Ardila' })).toBeVisible()
  await expect(page.getByText('Rol profesor: solo lectura.', { exact: false })).toBeVisible()
  await expect(page.getByText('Podés consultar el listado y la ficha.', { exact: false })).toBeVisible()
  await expect(page.getByText('Puedes consultar', { exact: false })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Editar datos' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Dar de baja' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Reemplazar foto' })).toHaveCount(0)
  await expect(page.locator('input[type="file"]')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toHaveCount(0)
})

test('S8-S19 · a failed field save keeps the typed values and shows the error on its field', async ({
  page,
}) => {
  const patches = []
  await boot(page, 'admin')
  await stubDetailError(page, patches, 400, { phone: ['Número de teléfono inválido.'] })
  await stubPhoto(page, { getStatus: 404 })

  await openDetail(page)
  await startEdit(page)
  await page.locator('#member-detail-phone').fill('3001112233')
  await page.locator('#member-detail-first-name').fill('Juana Corregida')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  const error = page.locator('#member-detail-phone-error')
  await expect(error).toHaveText('Número de teléfono inválido.')
  expect(await page.locator('#member-detail-phone').getAttribute('aria-invalid')).toBe('true')
  expect(await page.locator('#member-detail-phone').getAttribute('aria-describedby')).toBe(
    'member-detail-phone-error',
  )
  await expect(page.locator('#member-detail-phone')).toHaveValue('3001112233')
  await expect(page.locator('#member-detail-first-name')).toHaveValue('Juana Corregida')
  await expect(page.getByRole('status')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeVisible()
  expect(patches).toHaveLength(1)
  expect(patches[0].json.phone).toBe('3001112233')
  expect(patches[0].json).not.toHaveProperty('is_active')

  // Discarding the failed edit returns to the untouched ficha.
  await page.getByRole('button', { name: 'Cancelar' }).click()
  await expect(dataRow(page, 'Estado').locator('dd span')).toHaveText('Activo')
  await expect(dataRow(page, 'Teléfono')).toContainText('3174082936')
})

test('S1/S4 · emptying the email sends an empty PATCH and the card shows a dash', async ({
  page,
}) => {
  const patches = []
  await boot(page)
  await stubDetail(page, member(42), patches, member(42, { email: '' }))
  await stubPhoto(page, { getStatus: 404 })

  await openDetail(page)
  await startEdit(page)
  const email = page.locator('#member-detail-email')
  await expect(email).toHaveValue('juana.pinzon@gmail.com')
  await email.fill('')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  await expect(page.getByRole('button', { name: 'Editar datos' })).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'Datos guardados.' })).toBeVisible()
  await expect(dataRow(page, 'Correo').locator('dd')).toHaveText('—')
  expect(patches).toHaveLength(1)
  expect(patches[0].method).toBe('PATCH')
  expect(patches[0].json).toHaveProperty('email', '')
})

test('S3/S4 · a whitespace-only email is sent as an empty string', async ({ page }) => {
  const patches = []
  await boot(page)
  await stubDetail(page, member(42), patches, member(42, { email: '' }))
  await stubPhoto(page, { getStatus: 404 })

  await openDetail(page)
  await startEdit(page)
  const email = page.locator('#member-detail-email')
  await email.fill('   ')
  await expect(email).toHaveValue('')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  await expect(dataRow(page, 'Correo').locator('dd')).toHaveText('—')
  expect(patches).toHaveLength(1)
  expect(patches[0].json).toHaveProperty('email', '')
})

test('S4 · a valid email still saves and appears on the card', async ({ page }) => {
  const patches = []
  const saved = member(42, { email: 'nueva.pinzon@example.com' })
  await boot(page)
  await stubDetail(page, member(42), patches, saved)
  await stubPhoto(page, { getStatus: 404 })

  await openDetail(page)
  await startEdit(page)
  await page.locator('#member-detail-email').fill('nueva.pinzon@example.com')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  await expect(page.getByRole('button', { name: 'Editar datos' })).toBeVisible()
  await expect(dataRow(page, 'Correo').locator('dd')).toHaveText('nueva.pinzon@example.com')
  expect(patches).toHaveLength(1)
  expect(patches[0].json).toHaveProperty('email', 'nueva.pinzon@example.com')
})

test('S4 · a backend email error marks the field and shows no saved banner', async ({
  page,
}) => {
  const patches = []
  await boot(page)
  await stubDetailError(page, patches, 400, {
    email: ['Introduzca una dirección de correo electrónico válida.'],
  })
  await stubPhoto(page, { getStatus: 404 })

  await openDetail(page)
  await startEdit(page)
  const email = page.locator('#member-detail-email')
  await email.fill('correo-invalido')
  await page.getByRole('button', { name: 'Guardar cambios' }).click()

  const error = page.locator('#member-detail-email-error')
  await expect(error).toHaveText('Introduzca una dirección de correo electrónico válida.')
  expect(await email.getAttribute('aria-invalid')).toBe('true')
  expect(await email.getAttribute('aria-describedby')).toBe('member-detail-email-error')
  await expect(page.getByRole('status').filter({ hasText: 'Datos guardados.' })).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Guardar cambios' })).toBeVisible()
  expect(patches).toHaveLength(1)
  expect(patches[0].json).toHaveProperty('email', 'correo-invalido')
})
