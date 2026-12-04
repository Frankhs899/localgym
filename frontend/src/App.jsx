import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import AuthProvider from './auth.jsx'
import { useAuth } from './auth-context.js'
import Shell from './components/Shell.jsx'
import Home from './pages/Home.jsx'
import Login from './pages/Login.jsx'
import Profile from './pages/Profile.jsx'
import Section from './pages/Section.jsx'
import Forbidden from './pages/Forbidden.jsx'
import Members from './pages/Members.jsx'
import MemberNew from './pages/MemberNew.jsx'
import MemberDetail from './pages/MemberDetail.jsx'
import { ALL_ROLES, SECTIONS, MEMBER_WRITE_ROLES } from './sections.js'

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
    return <Forbidden />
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
              path="/members/new"
              element={
                <RequireRoles roles={MEMBER_WRITE_ROLES}>
                  <MemberNew />
                </RequireRoles>
              }
            />
            {/* The ficha is a read route for all three roles; its write
                affordances are decided inside the screen. */}
            <Route
              path="/members/:id"
              element={
                <RequireRoles roles={ALL_ROLES}>
                  <MemberDetail />
                </RequireRoles>
              }
            />
            {SECTIONS.map((section) => (
              <Route
                key={section.path}
                path={section.path}
                element={
                  <RequireRoles roles={section.roles}>
                    {section.path === '/members' ? (
                      <Members />
                    ) : (
                      <Section section={section} />
                    )}
                  </RequireRoles>
                }
              />
            ))}
            <Route path="/profile" element={<Profile />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  )
}
