# Sistema de diseño — LocalGym

Fuente de la verdad del sistema visual del POS administrativo. Lo que está acá es lo que
se implementa en `frontend/src/index.css` (`@theme` de Tailwind v4) y lo que cualquier
artboard tiene que respetar.

**Estado: implementado.** Los 42
tokens de acá son producción: viven en el bloque `@theme static` de
`frontend/src/index.css`, con las tres familias self-hosted desde `/fonts/...` (slice 1,
`f4d52f6`). La capa base — fondo del canvas, `color-scheme: dark`, tipografía del cuerpo —
aterrizó con el App Shell (slice 2), que repintó el shell y sus pantallas sobre las
superficies del sistema; **Login** se repintó en el slice 3 y **Mi perfil** en el slice 4,
la última pantalla clara. Ninguna pantalla conserva ya un valor fuera de los tokens ni un
color de control escrito a mano. El anillo de foco es acento y por eso vive en el subárbol
que lo pinta (shell, login y perfil), nunca globalmente: sobre una tarjeta clara no se ve.

- **Artboard de referencia:** `design/design-system/02-neutral-signal.html`
- **Decisión de croma:** una sola croma accionable (lima); el resto es escalera neutra.
- **Tema:** oscuro único. No hay toggle (S7).
- **Tipografías:** Playfair Display (display), Inter (UI), JetBrains Mono (números y meta).
  Self-hosted: `woff2` variable, subset latin, con su `OFL.txt` en `frontend/public/fonts/`
  (T9). Ningún artboard hace ya un request a Google Fonts.
