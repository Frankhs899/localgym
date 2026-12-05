import { expect, test } from '@playwright/test'

// T11 · Members listing (S1, S20, S24, S27). The API is stubbed exactly as the
// backend answers it: DRF's count/next/previous/results envelope at
// /api/members/?q=…, with /api/me/ deciding the role before the screen boots.
// Every assertion reads what a person sees (copy, rows, badges, buttons) or the
// browser's own reading of it (computed style, aria-current), never React state.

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

function member(index, overrides = {}) {
  return {
    id: index,
    first_name: 'María Fernanda',
    last_name: 'Rincón Peña',
    document_type: 'CC',
    document_number: `10234567${String(index).padStart(2, '0')}`,
    phone: '3104526781',
    email: 'mafernanda.rincon@gmail.com',
    is_active: true,
    ...overrides,
  }
}

function envelope(results, { count = results.length, next = null, previous = null } = {}) {
  return { count, next, previous, results }
}

async function boot(page, role = 'recepcion') {
  await page.route(
    (url) => url.pathname === '/api/me/',
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          ...BASE_USER,
          role,
          role_display: ROLES[role],
        }),
      }),
  )
}

async function stubMembers(page, handler) {
  await page.route(
    (url) => url.pathname === '/api/members/',
    (route) =>
      handler({
        route,
        url: new URL(route.request().url()),
        respond: (body, status = 200) =>
          route.fulfill({
            status,
            contentType: 'application/json',
            body: JSON.stringify(body),
          }),
      }),
  )
}

function openSearch(page) {
  return page.getByRole('searchbox', { name: 'Buscar socios' })
}

test('S20 · an empty or whitespace-only query shows the type-to-search state and fetches nothing', async ({
  page,
}) => {
  const calls = []
  await boot(page)
  await stubMembers(page, ({ route, respond }) => {
    calls.push(route.request().url())
    respond(envelope([]))
  })

  await page.goto('/members')
  await expect(page.getByRole('heading', { name: 'Escribí para buscar' })).toBeVisible()
  await expect(
    page.getByText(
      'La búsqueda vacía no devuelve resultados. Escribí al menos una letra de un nombre, apellidos o documento.',
      { exact: true },
    ),
  ).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  expect(calls).toEqual([])

  await openSearch(page).fill('   ')
  await expect(page.getByRole('heading', { name: 'Escribí para buscar' })).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  expect(calls).toEqual([])
})

test('S2 · booting with q in the URL hydrates the search with one request', async ({
  page,
}) => {
  const calls = []
  await boot(page)
  await stubMembers(page, ({ url, respond }) => {
    calls.push(url.search)
    respond(envelope([member(7, { first_name: 'Pedro', last_name: 'Pérez' })]))
  })

  await page.goto('/members?q=perez')
  await expect(openSearch(page)).toHaveValue('perez')
  await expect(page.locator('tbody tr')).toHaveCount(1)
  await expect(page.locator('tbody tr').first()).toContainText('Pedro Pérez')
  expect(calls).toEqual(['?q=perez'])
})

test('S2 · an empty q in the URL fetches nothing and shows the type-to-search state', async ({
  page,
}) => {
  const calls = []
  await boot(page)
  await stubMembers(page, ({ route, respond }) => {
    calls.push(route.request().url())
    respond(envelope([]))
  })

  await page.goto('/members?q=')
  await expect(openSearch(page)).toHaveValue('')
  await expect(page.getByRole('heading', { name: 'Escribí para buscar' })).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  expect(calls).toEqual([])
})

test('S3 · a whitespace-only q in the URL is shown but fetches nothing', async ({
  page,
}) => {
  const calls = []
  await boot(page)
  await stubMembers(page, ({ route, respond }) => {
    calls.push(route.request().url())
    respond(envelope([]))
  })

  await page.goto('/members?q=%20%20%20')
  await expect(openSearch(page)).toHaveValue('   ')
  await expect(page.getByRole('heading', { name: 'Escribí para buscar' })).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  expect(calls).toEqual([])
})

test('S2 · typing leaves the URL alone and Enter writes the submitted q once', async ({
  page,
}) => {
  const calls = []
  await boot(page)
  await stubMembers(page, ({ url, respond }) => {
    calls.push(url.search)
    respond(envelope([member(7, { first_name: 'Pedro', last_name: 'Pérez' })]))
  })

  await page.goto('/members')
  await openSearch(page).fill('perez')
  await expect(page.locator('tbody tr').first()).toContainText('Pedro Pérez')
  expect(new URL(page.url()).search).toBe('')
  expect(calls).toEqual(['?q=perez'])

  await openSearch(page).press('Enter')
  await expect(page).toHaveURL(/\?q=perez$/)
  await expect(openSearch(page)).toHaveValue('perez')
  expect(calls).toEqual(['?q=perez'])
})

