import { expect, test } from '@playwright/test'

// T5 · Route contract (S6; verifier advisory 1 and 2). The routes in
// `App.jsx` and `sections.js` are code-facing names, so a revert to `/socios`
// would still pass a suite that only probes the screens by name. This probe
// asserts through the public interface only: the URL bar and the screen each
// route must render, with a stubbed `/api/me/` so no backend is needed. It
// keeps its own stubs and helpers — no shared mutable state with the other
// specs — and pins both halves of the contract: every path the app produces
// reaches its screen, and every retired path reaches no screen at all.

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

function envelope(results, { count = results.length } = {}) {
  return { count, next: null, previous: null, results }
}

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

function stubList(page, handler) {
  return page.route(
    (url) => url.pathname === '/api/members/',
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(handler()),
      }),
  )
}

function stubDetail(page, body) {
  return page.route(
    (url) => url.pathname === '/api/members/42/',
    (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(body),
      }),
  )
}

// The `*` catch-all replaces the URL with `/`; the base URL is fixed by
// `playwright.config.js` (127.0.0.1:4173), so the retired-path assertion can be
// exact instead of a permissive regex.
const HOME_URL = 'http://127.0.0.1:4173/'
const HOME_HEADING = 'Hola, Ana Gómez'

test('S6 · every route the app produces reaches its screen', async ({ page }) => {
  // Each route exists in exactly two places — the route table and the menu
  // data (`sections.js` SECTIONS / `App.jsx` Routes) — so this walks every
  // path either names and asserts the screen it must land on. The screens
  // reached below keep their data stubbed the way the backend answers.
  await boot(page)
  await stubList(page, () => envelope([member(1)]))
  await stubDetail(page, member(42))

  await page.goto('/')
  await expect(page.getByRole('heading', { name: HOME_HEADING })).toBeVisible()

  await page.goto('/members')
  await expect(page.getByRole('searchbox', { name: 'Buscar socios' })).toBeVisible()
  await expect(page).toHaveURL(/\/members$/)

  // The static segment must keep winning over /members/:id, or "new" would
  // read as a member id and paint the detail screen instead of the form.
  await page.goto('/members/new')
  await expect(page.getByRole('button', { name: 'Guardar socio' })).toBeVisible()
  await expect(page).toHaveURL(/\/members\/new$/)

  await page.goto('/members/42')
  await expect(page.getByRole('heading', { name: 'Juana Pinzón Ardila' })).toBeVisible()
  await expect(page).toHaveURL(/\/members\/42$/)

  await page.goto('/profile')
  await expect(page.locator('#profile-current')).toBeVisible()
  await expect(page).toHaveURL(/\/profile$/)

  const placeholders = [
    ['/memberships', 'Las pantallas de membresías estarán disponibles próximamente.'],
    ['/payments', 'Las pantallas de pagos estarán disponibles próximamente.'],
    ['/dashboard', 'Las pantallas de dashboard estarán disponibles próximamente.'],
  ]
  for (const [path, text] of placeholders) {
    await page.goto(path)
    await expect(page.getByText(text)).toBeVisible()
    await expect(page).toHaveURL(new RegExp(`${path}$`))
  }
})

test('S6 · /backups renders its placeholder for admin', async ({ page }) => {
  // /backups is the one section whose route contract excludes recepción, so
  // it boots under admin and still shows the section screen.
  await boot(page, 'admin')
  await page.goto('/backups')
  await expect(page.getByRole('heading', { name: 'Respaldos' })).toBeVisible()
  await expect(
    page.getByText('Las pantallas de respaldos estarán disponibles próximamente.'),
  ).toBeVisible()
  await expect(page).toHaveURL(/\/backups$/)
})

test('S6 · retired paths no longer reach a screen', async ({ page }) => {
  // No redirect exists for the old paths ("renombrar sin más", L2): each one
  // must fall to the `*` catch-all, which replaces the URL with `/` and never
  // paints a retired screen. The member data stays stubbed so a silent alias
  // to the detail route could not pass by failing its own fetch.
  const retired = [
    '/socios',
    '/socios/nuevo',
    '/socios/42',
    '/perfil',
    '/membresias',
    '/pagos',
    '/respaldos',
  ]
  await boot(page)
  await stubList(page, () => envelope([member(1)]))
  await stubDetail(page, member(42))

  for (const path of retired) {
    await page.goto(path)
    await expect(page, `${path} must fall through to home`).toHaveURL(HOME_URL)
    await expect(page.getByRole('heading', { name: HOME_HEADING })).toBeVisible()
  }
})

test('S6 · /members/new stays closed to a role without write permission', async ({
  page,
}) => {
  // MEMBER_WRITE_ROLES, not the URL, decides the alta route: typing the path
  // as profesor must paint the "Sin permiso" screen in place, with no form to
  // submit, exactly as before the rename.
  await boot(page, 'profesor')
  await page.goto('/members/new')
  await expect(page.getByRole('heading', { name: 'Sin permiso' })).toBeVisible()
  await expect(page).toHaveURL(/\/members\/new$/)
  await expect(page.getByRole('button', { name: 'Guardar socio' })).toHaveCount(0)
  await expect(page.locator('#members-first-name')).toHaveCount(0)
})
