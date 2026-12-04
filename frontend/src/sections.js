// Role matrix (S24) as the single source for menu, routes and guards.
// The CRUD screens arrive with issues #5-#9; today each section renders a
// placeholder (S18).

export const ALL_ROLES = ['admin', 'recepcion', 'profesor']

// S24: writing members is an admin/recepción action; profesor reads the
// listing and gets the same "Sin permiso" screen as any other forbidden
// route. One matrix for the menu, the listing button and the alta route.
export const MEMBER_WRITE_ROLES = ['admin', 'recepcion']

export const SECTIONS = [
  {
    path: '/members',
    label: 'Socios',
    roles: ['admin', 'recepcion', 'profesor'],
  },
  { path: '/memberships', label: 'Membresías', roles: ['admin', 'recepcion'] },
  { path: '/payments', label: 'Pagos', roles: ['admin', 'recepcion'] },
  { path: '/dashboard', label: 'Dashboard', roles: ['admin', 'recepcion'] },
  { path: '/backups', label: 'Respaldos', roles: ['admin'] },
]
