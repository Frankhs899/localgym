# frontend/AGENTS.md — SPA React

Guía del componente `frontend/`. Reglas y contexto globales: leé
`../AGENTS.md` al arrancar la tarea.

## Propósito y límites

- SPA React 19 (JavaScript, sin TypeScript), Vite 8 + Tailwind 4, gestor pnpm.
- Same-origin siempre: en desarrollo el dev server de Vite proxea `/api` y
  `/admin` a `127.0.0.1:8000`; en producción Django sirve el `dist/` compilado.

## Estructura

- `src/api.js` — cliente del contrato de sesión (fetch + CSRF) contra la API
  de `backend/`.
- `src/auth.jsx` · `src/auth-context.js` — sesión del staff en la SPA.
- `src/components/` (`Shell`, `PageShell`, `StateBadge`, `field`) y
  `src/pages/` (`Login`, `Socios`, `SociosAlta`, `SocioDetalle`, `Perfil`,
  `Home`, `Section`, `SinPermiso`) · `src/sections.js`.
- `tests/` — sondas Playwright (`design-contract.spec.js` y specs de socios).
- `vite.config.js` · `playwright.config.js` · `eslint.config.js`.

## Convenciones locales

- La copia de validación visible la escribe el backend: la SPA la pinta
  tal cual, sin reescribirla ni traducirla (no hay mapas de mensajes); la
  copia nueva de la UI va en español porque el producto es español.
- Las sondas Playwright corren con `channel: 'chrome'` sobre el `vite build`
  real, sin descargar navegadores; `pnpm test` compila siempre antes de
  medir.
- Las sondas de contrato de diseño re-miden los valores de `design/system.md`:
  si cambiás un valor del sistema, cambia en `design/` y `frontend/` en el
  mismo trabajo.

## Comandos

Todos desde `frontend/`:

- `pnpm lint` — ESLint.
- `pnpm build` — el artefacto `dist/` que Django sirve en producción.
- `pnpm test` — `vite build` + sondas Playwright en Chrome.

## Interfaces

- La API se consume a través de `src/api.js`; el contrato lo posee
  `backend/`.
- El diseño se implementa desde `design/system.md` (autoridad) y sus
  artboards; los valores cubiertos por sondas se re-miden en
  `tests/design-contract.spec.js`.
