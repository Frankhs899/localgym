# backend/AGENTS.md — API Django

Guía del componente `backend/`. Reglas y contexto globales: leé `../AGENTS.md`
al arrancar la tarea.

## Propósito y límites

- API REST con Django 5.2 + DRF; SQLite en `data/`, carpeta de datos
  persistente fuera del directorio de la app (redirigible con
  `LOCALGYM_DATA_DIR`).
- Dueño del contrato de la API REST y de la sesión/CSRF que consume
  `frontend/`.
- Sirve también la SPA compilada (`frontend/dist/`) vía WhiteNoise, en un
  solo proceso (waitress): el acoplamiento termina ahí, toda la lógica de UI
  es asunto de `frontend/`.

## Estructura

- `config/` — settings, urls (el catch-all de la SPA va SIEMPRE último),
  `wsgi.py`/`asgi.py` y la vista que sirve `frontend/dist/`.
- `apps/accounts/` — sesión, roles y permisos; enforcement fail-closed: un
  recurso no declarado responde el mismo 404 que un recurso inexistente.
- `apps/members/` — socios: serializers, fotos (lifecycle con issue abierta
  #63: no lo implementes sin ver el issue) y admin.
- `apps/core/` — modelo base compartido.
- `requirements.txt` (runtime) · `requirements-dev.txt` (herramientas).
- `pyproject.toml` — solo configuración de ruff: línea 100, reglas E, F, I,
  DJ, UP; migraciones exentas de E501 y DJ001.

## Convenciones locales

- Settings fail-closed: `LOCALGYM_SECRET_KEY` no tiene valor por defecto.
  Sin `backend/.env` (o la variable en el entorno) nada arranca, por diseño.
  Otras variables: `LOCALGYM_DEBUG`, `LOCALGYM_ALLOWED_HOSTS`,
  `LOCALGYM_DATA_DIR`.
- Un `error_messages` literal en un serializer anula el catálogo `es` de
  DRF y devuelve el mensaje sin traducir: el antipatrón verificado en
  `odd/tasks/validaciones-es.md`. La copia de negocio se escribe directa
  en español.
- Tests en `apps/<app>/tests/` con el test runner de Django.

## Comandos

Todos desde `backend/`:

- `.venv/Scripts/python -m ruff check .` — lint limpio, requisito del job
  `backend` del CI.
- `.venv/Scripts/python manage.py test` — requiere `LOCALGYM_SECRET_KEY`
  (la da el `backend/.env` local; el CI pasa una dummy): sin clave no
  arranca, por diseño.

## Interfaces

- El contrato de la API REST se controla acá; `frontend/` lo consume solo vía
  su `src/api.js`.
- Autoridad de roles y permisos: `docs/roles-permisos.md` — el código realiza
  esa matriz; ante divergencia se corrige uno de los dos.
- Lifecycle de fotos de socios: issue abierta (#63).