- **Shell de los artboards:** el comportamiento del shell (toggle del nav, Escape, scrim)
  vive una sola vez en `design/design-system/shell.js` y se carga con un `<script src>`
  clásico, nunca inlineado ni como módulo (los boards se abren por `file://`, donde los
  módulos quedan bloqueados por CORS). Todos los boards con shell lo cargan así — 01,
  02, 04, 05, 06 y 07 (la copia inline es deuda cerrada: la sonda `07-checks.mjs` falla si
  algún board la vuelve a inlinear o si el nav de 01/02/04 amanece sin cablear). Lo que 01 y
  02 conservan como propio —foco en el primer enlace del nav al abrir, y cierre por click
  fuera del sidebar— actúa sobre el mismo estado del shell a través de su propio control,
  sin redefinir toggle, Escape ni scrim. 03 no tiene shell
  (login, sin nav). Requisito del board que carga `shell.js`: deben existir `#menu-btn` y
  `.scrim` —el script hace `document.querySelector('.scrim')`, el primer `.scrim` en
  orden del documento, y llama `addEventListener` sobre ambos sin comprobar nulos, así
  que un board sin uno de los dos lanza `Cannot read properties of null`. Consecuencia
  aplicada por el modal de baja (#44): un velo de overlay **no** reutiliza la clase
  `.scrim` —según orden del documento robaría el cierre del shell o perdería contra
  él—; se pinta con el token `--scrim` y una clase propia, `.deactivate-scrim`.

## Superficies y elevación

La escalera es geométrica en luminancia: cada escalón rinde ~1.6× el anterior. **Un borde
es siempre el escalón siguiente**, nunca un gris inventado aparte.

| Token | Valor | Uso | Fuente |
|---|---|---|---|
| `--bg` | `#080A0C` | lienzo de la app, fondo de tabla y de la barra de comandos | `design/design-system/02-neutral-signal.html` |
| `--shell` | `#0B0E11` | fondo del sidebar (escalón 1) | `design/design-system/02-neutral-signal.html` |
| `--panel` | `#101317` | topbar, inputs, hover de fila, hover del nav (escalón 2) | `design/design-system/02-neutral-signal.html` |
| `--panel-2` | `#171A1F` | superficie elevada dentro de un panel (escalón 3) | `design/design-system/02-neutral-signal.html` |
| `--line` | `#22262C` | separador de filas y bordes de bajo contraste (escalón 4) | `design/design-system/02-neutral-signal.html` |
| `--line-strong` | `#2E333A` | borde de input, botón fantasma, tarjeta y hairline del sidebar (escalón 5) | `design/design-system/02-neutral-signal.html` |
| `--surface-invert` | `#FFFFFF` | superficie invertida: bloque de la marca e ítem activo del nav | `design/design-system/02-neutral-signal.html` |
| `--scrim` | `rgba(4,6,9,.55)` | velo de overlays móviles; única transparencia de superficie | `design/design-system/02-neutral-signal.html` |

Ratios de luminancia medidos: `bg` → `shell` ×1.44 → `panel` ×1.50 → `panel-2` ×1.60 →
`line` ×1.87 → `line-strong` ×1.71.

## Texto

Cuatro niveles, cada uno con un trabajo. No se inventan niveles intermedios.

| Token | Valor | Uso | Fuente |
|---|---|---|---|
| `--text` | `#F3F5F7` | primario: nombres, valores de celda, títulos, botones | `design/design-system/02-neutral-signal.html` |
| `--text-2` | `#C6CBD4` | datos secundarios y controles quietos: email del socio, tipo de documento, rol, cerrar sesión, segmentos inactivos, copia del estado vacío | `design/design-system/02-neutral-signal.html` |
| `--muted` | `#A0A6AF` | etiquetas y metadatos únicamente: `th`, labels de campo, contadores, pistas, paginador; única excepción ratificada: el candado del input de solo lectura (`05-field-states.html`) | `design/design-system/02-neutral-signal.html` |
| `--faint` | `#7C828D` | solo lo que no es contenido: placeholder | `design/design-system/02-neutral-signal.html` |

Contraste medido (AA exige 4.5:1 para texto normal): `--text` 17.04:1 sobre `--panel`,
`--text-2` 11.44:1, `--muted` 7.60:1, `--faint` 4.82:1. Ningún nivel baja de AA.

## Croma y estado

Una sola croma accionable. El lima señala **la acción primaria y el foco**; nunca rellena
una fila, una celda, un badge ni un panel.

| Token | Valor | Uso | Fuente |
|---|---|---|---|
| `--accent` | `#EFFF00` | relleno del botón primario, anillo de foco, texto del segmento presionado | `design/design-system/02-neutral-signal.html` |
| `--accent-hover` | `#DCEB00` | hover del botón primario (derivado, no un naranja ni un gris) | `design/design-system/02-neutral-signal.html` |
| `--accent-soft` | `rgba(239,255,0,.12)` | tinte de estado presionado (segmento activo, botón de demo) | `design/design-system/02-neutral-signal.html` |
| `--accent-ink` | `#0A0C11` | tinta sobre el lima y sobre la superficie invertida | `design/design-system/02-neutral-signal.html` |
| `--ok-bg` | `#0E2A22` | fondo del chip "Activo" | `design/design-system/02-neutral-signal.html` |
| `--ok-line` | `#2B5C4A` | borde del chip "Activo" | `design/design-system/02-neutral-signal.html` |
| `--ok-text` | `#6FD3A0` | texto del chip "Activo" (8.38:1 sobre su fondo) | `design/design-system/02-neutral-signal.html` |
| `--off-bg` | `#191C21` | fondo del chip "Inactivo" | `design/design-system/02-neutral-signal.html` |
| `--off-line` | `#2E333A` | borde del chip "Inactivo" | `design/design-system/02-neutral-signal.html` |
| `--off-text` | `#C3C8D0` | texto del chip "Inactivo" (10.16:1 sobre su fondo) | `design/design-system/02-neutral-signal.html` |
| `--danger` | `#FF7A6E` | texto y borde de acciones destructivas (7.80:1 sobre el lienzo) | `design/design-system/02-neutral-signal.html` |

## Tipografía

| Token | Valor | Trabajo | Fuente |
|---|---|---|---|
| `--fs-label` | `11px` | etiquetas en mayúsculas con tracking: `th`, label de campo, grupo del nav | `design/design-system/02-neutral-signal.html` |
| `--fs-meta` | `12px` | metadatos: contadores, pistas, rol, pie, acciones chicas | `design/design-system/02-neutral-signal.html` |
| `--fs-body` | `14px` | cuerpo: tabla, controles, nav, inputs, segmentado | `design/design-system/02-neutral-signal.html` |
| `--fs-head` | `16px` | encabezados de bloque y marca | `design/design-system/02-neutral-signal.html` |
| `--fs-title` | `20px` | título de página | `design/design-system/02-neutral-signal.html` |

Familias: `"Playfair Display", Georgia, serif` para display; `"Inter", system-ui,
-apple-system, "Segoe UI", Roboto, sans-serif` para UI; `"JetBrains Mono", ui-monospace,
Consolas, monospace` para números, documentos y meta monoespaciada.

Pesos usados: 400 cuerpo, 600 énfasis en UI (botones, `th`, chips, nombre del socio),
700 display y marca. No hay 300 ni 500: el par de pesos es 400/600/700.

Reglas: las etiquetas de `--fs-label` van en mayúsculas con `letter-spacing` entre `.05em` y
`.08em`. Los números (montos, documentos, contadores) van en mono con
`font-variant-numeric: tabular-nums`. Nunca se usa medio píxel.

## Radios

| Token | Valor | Uso | Fuente |
|---|---|---|---|
| `--radius-control` | `4px` | botones, inputs, segmentado, ítems del nav, paginador, chip de tipo | `design/design-system/02-neutral-signal.html` |
| `--radius-panel` | `10px` | paneles de estado vacío, tarjetas móviles | `design/design-system/02-neutral-signal.html` |
| `--radius-pill` | `999px` | chips de estado, avatar, botones de demo | `design/design-system/02-neutral-signal.html` |

Tres valores y nada en el medio. La esquina interna de un control compuesto se deriva:
`calc(var(--radius-control) - 1px)` para el segmentado, nunca un `5px` suelto.

## Espaciado

**Sistema: base 4, elegida por trabajo.** Ratificado y aplicado al artboard (barrido del
2026-11-21). Toda separación sale de siete pasos y de un token de rol, nunca de un número
suelto:

`4 / 8 / 12 / 16 / 24 / 32 / 48`

| token | valor | trabajo |
| --- | --- | --- |
| `--space-tight` | `4px` | inline: chip, badge, ícono+etiqueta |
| `--space-inset` | `8px` | padding de celda de tabla y de control |
| `--space-stack` | `12px` | hermanos dentro de un grupo, padding de tarjeta |
| `--space-group` | `16px` | bloques dentro de un panel |
| `--space-section` | `24px` | secciones de pantalla, gutter de página |
| `--space-page` | `32px` | ritmo de página |
| `--space-hero` | `48px` | cabeceras de board y separaciones mayores |

Los 19 valores anteriores (`1 2 3 4 5 6 7 8 9 10 12 14 16 18 20 22 24 26`) no sobreviven en
ninguna declaración de `padding`, `margin`, `gap`, `row-gap` ni `column-gap`. Lo que conserva
su número propio es la geometría, no el ritmo: los `1px` ópticos de `th .cellmail` y de
`.errline svg`, el `-1px` del `.sr-only`, y el `right:6px` que ancla dentro del campo al
control "Mostrar" en `.reveal`, al candado del input de solo lectura en
`05-field-states.html` y a la flecha del select de parentesco en `06-socio-alta.html`.
Mover esos valores rompe una alineación, no un sistema.

Un componente elige el rol, no el número: si un trabajo no entra en ningún paso, el
componente está mal definido, no falta un paso.

El alto de un control no se compra con padding: se declara con `min-height:36px`. Por eso
el botón puede tener `--space-tight` en el eje vertical y seguir midiendo 36px.

Medido con `node design/tools/probe.mjs <artboard> <ancho>` — Chrome headless, herramienta
versionada para que el número se reproduzca en lugar de creerle a la sesión que lo midió:

| medida | valor | base | límite S8 |
| --- | --- | --- | --- |
| fila de tabla @1440 | `52.8px` | `50.8px` | +4px → **+2.0px, cumple** |
| fila de tabla @768 | `57.09px` | `71.09px` | la tabla reacomodó; no es una regresión de densidad |
| `thead` | `32.44px` | igual | — |
| control (input, `.btn`) | `36px` | igual | debe quedar en 36px |
| `.btn-sm` (acción de fila) | `27.39px` | `25.39px` | bajo 36px a propósito: es la densidad de la tabla |
| overflow horizontal | ninguno | ninguno | ninguno en 1440 / 768 / 500 |

La sonda permanente `node design/design-system/07-checks.mjs` re-mide por corrida lo que
esta tabla declara en el listado (#44 T6): fila 52.8px, chip de estado como bloque propio,
modo de tarjeta móvil y la pareja de estados vacíos de board 02. Cada chequeo falla si el
board deja de pintar el comportamiento: la prueba está en la regla, no en la prosa de
esta tabla.

Que cada chequeo pueda fallar no es un estado que se firma una vez y queda: se re-prueba
bajo demanda con el arnés de no-vacuidad `node design/design-system/08-probe-selftest.mjs`
(probe-debt T5). El arnés corre la sonda como proceso real (código de salida y líneas
`PASS`/`FAIL` son su contrato, nunca un import) y verifica, sin reposo que conservar:
cada sabotaje declarado del board 02 —copiado a un árbol temporal del SO y juzgado por
`CHECKS_LISTING_BOARD`— mata exactamente al chequeo que nombra y a ningún vecino; las
cifras que la sonda lee de este documento viajan en ambas direcciones (statement ausente:
la sonda falla con el contrato nulo en vez de creerle a un literal viejo; número
retuneado: la sonda viaja con el doc y luego vuelve a verde al restaurarlo); y la basura
`._checks07-*` obedece a su regla de propiedad —lo propio barrido, lo ajeno (forjado,
malformado y extranjero) intacto byte a byte y reportado—. Sale 0 cuando toda expectativa
se cumple y 1 ante la primera rota, e imprime una línea `ok`/`BAD` por caso; limpia su
propio árbol temporal en ambas salidas y necesita el mismo Chrome local y las mismas
fuentes self-hosted que la sonda.

## Componentes

Reglas heredadas del artboard; cualquier implementación nueva las respeta.

- **Botón primario** — relleno `--accent`, tinta `--accent-ink`, `--radius-control`, alto
  mínimo 36px, peso 600. Es el único relleno sólido de lima permitido por vista. Hover
  `--accent-hover`; deshabilitado `opacity:.45` (solo para la acción que no aplica; el
  estado de solo lectura es otro, ver abajo).
- **Botón fantasma** — transparente, borde `--line-strong`, texto `--text`. Hover
  `--panel-2`.
- **Chip de estado** — `--radius-pill`, borde y fondo semánticos (`--ok-*` / `--off-*`),
  texto siempre `--fs-meta` con peso 600. Nunca relleno de lima: el estado no es una acción.
- **Input** — fondo `--panel`, borde `--line-strong`, `--radius-control`, texto `--fs-body`,
  placeholder `--faint`. Foco: anillo `--accent` de 2px. El alto mínimo es `36px` **con**
  `line-height:16px` (`leading-4`): el mínimo solo liga con ese interlineado, porque el `1.45`
  heredado deja el campo en 38.3px y el número deja de ser el del sistema. El control **no**
  lleva `outline-none`: suprimir el outline es lo que dejaba el anillo invisible mientras el
  `outline-color` medido seguía leyéndose `--accent`. Estado inválido: borde `--danger`,
  `aria-invalid` en el control y `aria-describedby` apuntando al nodo `role="alert"` de ese
  campo; los tres cambian juntos o el estado miente.
- **Aviso no bloqueante** — mensaje que informa sin invalidar un campo (R9 de issue #5:
  teléfono duplicado, puede ser un familiar): nunca `--danger`, nunca `aria-invalid`, nunca
  en el slot de error del campo. El bloque vive en su propio lugar del formulario, con
  fondo `--panel-2`, borde `--line-strong`, copia en `--text-2` y el dato citado en
  `--text` (el número de teléfono es un dato, no un metadato) y anuncio por `role="status"`, no por `role="alert"`: no interrumpe, informa.
  Fuente: `06-socio-alta.html` (#44).
- **Deshabilitado y solo lectura — dos estados, no variaciones del mismo gris.**
  *Deshabilitado* dice **la acción no aplica**: el control
  se queda como lo muestra el board 02 hoy —dos valores, no uno: `opacity:.45` para los
  botones (`button:disabled`: cursor `not-allowed` en `02-neutral-signal.html:94`,
  `opacity:.45` en `02-neutral-signal.html:109`) y `opacity:.35` para los botones
  deshabilitados del paginador (`.pg:disabled`, `02-neutral-signal.html:271`), que apagan
  menos que los botones normales al deshabilitarse— y no hay valor que leer dentro. El
  input deshabilitado no sale del board 02: usa el mismo `.45` del botón y su fuente es
  board 05, estado 3 (`05-field-states.html`). Esa
  frontera es la regla que separa los dos estados: **un campo deshabilitado no lleva valor
  legible; si hay un valor que la persona tiene que leer, el estado es solo lectura, nunca
  deshabilitado.** Por eso `.45` es aceptable en el input deshabilitado del board 05: su
  caja está vacía y la opacidad reemplaza al dato. *Solo lectura* dice **el valor se ve, no se
  cambia** (R7 de issue #5: el número de documento solo lo edita un admin y no alcanza con
  ocultar el botón): para `recepcion` el campo sigue siendo un input con fondo `--panel` y
  borde `--line-strong` como cualquier otro —sin `aria-invalid` ni `--danger`—, el valor
  se escribe vivo en `--text-2` por ser dato secundario (mismo escalón que el email de la
  fila; 11.44:1 contra `--panel`, AA completo) y el campo sigue siendo alcanzable con Tab,
  con su anillo de foco `--accent`, porque quien debe leerlo tiene que encontrarlo. Nunca
  `opacity:.45` para un valor que la persona tiene que leer: a 45% el valor cae del AA y se
  lee como deshabilitado, que no es lo que pasa. La **marca visual estática** que distingue
  un input de solo lectura de uno editable está ratificada en el board de estados de campo
  `05-field-states.html` (#44): un candado pintado en `--muted` (7.60:1 sobre `--panel`),
  anclado `right:6px` —la misma excepción de geometría ya registrada para el control de
  revelar—, con la caja del glifo tomada de `--fs-meta` (12px hoy), el paso que ya ancla al
  control de revelar. El campo reserva en su padding derecho el ancho del glifo con un
  `calc()` de tokens —`--fs-meta` de glifo + `--space-tight` de aire + el `6px` de anclaje
  hoy— y la reserva se **re-mide** cuando cambia el glifo o la tipografía, igual que la del
  control de revelar. El significado lo lleva el markup, no el dibujo: el control lleva
  `readonly` y `aria-readonly="true"`, y la explicación va por `aria-describedby` siguiendo
  R7 de issue #5 — para `recepcion` el campo es visible pero no editable, "el documento lo
  edita un administrador", nunca oculto. El fondo, el borde, el valor y el foco quedan tal
  como los declara la regla del Input: sin `--danger`, sin `aria-invalid`, nunca `opacity`.
  Ese mismo board muestra los tres estados de campo —deshabilitado, solo lectura e
  inválido—, así que el contrato de este punto ya tiene artboard; la sonda runnable de
  estos estados queda para T6 de #44.
- **Ficha de socio (vista de detalle)** — el socio existente se lee como filas de
  etiqueta/valor dentro de la tarjeta: etiqueta `--muted` a `--fs-label` en mayúsculas con
  tracking, valor `--text` a `--fs-body`, documento y teléfono en mono con
  `tabular-nums`, filas separadas por el hairline `--line` (el separador de filas de la
  tabla, no un borde nuevo). El correo es dato secundario: `--text-2`, el mismo escalón
  del email en la fila del listado. El estado es una chip (regla de Chip de estado) en su
  propia fila: bloque propio, nunca concatenado al texto (S5 de #44). El retrato es un
  avatar de 56px `--radius-pill` con iniciales `--text-2` sobre `--panel-2` y borde
  `--line-strong` (S3: la cara del socio, nunca el documento); reemplazarlo es acción
  fantasma. Las acciones de la ficha: **Editar datos** es el botón primario (la única
  masa de lima de la vista) y el gatillo de baja es texto y borde `--danger` con la copia
  «dar de baja» (R5 de #5); el modal que lo abre es la regla **Modal de baja** de abajo,
  ratificada en este mismo board. Para `recepcion` el número de documento lleva la regla *Deshabilitado
  y solo lectura* de arriba: `readonly` + `aria-readonly="true"`, valor `--text-2`,
  candado `--muted` anclado `right:6px` con la reserva de ancho en `calc()` de tokens,
  y la explicación de R7 por `aria-describedby`; nunca oculto, nunca `disabled`, nunca
  `opacity`. En la edición de `administracion` el documento es un campo común del
  sistema, sin candado; los estados de error del alta (R9/R11) se pintan en su board
  `06-socio-alta.html` y la edición los toma de ahí cuando aplican. Fuente:
  `07-socio-detalle.html` (#44).
- **Modal de baja** — ratificado en `07-socio-detalle.html` (#44). Baja es un cambio de
  estado (`inactivo`), no una eliminación (R5 de issue #5): no existe `DELETE`, entonces
  la copia dice **«dar de baja»** y nunca «eliminar» ni «delete». El velo de fondo es el
  token `--scrim` con una clase **propia**, `.deactivate-scrim`: la clase `.scrim` es del nav
  del shell (ver arriba) y una overlay que la reutilizase robaría o perdería su cierre
  según orden del documento. Mientras el modal está abierto, el contenido de fondo va a
  `inert` —la misma regla que la sección "Drawer del nav fuera de pantalla pero vivo"
  exige para el drawer—, nunca `aria-hidden`: lo inalcanzable queda inerte, el markup no
  miente. Escape lo cierra y el foco vuelve al gatillo que lo abrió. El foco inicial
  entra por la acción segura (Cancelar), no por la destructiva: Enter solo nunca da de
  baja. Lo destructivo usa `--danger` en texto y borde (7.80:1 sobre el lienzo), la
  misma pinta del gatillo; la superficie es un panel `--panel` con borde `--line-strong`
  y `--radius-panel`, título a `--fs-head` y copia en `--text-2`. Semántica accesible:
  `role="dialog"`, `aria-modal="true"` y el título como nombre accesible
  (`aria-labelledby`). El dialog vive **fuera** del nodo al que `inert` se aplica. El
  modal **confirma**: la baja se aplica al confirmarla, nunca dentro de la ventana —
  nada del panel del socio cambia en él.
- **Control de revelar** — botón quieto dentro del campo de contraseña, anclado a la derecha
  (`right:6px`, la excepción de geometría ya registrada), texto `--fs-meta` peso 600: `--text-2`
  mientras la contraseña está oculta y `--accent` mientras está visible. La etiqueta **es la
  acción**: "Mostrar" pasa a "Ocultar" y vuelve, el `aria-label` la sigue ("Mostrar
  contraseña" / "Ocultar contraseña") y `aria-pressed` se conserva como el estado. El campo
  reserva el ancho del control con un `calc()` de tokens en su padding derecho —84px hoy— para
  que el texto tipeado nunca pase por debajo; como ese ancho depende de la etiqueta (61.5px en
  "Mostrar" y 58.8px en "Ocultar" a `--fs-meta`), la reserva se **re-mide** cuando cambian la
  etiqueta, la tipografía o el control. La regla es una sola y la comparte el candado del
  input de solo lectura: cualquier campo que ancle un control quieto a la derecha reserva
  su ancho con `calc()` de tokens y la re-mide (ver *Deshabilitado y solo lectura*).
- **Segmentado** — contenedor `--radius-control` con borde `--line-strong`; el botón
  presionado usa `--accent-soft` + texto `--accent`; el foco interno se ancla con
  `outline-offset:-2px` y conserva el radio derivado.
- **Fila de tabla y tarjeta móvil** — separador inferior `--line`, hover `--panel`, alto
  de fila `52.8px` a 1440 (medido; la sonda `design/design-system/07-checks.mjs` lo pina
  con ±1px y lo dice en su nombre). El nombre va `--text` peso 600 y el email como segunda
  línea en `--text-2` (nunca `--muted`: el email es un dato). En móvil la fila se vuelve
  tarjeta por un cambio de modo de layout, no de clase: a ≤700px `thead` desaparece y
  `table/tbody/tr/td` pasan a bloque; la tarjeta lleva borde `--line`, radio
  `--radius-panel`, 12px bajo cada una y un alto que es el de su contenido (287.63px a
  640 con la tarjeta poblada; no es un mínimo). Las etiquetas van encima del valor
  (solo el email queda como segunda línea del nombre) y el estado lleva su etiqueta
  encima con la chip flush-left a su ancho natural — no label a la izquierda y chip a la
  derecha, que es como se pintó antes de medir.
  La sonda pina el modo (display computado de los cinco roles), el esqueleto y esa
  composición del estado en `07-checks.mjs @640`.
- **Ítem del nav** — alto de línea con padding `var(--space-inset)` (8 px uniforme), `--radius-control`; hover
  `--panel` (un escalón, no un blanco translúcido); ítem activo sobre `--surface-invert`
  con tinta `--accent-ink`.
- **Estado vacío** — panel `--radius-panel` con borde `1px dashed --line-strong`, icono en
  un bloque `--panel-2` de 34px y copia en `--text-2`. La copia dice la regla aplicada, no
  "no hay datos". Board 02 ratifica los dos casos y son distintos: **búsqueda vacía**
  («Escribe para buscar…», pintado en el arranque sin término; R13) y **sin
  coincidencias** («Ningún socio coincide…», con «Limpiar búsqueda y filtros» que
  devuelve al vacío); cada uno en su propio bloque y nunca co-pintados. La sonda mide
  los dos y el retorno en `07-checks.mjs`.
- **Foco (global)** — `outline: 2px solid var(--accent)` con `offset: 2px`. Nunca mutar el
  radio del control desde la regla de foco: el outline sigue el radio propio del elemento.
- **Paginador** — botones que heredan `--font-mono` y `--fs-meta` del bloque contenedor
  `.pagenav` (`02-neutral-signal.html:260–262`); la regla `.pg`
  (`02-neutral-signal.html:266–272`) declara lo demás: ancho mínimo 30px, borde
  `--line-strong`, `--radius-control`, texto `--text`. La página va relleno `--accent` con
  tinta `--accent-ink` y peso 700 (`aria-current="page"`); hover `--panel-2`; deshabilitado
  `opacity:.35`, valor propio del paginador en `02-neutral-signal.html:271`, no el `.45` de
  los botones.

## Do's y Don'ts

**Do**
- Usar los tokens; ningún hex literal fuera del bloque `:root`.
- Expresar profundidad subiendo un escalón de superficie, no con sombras.
- Reservar el lima para la acción primaria y el foco.
- Poner el dato secundario en `--text-2`; `--muted` es para etiquetas.
- Derivar esquinas compuestas con `calc(var(--radius-control) - 1px)`.
- Medir en navegador antes de declarar que un cambio está bien.

**Don't**
- No introducir una segunda croma ni tintes que compitan con el lima.
- No usar `box-shadow` en superficies de contenido (los overlays usan `--scrim`).
- No inventar niveles intermedios de texto, tamaños con medio píxel ni radios sueltos.
- No rellenar filas, celdas, badges ni paneles con `--accent`.
- No usar blanco translúcido como hover; es un escalón de superficie.
- No confundir deshabilitado con solo lectura: son dos estados distintos con dos
  significados distintos.
- No sumergir un valor legible en `opacity:.45`: el dato que hay que leer mantiene contraste AA.
- No decir "eliminar": la baja deja el socio inactivo, no borra registros.

## Known Gaps

- **Excepciones de geometría** — `th .cellmail` (nombre→email), `.errline svg`, el `-1px` del
  `.sr-only` y el `right:6px` anclado dentro del campo — `.reveal`, el candado del input de
  solo lectura (`05-field-states.html`) y la flecha del select de parentesco
  (`06-socio-alta.html`), registradas en esta viñeta y en el Espaciado: fuera
  de la escala a propósito, porque son posición y no ritmo; moverlas rompe la alineación y,
  en la celda, saca la fila del límite.
- **Self-hosting de tipografías:** resuelto en T9 — las tres familias viven en
  `frontend/public/fonts/` como `woff2` variable con subset latin y su `OFL.txt`, sin
  ningún request externo. Lo que sigue abierto no es la decisión sino el peso: el subset
  latin cubre lo que el producto escribe (español), no otros alfabetos.
- **Tema claro:** no existe ni se prevé. El sistema es oscuro único (S7).
- **Estados no documentados:** carga/skeleton (el artboard no lo muestra). El estado
  deshabilitado existe con dos valores —`.45` botones y `.35` paginador en board 02;
  el input deshabilitado a `.45` es board 05 estado 3, la misma regla aplicada a un
  campo— y la
  trilogía deshabilitado / solo lectura / inválido ya tiene su board de prueba en
  `05-field-states.html` (#44): lo que resta es la sonda permanente, no el artboard ni
  la regla.
- **Densidad:** medidas a 1440 (fila 52.8px, la cifra que la sonda `07-checks.mjs`
  re-mide por corrida) y tablet (57.09px); no se midió a 1920 ni en pantalla de recepción
  real. La fila-tarjeta móvil vale porque es lo que pintó board 02 (`07-checks.mjs`
  @640: 287.63px, número de contenido), no un mínimo ratificado.
- **Drawer del nav fuera de pantalla pero vivo:** en tablet y móvil el sidebar se esconde con
  `translateX(-105%)` y sigue en el árbol de foco y de accesibilidad. El artboard solo devuelve
  el foco con Escape; la implementación real necesita `inert` (o `display:none`) sobre el
  drawer cerrado y `inert` sobre el contenido cuando está abierto.
- **Objetivos de toque chicos:** los controles secundarios heredados están por debajo de 36px
  ("Mostrar" del login quedó en 32px, "Cerrar sesión" 29px, acciones de fila 25px). A mouse
  está bien; en táctil el artboard solo sube a 44px las acciones de la tarjeta móvil, así que
  falta una regla general para pantalla táctil.
- **Impresión:** no se cubre. El sistema es para pantalla.
- **Componentes ausentes de los boards:** los descontados del board 02 no son lo mismo que
  sin ratificar. **Login y Perfil están ratificados** y van en sus propios boards:
  `03-login.html` (tarjeta "Entrá a tu cuenta" con estado inicial y estado de error de
  credenciales) y `04-perfil.html` (variante administradora y variante profesor de solo
  lectura, entregadas como T8 de #27). A board 02 solo no asisten: ese board es la dirección
  ratificada de #27, y estas pantallas derivan del mismo documento, no del board.
  Lo que no tiene artboard en ninguna parte es otra cosa: cualquier
  pantalla de membresías/pagos (dominio de issue #6) — artboards pendientes; sus reglas
  escritas acá, cuando ya están escritas, valen solo como contrato declarado (#44), no como
   visual ratificado. El alta de socio está ratificada en `06-socio-alta.html` (#44)
   y el detalle, la edición y el modal de baja de socio en `07-socio-detalle.html` (#44).
- **Tokens no usados por el artboard y sin veredicto:** ninguna. El `:root` del artboard es
  exactamente el conjunto de la tabla, sin residuos.

## Handoff a implementación (T7)

Mapeo implementado en `frontend/src/index.css` (`@theme static`, Tailwind v4):

| Sistema | Namespace | Utilidad |
| --- | --- | --- |
| superficies, texto, croma, estado | `--color-*` | `bg-panel`, `text-muted`, `border-line-strong` |
| escala tipográfica | `--text-*` | `text-label`, `text-title` |
| familias | `--font-display`, `--font-ui`, `--font-mono`, y `--font-sans: var(--font-ui)` | `font-ui`, `font-mono` |
| radios | `--radius-*` | `rounded-control`, `rounded-pill` |
| espaciado por rol | `--spacing-*`, derivados de `--spacing-unit` con `calc` | `p-inset`, `gap-stack`, `py-hero` |

Sin pares `line-height` por paso a propósito: el artboard declara `1.45` una sola vez en el
body, así que los tokens de tamaño siguen siendo tamaños y el interlineado se declara donde
se pinta. `static` no es decorativo: Tailwind v4 descarta las variables de tema que ninguna
utilidad usa, y el CSS de componentes escrito a mano las lee directamente. La fuente de los
valores sigue siendo el `:root` del artboard; cualquier cambio se hace ahí primero y acá
después.
