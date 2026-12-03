# AGENTS.md — LocalGym

## Qué es este repo

LocalGym: sistema de gestión para gimnasios pequeños y medianos. API con Django
5.2 + Django REST Framework (`backend/`) y SPA en React 19 con Vite y Tailwind
(`frontend/`). Corre offline en una sola PC dentro de la red local del gimnasio.

## Carga perezosa

- Leé este archivo al arrancar cualquier tarea.
- Leé la guía de un componente solo si la tarea lo toca o requiere entender su
  interfaz: la tabla del roster dice exactamente cuándo corresponde cada una.
- Para trabajo entre componentes, leé únicamente las guías involucradas.
- Nunca cargues todas las guías por defecto.

## Roster

| Guía | Componente | Responsabilidad | Leé esta guía cuando |
|---|---|---|---|
| [`backend/AGENTS.md`](backend/AGENTS.md) | API Django | API REST, apps de negocio, settings y servicio de la SPA | Tocás `backend/`; cambiás o consultás la API REST; tocás roles, permisos o settings |
| [`frontend/AGENTS.md`](frontend/AGENTS.md) | SPA React | UI (páginas, componentes) y sondas Playwright sobre el build | Tocás `frontend/`; la UI consume un endpoint nuevo; tocás `tests/`, Vite o Playwright |
| [`design/AGENTS.md`](design/AGENTS.md) | Sistema de diseño | `system.md`, artboards HTML y sonda de medición | Tocás `design/`; cambiás valores visuales que implementa `frontend/`; tocás los artboards |
| [`docs/AGENTS.md`](docs/AGENTS.md) | Documentación | Product brief, matriz de roles y guía de instalación | Tocás `docs/`; un cambio de código altera un flujo documentado, la matriz de permisos o variables del entorno |

## Reglas globales

- Ramas: `main` (estable, solo recibe cambios vía PR), `dev` (integración, de
  la que nacen las ramas de issue `issue/N-slug`).
- PR obligatorio para `main`; el merge exige los checks del CI de
  `.github/workflows/ci.yml`, un job por componente: `backend` y `frontend`.
- Commits: Conventional Commits.
- Toolchain fijado por el CI: Python 3.14.8 · Node 24.21.0 · pnpm 10.33.2
  (fijado con `packageManager` en `frontend/package.json`).
- Fuera de git: `data/` (DB SQLite y respaldos), `backend/.venv/`,
  `frontend/node_modules/`.
- Toda la copia visible de la UI va en español.

## Estado del trabajo

Cada cambio sustancial tiene un doc de feature en `odd/tasks/` con sus specs,
log y estado: ahí vive el progreso de las tareas, no en los PRs.

## Directorios sin guía

- `scripts/`: un solo `.bat` (`start_server.bat`); lo operativo está en
  `docs/installation.md`.
- `data/`: datos en runtime (DB y respaldos), fuera de git.
- `odd/`: tracking del flujo de trabajo; lo cubre la sección anterior.
- `.github/`: un solo workflow de CI; sus datos ya están en "Reglas globales".
- `.agents/`: tooling de skills para agentes, no código del producto.