test('S2 · back and forward restore the search carried by the URL', async ({ page }) => {
  const calls = []
  await boot(page)
  await stubMembers(page, ({ url, respond }) => {
    calls.push(url.search)
    respond(envelope([member(7, { first_name: 'Pedro', last_name: 'Pérez' })]))
  })

  await page.goto('/members?q=perez')
  await expect(page.locator('tbody tr').first()).toContainText('Pedro Pérez')
  await page.getByRole('link', { name: 'Membresías' }).click()
  await expect(
    page.getByText('Las pantallas de membresías estarán disponibles próximamente.'),
  ).toBeVisible()

  await page.goBack()
  await expect(openSearch(page)).toHaveValue('perez')
  await expect(page.locator('tbody tr').first()).toContainText('Pedro Pérez')
  expect(calls).toEqual(['?q=perez', '?q=perez'])

  await page.goForward()
  await expect(
    page.getByText('Las pantallas de membresías estarán disponibles próximamente.'),
  ).toBeVisible()
})

test('S1 · a search renders the returned rows and their contact data', async ({ page }) => {
  const seen = []
  await boot(page)
  await stubMembers(page, ({ url, respond }) => {
    seen.push(url.search)
    respond(
      envelope(
        [
          member(1),
          member(2, {
            first_name: 'Jhon Jairo',
            last_name: 'Valencia Ospina',
            document_type: 'CE',
            document_number: '452318',
            phone: '3152893402',
            email: 'jjvalencia79@gmail.com',
            is_active: false,
          }),
        ],
        { count: 16 },
      ),
    )
  })

  await page.goto('/members')
  await openSearch(page).fill('ar')
  const rows = page.locator('tbody tr')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('María Fernanda Rincón Peña')
  await expect(rows.first()).toContainText('mafernanda.rincon@gmail.com')
  await expect(rows.first()).toContainText('1023456701')
  await expect(rows.first()).toContainText('3104526781')
  await expect(rows.nth(1)).toContainText('Jhon Jairo Valencia Ospina')
  await expect(rows.nth(1)).toContainText('452318')
  await expect(page.getByText('16 socios coinciden')).toBeVisible()
  expect(seen).toContain('?q=ar')
})

test('S4 · the single-result line reads "1 socio coincide"', async ({ page }) => {
  await boot(page)
  await stubMembers(page, ({ respond }) =>
    respond(envelope([member(1)], { count: 1 })),
  )

  await page.goto('/members')
  await openSearch(page).fill('único')
  await expect(page.getByText('1 socio coincide', { exact: true })).toBeVisible()
  await expect(
    page.getByText('1 socio · página 1 de 1', { exact: true }),
  ).toBeVisible()
  await expect(page.getByText('1 socios coinciden', { exact: true })).toHaveCount(0)
  await expect(page.getByText('1 socio coinciden', { exact: true })).toHaveCount(0)
})

test('S1 · the listing says "N socios" when several members match', async ({
  page,
}) => {
  await boot(page)
  await stubMembers(page, ({ respond }) =>
    respond(envelope([member(1)], { count: 23 })),
  )

  await page.goto('/members')
  await openSearch(page).fill('varios')
  await expect(page.getByText('23 socios coinciden', { exact: true })).toBeVisible()
  await expect(
    page.getByText('23 socios · página 1 de 2', { exact: true }),
  ).toBeVisible()
})

test('S27 · the state is its own badge, never text concatenated into the cell', async ({
  page,
}) => {
  await boot(page)
  await stubMembers(page, ({ respond }) =>
    respond(
      envelope([
        member(1),
        member(2, { is_active: false }),
      ]),
    ),
  )

  await page.goto('/members')
  await openSearch(page).fill('ar')
  const stateCells = page.locator('tbody tr td[data-label="Estado"]')
  await expect(stateCells).toHaveCount(2)

  const active = stateCells.first().locator('span').filter({ hasText: /^Activo$/ })
  await expect(active).toHaveCount(1)
  await expect(active).toHaveText('Activo')
  expect((await stateCells.first().textContent()).trim()).toBe('Activo')
  const activeStyle = await active.evaluate((element) => {
    const style = getComputedStyle(element)
    return { display: style.display, radius: style.borderRadius }
  })
  expect(activeStyle.display).toBe('inline-flex')
  expect(activeStyle.radius).toBe('999px')

  const inactive = stateCells.nth(1).locator('span').filter({ hasText: /^Inactivo$/ })
  await expect(inactive).toHaveCount(1)
  await expect(inactive).toHaveText('Inactivo')
  expect((await stateCells.nth(1).textContent()).trim()).toBe('Inactivo')
})

