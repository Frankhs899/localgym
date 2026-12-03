# docs/AGENTS.md — Documentación

Guía del componente `docs/`. Reglas y contexto globales: leé `../AGENTS.md`
al arrancar la tarea.

## Propósito y límites

- Documentación humana, las tres especificaciones del proyecto:
  - `product-brief.md`: visión, alcance del MVP y fases.
  - `installation.md`: instalación en la PC del gimnasio.
  - `roles-permisos.md`: matriz de roles y permisos que ambos componentes
    deben obedecer (`backend/` la realiza, `frontend/` la refleja en su UI).

## Convenciones locales

- En español, como todo el repo.
- `installation.md` se redacta para un dueño de gimnasio no-técnico: sin
  tecnicismos, pasos numerados y copiables.
- `installation.md` tiene que reflejar `scripts/start_server.bat` y las
  variables de entorno reales (`LOCALGYM_*`): si una cambia, cambian ambos,
  en la misma unidad de trabajo.

## Comandos

- Este componente no tiene build ni tests: nada que correr. Su verificación
  es que el paso documentado siga siendo verdad en el código; si tocás algo
  que el doc describe, probá ese paso en la máquina antes de dar el cambio
  por terminado.

## Interfaces

- Es la autoridad que siguen `backend/` y `frontend/`; si un cambio de código
  modifica un flujo documentado, una variable del `.env` o la matriz de
  permisos, el doc correspondiente cambia en la misma unidad de trabajo.
