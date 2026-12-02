import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import AuthProvider from './auth.jsx'
import { useAuth } from './auth-context.js'
import Shell from './components/Shell.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'
import Perfil from './pages/Perfil.jsx'
import Section from './pages/Section.jsx'
import SinPermiso from './pages/SinPermiso.jsx'
import Socios from './pages/Socios.jsx'
import SociosAlta from './pages/SociosAlta.jsx'
import SocioDetalle from './pages/SocioDetalle.jsx'
import { ALL_ROLES, SECTIONS, SOCIOS_WRITE_ROLES } from './sections.js'

// Cold-boot placeholder, painted on the system's canvas: it is the first thing the
// screen shows and it used to flash a light `slate-100` surface on a dark app (the
// only screen left outside the tokens, verifier A6 of T7 slice 4).
function Loading() {
  return (
    <div className="flex min-h-svh items-center justify-center bg-bg text-text">
      <p className="text-body text-muted">Cargando…</p>
    </div>
  )
}

function LoginRoute() {
  const { status } = useAuth()
  if (status === 'loading') {
    return <Loading />
  }
  if (status === 'authed') {
    return <Navigate to="/" replace />
  }
  return <Login />
}

function ProtectedShell() {
  const { status } = useAuth()
  if (status === 'loading') {
    return <Loading />
  }
  if (status === 'anon') {
    return <Navigate to="/login" replace />
  }
  return <Shell />
}

function RequireRoles({ roles, children }) {
  const { user, status } = useAuth()
  if (status === 'loading') {
    return <Loading />
  }
  if (status === 'anon') {
    return <Navigate to="/login" replace />
  }
  // S10: roles without permission for the route see the "Sin permiso" screen.
  if (!roles.includes(user.role)) {
    return <SinPermiso />
  }
  return children
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginRoute />} />
          <Route element={<ProtectedShell />}>
            <Route path="/" element={<Home />} />
            {/* S24: the form is a write route; profesor never sees it, even by
                typing the URL. */}
            <Route
              path="/socios/nuevo"
              element={
                <RequireRoles roles={SOCIOS_WRITE_ROLES}>
                  <SociosAlta />
                </RequireRoles>
              }
            />
            {/* The ficha is a read route for all three roles; its write
                affordances are decided inside the screen. */}
            <Route
              path="/socios/:pk"
              element={
                <RequireRoles roles={ALL_ROLES}>
                  <SocioDetalle />
                </RequireRoles>
              }
            />
            {SECTIONS.map((section) => (
              <Route
                key={section.path}
                path={section.path}
                element={
                  <RequireRoles roles={section.roles}>
                    {section.path === '/socios' ? (
                      <Socios />
                    ) : (
                      <Section section={section} />
                    )}
                  </RequireRoles>
                }
              />
            ))}
            <Route path="/perfil" element={<Perfil />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