test('S20 · pagination follows the envelope’s next and previous links', async ({ page }) => {
  const seen = []
  const firstPage = envelope([member(1, { first_name: 'Primera página' })], {
    count: 30,
    next: '/api/members/?q=ar&page=2',
  })
  const secondPage = envelope([member(2, { first_name: 'Segunda página' })], {
    count: 30,
    previous: '/api/members/?q=ar',
  })
  await boot(page)
  await stubMembers(page, ({ url, respond }) => {
    seen.push(url.search)
    respond(url.searchParams.get('page') === '2' ? secondPage : firstPage)
  })

  await page.goto('/members')
  await openSearch(page).fill('ar')
  await expect(page.locator('tbody tr').first()).toContainText('Primera página')
  await expect(page.getByRole('button', { name: /Anterior/ })).toBeDisabled()

  await page.getByRole('button', { name: /Siguiente/ }).click()
  await expect(page.locator('tbody tr').first()).toContainText('Segunda página')
  expect(seen).toContain('?q=ar&page=2')
  await expect(page.getByRole('button', { name: '2', exact: true })).toHaveAttribute(
    'aria-current',
    'page',
  )
  await expect(page.getByRole('button', { name: /Anterior/ })).toBeEnabled()

  await page.getByRole('button', { name: /Anterior/ }).click()
  await expect(page.locator('tbody tr').first()).toContainText('Primera página')
  expect(seen.filter((search) => search === '?q=ar').length).toBeGreaterThan(1)
})

test('S24 · profesor reads the listing without write affordances, recepción sees them', async ({
  page,
}) => {
  for (const role of ['profesor', 'recepcion']) {
    await boot(page, role)
    await stubMembers(page, ({ respond }) => respond(envelope([member(1)])))
    await page.goto('/members')
    await openSearch(page).fill('ar')
    await expect(page.locator('tbody tr')).toHaveCount(1)

    if (role === 'profesor') {
      await expect(
        page.getByText('Rol profesor: solo lectura.', { exact: false }),
      ).toBeVisible()
      await expect(
        page.getByText('Podés consultar el listado y la ficha.', { exact: false }),
      ).toBeVisible()
      await expect(page.getByText('Puedes consultar', { exact: false })).toHaveCount(0)
      await expect(page.getByRole('button', { name: /Nuevo socio/ })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Editar' })).toHaveCount(0)
      await expect(page.getByRole('button', { name: 'Dar de baja' })).toHaveCount(0)
    } else {
      await expect(
        page.getByText('Rol profesor: solo lectura.', { exact: false }),
      ).toHaveCount(0)
      await expect(page.getByRole('button', { name: /Nuevo socio/ })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Editar' })).toBeVisible()
      await expect(page.getByRole('button', { name: 'Dar de baja' })).toBeVisible()
    }
  }
})

test('S20 · no matches gives its own empty state and clears back to the type-to-search state', async ({
  page,
}) => {
  await boot(page)
  await stubMembers(page, ({ respond }) => respond(envelope([])))

  await page.goto('/members')
  await openSearch(page).fill('zuluaga')
  await expect(
    page.getByRole('heading', { name: /Ningún socio coincide con/ }),
  ).toBeVisible()
  await expect(page.getByText('“zuluaga”')).toBeVisible()
  await expect(
    page.getByText(
      'Revisá si hay tildes omitidas o probá con el apellido en vez del nombre. La búsqueda ignora acentos y mayúsculas.',
      { exact: true },
    ),
  ).toBeVisible()
  await expect(page.getByRole('table')).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Limpiar búsqueda y filtros' })).toBeVisible()

  await page.getByRole('button', { name: 'Limpiar búsqueda y filtros' }).click()
  await expect(openSearch(page)).toHaveValue('')
  await expect(page.getByRole('heading', { name: 'Escribí para buscar' })).toBeVisible()
})

test('S1 · a failing API request is visible instead of an empty listing', async ({
  page,
}) => {
  await boot(page)
  await stubMembers(page, ({ respond }) =>
    respond({ detail: 'No se pudo cargar el listado.' }, 500),
  )

  await page.goto('/members')
  await openSearch(page).fill('ar')
  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  await expect(alert).toHaveText('No se pudo cargar el listado.')
  await expect(page.getByRole('table')).toHaveCount(0)
})

test('S1 · on a phone the row becomes a labelled card and the state keeps its own badge', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await boot(page)
  await stubMembers(page, ({ respond }) => respond(envelope([member(1)])))

  await page.goto('/members')
  await openSearch(page).fill('ar')
  const row = page.locator('tbody tr')
  await expect(row).toHaveCount(1)

  const painting = await page.evaluate(() => {
    const style = (selector) => getComputedStyle(document.querySelector(selector))
    const stateCell = document.querySelector('tbody td[data-label="Estado"]')
    return {
      thead: style('thead').display,
      tbody: style('tbody').display,
      row: style('tbody tr').display,
      cell: style('tbody td').display,
      stateLabel: getComputedStyle(stateCell, '::before').content,
    }
  })
  expect(painting.thead).toBe('none')
  expect(painting.tbody).toBe('block')
  expect(painting.row).toBe('block')
  expect(painting.cell).toBe('block')
  expect(painting.stateLabel).toContain('Estado')
  await expect(row.locator('td[data-label="Estado"] span')).toHaveText('Activo')
})

test('preserve · the other sections keep their placeholder and PageShell’s default width', async ({
  page,
}) => {
  await boot(page)
  await page.goto('/memberships')
  await expect(
    page.getByText('Las pantallas de membresías estarán disponibles próximamente.'),
  ).toBeVisible()
  const width = await page
    .locator('section')
    .first()
    .evaluate((element) => getComputedStyle(element).maxWidth)
  expect(width).toBe('768px')
})
