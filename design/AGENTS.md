# design/AGENTS.md — Sistema de diseño

Guía del componente `design/`. Reglas y contexto globales: leé `../AGENTS.md`
al arrancar la tarea.

## Propósito y límites

- Fuente de verdad del sistema visual y de los artboards HTML de los que se
  construye la UI real; `design/system.md` es la autoridad.
- `design/design-system/*.html` son los artboards; `design/tools/probe.mjs`
  los mide y así cualquiera puede reproducir sus números.

## Estructura

- `system.md` — tokens y decisiones del sistema visual.
- `system.html` — tablero de presentación del sistema de diseño.
- `design-system/` — artboards (`01-command-dark.html` … `07-socio-detalle.html`),
  `shell.js`, metadatos del canvas (`comments.json`, `handoffs.json`,
  `layout.json`, `parts.json`, `design.json`) y self-checks auxiliares
  (`07-checks.mjs`, `08-probe-selftest.mjs`), con capturas en `.screenshots/`.
- `tools/probe.mjs` — sonda de medición (headless Chrome).
- `references/` — material de referencia visual.

## Convenciones locales

- Cada número que afirma `system.md` tiene que ser reproducible con
  `tools/probe.mjs`: si el número cambia, cambia la medición, no al revés.
- Los artboards llevan pantallas de estado (foco, error, deshabilitado…), no
  solo el estado ideal.
- `comments.json` y `handoffs.json` son metadatos del canvas, no código del
  producto.

## Comandos

Desde la raíz del repo:

- `node design/tools/probe.mjs design/design-system/02-neutral-signal.html`
  — imprime las medidas del artboard; acepta un ancho opcional como segundo
  argumento (por defecto 1440 px) y `CHROME=/ruta/a/chrome` si falla la
  autodetección.

## Interfaces

- `frontend/` implementa estos artboards de `system.md`; su
  `tests/design-contract.spec.js` re-mide los mismos valores que esta sonda.
- Un cambio acá puede romper directo la suite de `frontend/`: deslizá las
  mediciones nuevas con esa suite en mente.
