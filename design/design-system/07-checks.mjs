#!/usr/bin/env node
/* Checks for the socio-detail board (07-socio-detalle.html), #44 T4.
 *
 * What each check pins, and why it exists:
 *  assets     - every url()/script src the board references resolves on disk. A missing
 *               @font-face source falls back silently to the system font (T3 advisory).
 *  prose      - every opacity value the board paints is covered by design/system.md
 *               compared as a canonical NUMBER (never a raw substring): the value must
 *               appear in a system.md line that names "opacity". `opacity:0` therefore
 *               needs a real, non-vacuous mention; trailing-zero forms ("1.0") are
 *               canonicalized to "1" so they cannot produce a false failure; exactly 1
 *               is the user-agent default state (nothing to police) and needs no prose.
 *               The board paints no disabled control at all (the R7 state is readonly,
 *               never disabled; a board literal without prose is the T2 advisory).
 *  lock rx    - the recepcion document input: readonly + aria-readonly, computed value
 *               compared against the :root --text-2 token, lock glyph compared against
 *               the :root --muted token, anchored right:6px, and the lock centered on
 *               the input in BOTH axes (T2 measured a -9.97px vertical miss because the
 *               wrapper also held the label; parity reference: 03-login .passwrap).
 *               Token colors are read from the page's own computed :root so a future
 *               palette retune cannot fail these checks (R3-4): the rule polices the
 *               token/paint relation, not any one palette snapshot.
 *  editable   - the same record's editable document input: no lock, :root --text, 36px.
 *  distinct   - the readonly variant is visibly distinguishable from the editable one.
 *  fonts      - the DOM measurements run on a stamped copy. The copy is written into
 *               this process's own OS-temp scratch dir (never next to the board, so a
 *               hard kill cannot litter the tracked design dir), and every local asset
 *               reference is rewritten to an absolute file:// URL because relative
 *               resolution breaks silently outside the design dir. This check proves
 *               the scheme end to end: at least one face ACTUALLY LOADS there and none
 *               errors (a broken scheme would error exactly like the fallback the T3
 *               advisory warned about; measured on a bare temp copy: 3 face errors).
 *
 * Usage: node design/design-system/07-checks.mjs
 * Exit 0 all pass / 1 any check failed. Requires Chrome (headless, --dump-dom).
 * Every failure path (missing/malformed page, unreadable payload, unexpected
 * exception) emits a "FAIL <name> <detail>" line and the normal summary; the tool
 * never crashes with a raw Node stack. The page's measured values travel as a JSON
 * pair list (never a " ; " join, so a value containing the old separator - a browser
 * onerror message, say - can neither truncate nor mis-key another value, and every
 * recorded pageerror still gets reported).
 *
 * #44 T6-a additions:
 *  shell static - no board carries an inline copy of the shell script any more. The
 *               behaviour is owned by design/design-system/shell.js (T2); the
 *               signature is the wiring only the shell owns (a .scrim lookup, the
 *               nav-open toggle, an Escape handler conditioned on nav-open). The two
 *               board-local extras boards 01/02 legitimately keep (focus the first
 *               nav link after the shared toggle, click-outside close) hold none of
 *               those, so they cannot false-positive.
 *  shell wiring - on the boards that load it (01, 02, 04), shell.js ACTUALLY loads
 *               and wires the nav: real click on #menu-btn opens (body.nav-open +
 *               aria-expanded=true), a dispatched Escape closes with focus back on
 *               the button, and a click on the .scrim element closes again. Behaviour
 *               observed, never a src attribute asserted.
 *  kv self-test - the decoder must invert the escaping --dump-dom performs on text
 *               nodes (observed on this Chrome: & first as &amp;, then < and >), so a
 *               literal "&lt;" in page text arrives as "&amp;lt;" and decodes back to
 *               "&lt;" - NOT to "<" (R3-003: that corruption belongs to decoding
 *               &amp; first; pinned so the order can never be "reordered" silently).
 *  litter      - the tracked design dir holds no ._checks07-* copy this probe wrote
 *               after a run (swept on sight, names reported; see sweepLitter).
 *
 * #44 T6-b additions (board 02, the ratified listing — measures, never declared CSS):
 *  listing rows  - the desktop table renders its 15-row stated page with the row height
 *               system.md states (52.8px @1440). Rows only exist after the search field
 *               receives a real input event (issue #5: no listing on an empty query),
 *               and geometry is measured after fonts.ready + 300ms — the same scheme
 *               design/tools/probe.mjs uses to publish the stated numbers.
 *  estado cell   - the status chip is ONE element inside its cell: no loose text beside
 *               it, its icon inside its box, inline-flex, and its height sits on the
 *               token floor (2x --space-tight padding + 1px borders + the --fs-meta
 *               line). A chip drifted to a text run loses the box and fails.
 *  mobile card   - below 700px the LAYOUT MODE changes: thead gone, table/tbody/tr/td
 *               all block, the row a card (10px radius, 1px solid border, 12px below)
 *               whose height must equal its own stacked content (cells + the card's
 *               declared padding and borders; derived, never a pinned number), and the
 *               estado chip keeps a natural width flush against the cell's left edge
 *               under its label.
 *  empty state   - reachable on first paint and painted (dashed --line-strong box,
 *               icon block --panel-2 34px tall, copy colors read against the board's
 *               own :root), ratified copy, and DISTINCT from the no-match state: a real
 *               typed term yields that one, and the state's own clear button brings the
 *               empty state back.
 *  board override - CHECKS_LISTING_BOARD=<path> runs ONLY the listing checks against a
 *               mutated OS-temp copy of board 02 instead of the tracked file. It exists
 *               for the RED proofs: a sabotage of each pinned behaviour must be caught
 *               with the right failure. Absent, the tracked board is judged.
 *
 * probe-debt T1 additions (review-5af9462378688970, items 1-4-5 plus the touch target):
 *  row height   - S1: the stated row height and its tolerance are READ from
 *               design/system.md (the single prose authority that fixes the number as
 *               the contract); the probe keeps no local copy of the literal. A missing
 *               statement fails the check loudly instead of silently pinning a stale
 *               number. The check is non-vacuous: it still dies when a mutated copy of
 *               the board changes the real row geometry (CHECKS_LISTING_BOARD).
 *  card height  - S1: no longer pinned at all (system.md keeps the 287.63px as a
 *               measured observation of board 02, never as a ratified minimum): the
 *               card must equal its own stacked content — every cell plus the card's
 *               declared padding and borders — so anything inflating it outside that
 *               stack turns the diff red. The stack is made exact by its own added
 *               invariant (T4/R3-003): no stacked cell may carry a vertical margin,
 *               because summing painted-and-collapsed margins is the tolerance the
 *               old sum quietly rode on — the relation now fails that cell by name
 *               and withholds the diff instead of scoring a margin-collapsed paint.
 *               (system.md already ratifies this structure: the mobile card stack
 *               is label-ABOVE-value built out of margin-bottom on the label and
 *               padding on the card, so no stacked cell ever needs a vertical
 *               margin.)
 *  chip offset  - S2: computed from UNROUNDED geometry in the page and rounded ONCE at
 *               the assertion; no tolerance rides on three separately-rounded numbers.
 *  chip floor   - S5: the fallback no longer hardcodes 8px; it rebuilds the declared
 *               composition from measured token probes (2*--space-tight, --fs-meta*1.45).
 *  touch target - S7: new check; at <=700px every row-action .btn-sm paints at least
 *               the system.md-stated 44px on its shorter side, worst case over all
 *               rows, and dies under its own sabotage.
 *  litter sweep - S3: sweepLitter deletes a ._checks07-* copy only when the copy
 *               carries the stamp runChrome writes AND the stamp's hash matches the
 *               bytes it signs (recomputed over the bytes in front of the stamp); a
 *               foreign or forged file of that name stays untouched, and owned crash
 *               litter is still swept promptly (no age gate).
 *  shared injects - S4: nump()/norm()/type() and the pre/checksout plumbing live ONCE
 *               in LISTING_HELPER_SRC, spliced into both listing injects; tok() stays
 *               (the empty-state inject really uses it), nump() is gone (S5 removed the
 *               last declaration parser).
 */

import {
  readFileSync, writeFileSync, unlinkSync, existsSync,
  mkdtempSync, rmSync, readdirSync,
} from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";
import { tmpdir } from "node:os";

const dir = dirname(fileURLToPath(import.meta.url));
const BOARD = join(dir, "07-socio-detalle.html");
const LISTING_BOARD = join(dir, "02-neutral-signal.html");
const LOGIN = join(dir, "03-login.html");
const SYSTEM_MD = resolve(dir, "..", "system.md");
const FATAL_KEY = "fatal";

// --- Chrome plumbing (same environment expectations as design/tools/probe.mjs) ---
const CHROME_CANDIDATES = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
const chrome = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!chrome) { console.error("No Chrome found; set CHROME=/path/to/chrome."); process.exit(1); }

// Stamped copies live in their own OS-temp scratch dir. R3-3: the previous scheme
// wrote a sibling into the tracked design/design-system directory; a hard kill left
// litter there. Nothing is ever written to the tracked dir by the tool; legacy litter
// from the old scheme is swept at startup.
const work = mkdtempSync(join(tmpdir(), "checks07-"));
function removeWork() { try { rmSync(work, { recursive: true, force: true }); } catch {} }
process.on("exit", removeWork);
for (const sig of ["SIGINT", "SIGTERM"]) {
  try {
    process.on(sig, () => { process.exitCode = 1; removeWork(); process.exit(1); });
  } catch {}
}

// Rewrites local (relative) asset references to absolute file URLs. Relative
// resolution depends on where the copy sits; once the copy moves to OS temp it breaks
// silently (fonts fall back to the system font, the shell script stops loading).
function toAbs(src) {
  const local = (ref) => ref && !/^(?:https?:|data:|file:|blob:|#)/.test(ref);
  const abs = (ref) => pathToFileURL(resolve(dir, ref)).href;
  return src
    .replace(/url\((['"]?)([^)'"]+)\1\)/g, (m, q, ref) => (local(ref) ? `url(${q}${abs(ref)}${q})` : m))
    .replace(/(<script\b[^>]*\ssrc=)(['"])([^'"]+)\2/g, (m, a, q, ref) => (local(ref) ? `${a}${q}${abs(ref)}${q}` : m))
    .replace(/(<link\b[^>]*\shref=)(['"])([^'"]+)\2/g, (m, a, q, ref) => (local(ref) ? `${a}${q}${abs(ref)}${q}` : m));
}

// Runs the page with the injected script, returns the <pre id="checksout"> payload.
// NEVER throws (R3-2): any missing file, malformed page or Chrome failure becomes a
// payload carrying a `fatal` entry, which the check layer reports as a FAIL line.
function runChrome(pagePath, inject, width) {
  try {
    const src = toAbs(readFileSync(pagePath, "utf8"));
    const at = src.toLowerCase().lastIndexOf("</body>");
    if (at < 0) return fatalPayload("no </body> in " + pagePath);
    /* T1 correction (S3): the stamp sits IMMEDIATELY after the bytes it signs — the
       board head, before the injected script — with no leading newline of its own,
       so sweepLitter can validate ownership by recomputing the hash over the bytes
       in front of the marker. With the stamp after the inject, the signed bytes are
       not the bytes before it, and a grammar-only match would delete a foreign file
       that forged the marker. */
    const stamp = "<!-- 07-checks-copy v1 sha256=" + hash(src.slice(0, at)) + " -->\n";
    const tmp = join(work, "stamped-" + randomBytes(6).toString("hex") + ".html");
    writeFileSync(tmp, src.slice(0, at) + stamp + inject + src.slice(at), "utf8");
    try {
      const dom = execFileSync(chrome, [
        "--headless=new", "--disable-gpu", "--no-sandbox",
        "--virtual-time-budget=9000", "--window-size=" + (width || 1440) + ",1000", "--dump-dom",
        pathToFileURL(resolve(tmp)).href,
      ], { encoding: "utf8", maxBuffer: 96 * 1024 * 1024, timeout: 60000, stdio: ["ignore", "pipe", "pipe"] });
      const m = dom.match(/<pre id="checksout">([\s\S]*?)<\/pre>/);
      if (!m) return fatalPayload("injected probe produced no <pre id=checksout> for " + pagePath);
      return m[1];
    } finally { try { unlinkSync(tmp); } catch {} }
  } catch (e) {
    return fatalPayload(e && e.message ? e.message : String(e));
  }
}
function fatalPayload(msg) {
  return JSON.stringify([[FATAL_KEY, String(msg)]]);
}
function hash(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

// Injected for the board under test: the geometry/state measurements.
// R3-5: the measured values travel as a JSON pair list. push() re-flushes after every
// item, so a pageerror recorded after the synchronously flushed measurements is still
// in the final payload; no join/separator can cut or move a value.
const BOARD_INJECT = `<script>
(function(){
  var res=[];
  var out=document.createElement('pre');
  out.id='checksout';
  function flush(){out.textContent=JSON.stringify(res);}
  function push(k,v){res.push([k,String(v)]);flush();}
  window.addEventListener('error',function(ev){push('pageerror',String(ev.message));});
  function tok(name){
    var s=document.createElement('span');
    s.style.color='var(--'+name+')';
    s.style.position='absolute';
    s.style.visibility='hidden';
    document.body.appendChild(s);
    var c=getComputedStyle(s).color;
    s.parentNode.removeChild(s);
    return c;
  }
  try{
    var rx=document.getElementById('doc-rx');
    var ed=document.getElementById('doc-edit');
    if(!rx||!ed){throw new Error('missing #doc-rx or #doc-edit');}
    var sr=getComputedStyle(rx);
    push('rx.disabled',rx.disabled);
    push('rx.readOnly',rx.readOnly);
    push('rx.aria',rx.getAttribute('aria-readonly'));
    push('rx.invalid',rx.getAttribute('aria-invalid'));
    push('rx.color',sr.color);
    push('rx.h',rx.getBoundingClientRect().height.toFixed(2));
    var wrap=rx.closest('.docwrap');
    push('rx.wrapOrder',!!wrap&&wrap.children.length===2&&wrap.children[0].tagName==='INPUT');
    var lock=wrap?wrap.querySelector('svg.lock'):null;
    var ri=rx.getBoundingClientRect();
    if(!lock){push('lock','none');}
    else{
      var sl=getComputedStyle(lock);
      var rl=lock.getBoundingClientRect();
      push('lock.color',sl.color);
      push('lock.right',sl.right);
      push('deltaY',((ri.top+ri.height/2)-(rl.top+rl.height/2)).toFixed(2));
      push('gapX',(ri.right-rl.right).toFixed(2));
    }
    var se=getComputedStyle(ed);
    push('ed.disabled',ed.disabled);
    push('ed.readOnly',ed.readOnly);
    push('ed.color',se.color);
    push('ed.h',ed.getBoundingClientRect().height.toFixed(2));
    push('ed.lock',!!ed.closest('.docfield')&&!!ed.closest('.docfield').querySelector('svg.lock'));
    push('tok.muted',tok('muted'));
    push('tok.text2',tok('text-2'));
    push('tok.text',tok('text'));
  }catch(e){push('fatal',String(e.message));}
  out.textContent=JSON.stringify(res);
  document.body.appendChild(out);
  if(document.fonts&&document.fonts.ready){
    document.fonts.ready.then(function(){
      try{
        var faces=[];
        document.fonts.forEach(function(f){faces.push(f);});
        push('fonts.count',faces.length);
        push('fonts.loaded',faces.filter(function(f){return f.status==='loaded';}).length);
        push('fonts.error',faces.filter(function(f){return f.status==='error';}).length);
      }catch(e){push('fonts.err',String(e.message));}
      flush();
    }).catch(function(e){push('fonts.err',String(e));flush();});
  }
})();
</script>`;

// Injected for the parity reference: 03-login .passwrap, same axes, same formula.
const LOGIN_INJECT = `<script>
(function(){
  var res=[];
  var out=document.createElement('pre');
  out.id='checksout';
  function flush(){out.textContent=JSON.stringify(res);}
  function push(k,v){res.push([k,String(v)]);flush();}
  try{
    var wrap=document.querySelector('.passwrap');
    var inp=wrap.querySelector('input');
    var btn=wrap.querySelector('.reveal');
    var ri=inp.getBoundingClientRect(), rb=btn.getBoundingClientRect();
    push('p.deltaY',((ri.top+ri.height/2)-(rb.top+rb.height/2)).toFixed(2));
    push('p.gapX',(ri.right-rb.right).toFixed(2));
  }catch(e){push('fatal',String(e.message));}
  out.textContent=JSON.stringify(res);
  document.body.appendChild(out);
})();
</script>`;

// Injected for the baja modal (T5): a full open / inert / Escape / confirm scenario.
// The veil must NOT carry the shell's class: .scrim belongs to the nav overlay that
// shell.js resolves via document.querySelector('.scrim'); a class check on the token
// (classList.contains, never a substring test) pins that separation.
const MODAL_INJECT = `<script>
(function(){
  var res=[];
  var out=document.createElement('pre');
  out.id='checksout';
  function flush(){out.textContent=JSON.stringify(res);}
  function push(k,v){res.push([k,String(v)]);flush();}
  window.addEventListener('error',function(ev){push('pageerror',String(ev.message));});
  function txt(el){return el?el.textContent.replace(/\\s+/g,' ').trim():'';}
  try{
    var trigger=document.getElementById('baja-trigger');
    var scrim=document.getElementById('deactivate-scrim');
    var shellEl=document.querySelector('.shell');
    if(!trigger||!scrim||!shellEl){throw new Error('missing #baja-trigger, #deactivate-scrim or .shell');}
    var dv=scrim.querySelector('div.dialog');
    if(!dv){throw new Error('missing .dialog inside #deactivate-scrim');}
    push('scrim.hasClass',scrim.classList.contains('scrim'));
    push('live.count',document.querySelectorAll('.deactivate-scrim').length-document.querySelectorAll('.stage .deactivate-scrim').length);
    var navScrim=document.querySelector('.scrim');
    push('navScrim.exists',!!navScrim);
    push('navScrim.isModal',navScrim===scrim);
    push('trigger.button',trigger.tagName==='BUTTON');
    push('init.hidden',scrim.hidden);
    push('states.stages',document.querySelectorAll('.stage').length);
    push('states.staticOpen',!!document.querySelector('.stage .deactivate-scrim:not([hidden])'));
    push('states.isFocus',!!document.querySelector('.is-focus'));
    push('dlg.role',dv.getAttribute('role'));
    push('dlg.modal',dv.getAttribute('aria-modal'));
    var lab=dv.getAttribute('aria-labelledby');
    var head=document.getElementById(lab);
    push('dlg.title',head?txt(head):'');
    push('dlg.copy',txt(dv));
    var sec=document.getElementById('modal-t');
    sec=sec?sec.closest('section'):null;
    if(!sec){throw new Error('missing modal section (#modal-t)');}
    var stages=sec.querySelectorAll('.stage .dialog');
    push('copy.open',stages.length>0?txt(stages[0]):'missing');
    push('copy.decision',stages.length>1?txt(stages[stages.length-1]):'missing');
    trigger.click();
    push('open.hidden',scrim.hidden);
    push('open.shellInert',shellEl.inert);
    push('open.dlgInert',dv.inert);
    push('open.shellAriaHidden',shellEl.hasAttribute('aria-hidden'));
    push('open.focus',document.activeElement?(document.activeElement.id||document.activeElement.tagName):'');
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    push('afterEsc.hidden',scrim.hidden);
    push('afterEsc.inert',shellEl.inert);
    push('afterEsc.focus',document.activeElement?(document.activeElement.id||document.activeElement.tagName):'');
    trigger.click();
    push('chip.before',txt(document.querySelector('.chip')));
    push('doc.before',document.getElementById('doc-edit').value);
    document.getElementById('baja-confirm').click();
    push('confirm.hidden',scrim.hidden);
    push('chip.after',txt(document.querySelector('.chip')));
    push('doc.after',document.getElementById('doc-edit').value);
  }catch(e){push('fatal',String(e.message));}
  out.textContent=JSON.stringify(res);
  document.body.appendChild(out);
})();
</script>`;

// T1 (S4): one shared helper source for the listing injects. LISTING_INJECT and
// LISTING_EMPTY_INJECT no longer carry private copies of nump()/norm()/type() or of
// the pre/checksout plumbing: this block is spliced into both. tok() survives because
// the empty-state inject actually probes its tokens with it; nump() is gone because
// neither inject parses custom-property declarations any more (S5 moved the floor to
// real token probes). measH() measures a token composition through a real element —
// the engine applies the same tokens the chip uses (see the floor comment below).
const LISTING_HELPER_SRC = `
  var res=[];
  var out=document.createElement('pre');
  out.id='checksout';
  function flush(){out.textContent=JSON.stringify(res);}
  function push(k,v){res.push([k,String(v)]);flush();}
  window.addEventListener('error',function(ev){push('pageerror',String(ev.message));});
  function rr(n){return Math.round(n*100)/100;}
  function box(el){var r=el.getBoundingClientRect();return {h:rr(r.height),w:rr(r.width),left:rr(r.left)};}
  function measH(css){
    var s=document.createElement('span');
    s.style.cssText='position:absolute;visibility:hidden;height:'+css;
    document.body.appendChild(s);
    var h=s.getBoundingClientRect().height;
    s.parentNode.removeChild(s);
    return Math.max(h,0);
  }
  function tok(name){
    var s=document.createElement('span');
    s.style.color='var(--'+name+')';
    s.style.position='absolute';
    s.style.visibility='hidden';
    document.body.appendChild(s);
    var c=getComputedStyle(s).color;
    s.parentNode.removeChild(s);
    return c;
  }
  function norm(s){return String(s||'').replace(/\\s+/g,' ').trim();}
  function type(v){
    var inp=document.getElementById('q');
    inp.value=v;
    inp.dispatchEvent(new Event('input',{bubbles:true}));
  }`;

// Injected for board 02 in the rows scenario (T6-b, T1). SCEN is spliced before injection:
// "rows" types a real search into #q first — the listing renders ZERO rows on an empty
// query by rule — while the empty scenario is a separate inject below. Geometry waits
// for fonts.ready + 300ms (the scheme that publishes system.md's stated numbers), and
// the card measurements ride the same run at <=700px, observed through matchMedia,
// never a width assumption.
const LISTING_INJECT = `<script>
(function(){
${LISTING_HELPER_SRC}
  var SCEN='@@SCEN@@';
  function measure(){
    try{
      var rows=document.querySelectorAll('#rows tr');
      push('rows',rows.length);
      if(!rows.length){push('fatal','no rows in #rows: the results state never painted');return;}
      push('view.mobile',window.matchMedia('(max-width:700px)').matches);
      push('row0.h',box(rows[0]).h);
      if(rows[1]){push('row1.h',box(rows[1]).h);}
      var td=rows[0].querySelector('td[data-label="Estado"]');
      if(!td){push('fatal','row 0 has no td[data-label="Estado"]');return;}
      var chip=td.firstElementChild;
      push('estado.children',chip?td.children.length:0);
      push('estado.child',chip?chip.tagName+'.'+chip.className:'none');
      push('estado.textMatches',chip?norm(td.textContent)===norm(chip.textContent):'false');
      push('estado.icon',chip?!!chip.querySelector('svg'):'false');
      push('estado.display',chip?getComputedStyle(chip).display:'none');
      var cb=box(chip);
      push('chip.h',cb.h);
      push('chip.w',cb.w);
      /* S5: the floor is the engine-resolved composition of the SAME tokens the chip
         uses — 2*--space-tight + 2*1px + --fs-meta*1.45 — measured through a real
         element, never parsed declarations: a custom property's getPropertyValue is
         the raw source (calc() unresolved, vars unresolved), so parsing it reads two
         zeros into the floor (observed: --space-tight parsed to 0 dropped the floor
         to 19.4px while the real chip painted 27.39px). The fallback no longer
         hardcodes 8px: it rebuilds the same composition from the measured 2*
         --space-tight and the measured --fs-meta*1.45 line, so a retuned token moves
         both paths together and the floor stays the number a real chip cannot sit
         below. */
      var floorProbe=document.createElement('span');
      floorProbe.style.cssText='position:absolute;visibility:hidden;height:calc(2*var(--space-tight) + 2*1px + var(--fs-meta)*1.45)';
      floorProbe.textContent='x';
      document.body.appendChild(floorProbe);
      var tight2=measH('calc(2*var(--space-tight))');
      var metaL=measH('calc(var(--fs-meta)*1.45)');
      push('tokens.tight2',rr(tight2));
      push('tokens.metaL',rr(metaL));
      push('tokens.minChipH',rr(Math.max(floorProbe.getBoundingClientRect().height, metaL+2+tight2)));
      floorProbe.parentNode.removeChild(floorProbe);
      if(window.matchMedia('(max-width:700px)').matches){
        var thead=document.querySelector('thead');
        var table=document.querySelector('table');
        var card=rows[0];
        var cardcs=getComputedStyle(card);
        push('ml.head',thead?getComputedStyle(thead).display:'absent');
        push('ml.table',table?getComputedStyle(table).display:'absent');
        push('ml.tbody',table&&table.tBodies[0]?getComputedStyle(table.tBodies[0]).display:'absent');
        push('ml.tr',cardcs.display);
        push('ml.radius',cardcs.borderTopLeftRadius);
        push('ml.bw',cardcs.borderTopWidth+' '+cardcs.borderTopStyle);
        push('ml.margin',cardcs.marginBottom);
        push('ml.td',getComputedStyle(td).display);
        push('ml.td.w',box(td).w);
        push('ml.chip.w',cb.w);
        /* S2: the flush-left offset is computed from UNROUNDED geometry in the page
           and travels as raw text; the check rounds it ONCE at the assertion, so no
           stack of separately-rounded measurements can accumulate error. */
        var tdRect=td.getBoundingClientRect();
        var chipRect=chip.getBoundingClientRect();
        var padL=parseFloat(getComputedStyle(td).paddingLeft)||0;
        push('ml.chip.offset',String(chipRect.left - tdRect.left - padL));
        /* T4/R3-003: the stacked sum is only exact while no stacked cell carries a
           vertical margin — a collapsed margin makes the painted card shorter than
           the sum, and "throw the collapsed number away" is the offset-tolerating
           scheme the sum used to ride on. The invariant is asserted INSTEAD: a
           claimed margin poisons the whole card decode, naming the cell's
           data-label (its index as fallback), and the stack (box heights + the
           card's declared padding and borders) then needs no margin term at all.
           Structure the stack this way and the sum is exact on any machine:
           labels ride on ::before margin-bottom, values on the card's padding,
           which is exactly the system.md card stack. */
        var stack=0, marginCell=null;
        for(var ci=0;ci<card.children.length;ci++){
          var cell=card.children[ci];
          var cellcs=getComputedStyle(cell);
          var mv=(parseFloat(cellcs.marginTop)||0)+(parseFloat(cellcs.marginBottom)||0);
          if(Math.abs(mv)>0.5 && !marginCell){
            marginCell=(cell.getAttribute('data-label')||('cell#'+ci))
              +' ('+(parseFloat(cellcs.marginTop)||0)+'px top + '
              +(parseFloat(cellcs.marginBottom)||0)+'px bottom = '+mv+'px)';
          }
          stack+=cell.getBoundingClientRect().height;
        }
        stack+=(parseFloat(cardcs.paddingTop)||0)+(parseFloat(cardcs.paddingBottom)||0)
              +(parseFloat(cardcs.borderTopWidth)||0)+(parseFloat(cardcs.borderBottomWidth)||0);
        if(marginCell) push('ml.marginCell',marginCell);
        push('ml.stack',rr(stack));
        /* S7: the row actions are the touch controls the doc ratifies (44px); the
           check reads the number from system.md and judges the WORST shorter side
           over every row-action .btn-sm, so one small control dies with its set. */
        var acts=document.querySelectorAll('#rows td[data-label="Acciones"] .btn-sm');
        var worst=Infinity;
        for(var bi=0;bi<acts.length;bi++){
          var br=acts[bi].getBoundingClientRect();
          if(br.width<worst)worst=br.width;
          if(br.height<worst)worst=br.height;
        }
        push('touch.count',acts.length);
        push('touch.min',acts.length?rr(worst):'none');
      }
    }catch(e){push('fatal',String(e.message));}
    flush();
  }
  function boot(){
    try{ if(SCEN==='rows') type('ar'); }catch(e){push('actErr',String(e.message));}
    if(document.fonts&&document.fonts.ready){
      document.fonts.ready.then(function(){setTimeout(function(){ try{measure();}catch(e){push('fatal',String(e.message));flush();} },300);})
        .catch(function(){try{measure();}catch(e){push('fatal',String(e.message));flush();}});
    } else {
      setTimeout(function(){ try{measure();}catch(e){push('fatal',String(e.message));flush();} },300);
    }
  }
  if(document.readyState==='complete'){setTimeout(boot,0);}
  else{window.addEventListener('load',boot);}
  /* The node must exist in the dumped DOM from the start: async pushes update the
     already-attached element (same scheme BOARD_INJECT uses after fonts.ready). */
  out.textContent=JSON.stringify(res);
  document.body.appendChild(out);
})();
</script>`;

// Injected for the empty states (T6-b): the untouched first paint (empty query), then a
// real typed term, then the state's own escape — the clear button must bring the empty
// state back. The helper plumbing (flush/push/pageerror/rr/box/measH/tok/norm/type) is
// the ONE shared LISTING_HELPER_SRC spliced in (S4). Colors travel through the tok()
// probe so the pins compare paint against the board's own :root, never a palette
// snapshot.
const LISTING_EMPTY_INJECT = `<script>
(function(){
${LISTING_HELPER_SRC}
  function measure(){
    try{
      var eSt=document.getElementById('st-empty');
      var nSt=document.getElementById('st-none');
      var rSt=document.getElementById('st-results');
      push('empty.hidden',eSt.hidden);
      push('none.hidden',nSt.hidden);
      push('results.hidden',rSt.hidden);
      var eb=box(eSt);
      push('empty.h',eb.h);
      push('empty.w',eb.w);
      var sb=eSt.querySelector('.state-box');
      var cs=getComputedStyle(sb);
      push('empty.borderStyle',cs.borderTopStyle);
      push('empty.borderColor',cs.borderTopColor);
      push('empty.radius',cs.borderTopLeftRadius);
      var ico=eSt.querySelector('.state-ico');
      push('ico.h',box(ico).h);
      push('ico.bg',getComputedStyle(ico).backgroundColor);
      var h2=eSt.querySelector('h2');
      var p=eSt.querySelector('p');
      push('h2.text',norm(h2.textContent));
      push('p.text',norm(p.textContent));
      push('h2.color',getComputedStyle(h2).color);
      push('p.color',getComputedStyle(p).color);
      push('tok.line-strong',tok('line-strong'));
      push('tok.panel-2',tok('panel-2'));
      push('tok.text',tok('text'));
      push('tok.text-2',tok('text-2'));
      type('zuluaga');
      push('none2.hidden',nSt.hidden);
      push('empty2.hidden',eSt.hidden);
      push('results2.hidden',rSt.hidden);
      push('none2.h2',norm(nSt.querySelector('h2').textContent));
      push('none2.h2SameAsEmpty',norm(nSt.querySelector('h2').textContent)===norm(h2.textContent));
      push('clear.btn',!!nSt.querySelector('#btn-clear'));
      var clr=nSt.querySelector('#btn-clear');
      if(clr){
        clr.click();
        push('empty3.hidden',eSt.hidden);
        push('none3.hidden',nSt.hidden);
      }
    }catch(e){push('fatal',String(e.message));}
    flush();
  }
  if(document.readyState==='complete'){setTimeout(measure,0);}
  else{window.addEventListener('load',measure);}
  /* Attached from the start, like the board inject; the pushes above flush it. */
  out.textContent=JSON.stringify(res);
  document.body.appendChild(out);
})();
</script>`;

// Structured payload decode. dump-dom HTML-escapes text content, and on this Chrome
// the escaping puts & first (& -> &amp;, < -> &lt;, > -> &gt; - observed on the real
// binary). So the decode order here - entities BEFORE &amp; - is the safe one: a
// literal "&lt;" in page text arrives as "&amp;lt;" and this order leaves it "&lt;"
// (R3-003 claimed the opposite; the corruption belongs to decoding &amp; FIRST,
// which turns a literal "&lt;" into "<"). The order is pinned by the kv self-test
// so it never gets reordered silently. Anything unreadable becomes a `fatal` entry
// rather than an exception. Values can never be truncated or mis-keyed: each entry
// is a two-element array.
function kv(payload) {
  const text = String(payload)
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
  const out = {};
  let data = null;
  try { data = JSON.parse(text); } catch { data = null; }
  if (Array.isArray(data)) {
    for (const part of data) {
      if (Array.isArray(part) && part.length === 2) out[String(part[0])] = String(part[1]);
    }
  } else {
    out[FATAL_KEY] = "unreadable probe payload: " + text.slice(0, 120);
  }
  return out;
}

function approx(v, target, tol) {
  const n = parseFloat(v);
  return !isNaN(n) && Math.abs(n - target) <= tol;
}

// Self-test for kv(): the decoder must invert the escaping --dump-dom performs on
// text nodes. The escaping of THIS Chrome was observed directly (& first as &amp;,
// then < and >), so the named fixtures are encoded with it before decoding and must
// come back byte-for-byte. The load-bearing case is the R3-003 sequence: a literal
// "&lt;" in page text arrives as "&amp;lt;" and must decode back to the literal
// "&lt;" (the &amp; and &gt; fixtures keep entity characters round-trip-safe too).
function checkKvDecoder() {
  const enc = (t) => String(t).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const fixtures = [
    "plain text without surprises",
    "Unexpected token '<' ...",
    "a &lt; b",
    "a &amp; b",
    "x &gt; y",
    "Cannot read properties of null (reading 'click')",
    "<script src=\"shell.js\"></script>",
    "&&&&;<><&",
  ];
  const bads = [];
  for (const f of fixtures) {
    let got;
    try { got = kv(enc(JSON.stringify([[FATAL_KEY, f]])))[FATAL_KEY]; } catch (e) { got = "threw: " + e; }
    if (got !== f) bads.push(JSON.stringify(f) + " -> " + JSON.stringify(got));
  }
  check("kv decoder inverts the dump-dom escape for every fixture", bads.length === 0, bads.join("; ") || "ok");
}

const failures = [];
function check(name, ok, detail) {
  console.log((ok ? "PASS" : "FAIL") + "  " + name + (ok ? "" : "  -> " + detail));
  if (!ok) failures.push(name);
}

// The board's current source, read fresh: the derived counts (faces, stages) and the
// static shell scan judge the board as it is on disk right now.
function boardSource() { return readFileSync(BOARD, "utf8"); }

// 1. Static: every url()/script src resolves on disk (no silent font fallback).
function checkAssets() {
  const src = readFileSync(BOARD, "utf8");
  const refs = [...src.matchAll(/url\((['"]?)([^)'"]+)\1\)/g)].map((m) => m[2]);
  for (const m of src.matchAll(/<script src="([^"]+)"/g)) refs.push(m[1]);
  for (const m of src.matchAll(/<link[^>]+href="([^"]+)"/g)) refs.push(m[1]);
  const missing = refs.filter((r) => r && !r.startsWith("http") && r !== "#" && !existsSync(resolve(dir, r)));
  check("assets resolve (" + refs.length + " refs)", missing.length === 0, missing.join(", ") || "missing refs");
}

// R3-1 helpers: opacity coverage by canonical number, never by substring.
function num(s) { const n = parseFloat(s); return isNaN(n) ? null : n; }
// All decimal numbers a system.md line that names "opacity" mentions (word boundaries
// exclude compound forms like "36px" and ".45!important" tails are handled by the
// regex shape: digits are read greedily, so "0.45" is one number, not "0"+"45").
function mdOpacityValues(md) {
  const vals = [];
  for (const line of md.split("\n")) {
    if (!/opacity/i.test(line)) continue;
    for (const m of line.matchAll(/(?:\d+(?:\.\d+)?|\.\d+)(?!\d*[a-z%])/gi)) {
      const n = num(m[0]);
      if (n !== null) vals.push(n);
    }
  }
  return vals;
}

// 2. Static: opacity values covered by prose; no disabled control painted.
function checkProse() {
  const src = readFileSync(BOARD, "utf8");
  const md = readFileSync(SYSTEM_MD, "utf8");
  const painted = [...src.matchAll(/opacity\s*:\s*([\d.]+)/gi)].map((m) => m[1]);
  const deft = painted.filter((v) => !isNaN(parseFloat(v)) && Math.abs(parseFloat(v) - 1) < 1e-9);
  const toJudged = painted.filter((v) => !deft.includes(v));
  const uncJudged = toJudged.filter((v) => !mdOpacityValues(md).some((n) => n === num(v)));
  // "Paints no disabled control" means: no disabled attribute on any element and no
  // :disabled / [disabled] selector in the CSS. Commentary that merely names the word
  // (the board's annotations are in Spanish prose quoting the rule) is not a state.
  const paintsDisabled = /:disabled/.test(src) || /\[disabled\]/.test(src) || /<[a-z]+[^>]*\sdisabled[\s=>]/i.test(src);
  check("board paints no disabled control", !paintsDisabled, paintsDisabled ? "a control or selector carries 'disabled'" : "");
  check("every opacity value is in system.md prose (canonical; " + (painted.join(",") || "none") + ")",
    uncJudged.length === 0, (uncJudged.length ? "not covered: " + uncJudged.join(", ") : "ok") + (deft.length ? " (exempt as UA default: " + deft.join(",") + ")" : ""));
}

// 3-5. Runtime: DOM measurements on the board + parity baseline on login.
function checkRuntime() {
  const rx = kv(runChrome(BOARD, BOARD_INJECT));
  const parity = kv(runChrome(LOGIN, LOGIN_INJECT));
  const profail = !!parity[FATAL_KEY] || !approx(parity["p.deltaY"], 0, 1) || !approx(parity["p.gapX"], 6, 0.5);
  check("parity baseline 03-login .passwrap (deltaY/gapX " + parity["p.deltaY"] + "/" + parity["p.gapX"] + ")",
    !profail, parity[FATAL_KEY] || "reference moved");
  const cannot = profail || !!rx[FATAL_KEY];
  if (cannot) {
    check("board lock geometry (8 state/geometry assertions)", false,
      rx[FATAL_KEY] ? "cannot measure board: " + rx[FATAL_KEY] : "cannot measure: login parity failed");
  } else {
    check("rx is readonly+aria, never disabled", rx["rx.disabled"] === "false" && rx["rx.readOnly"] === "true" && rx["rx.aria"] === "true", JSON.stringify(rx).slice(0, 200));
    check("rx has no aria-invalid", !rx["rx.invalid"] || rx["rx.invalid"] === "null", String(rx["rx.invalid"]));
    check("rx within a wrap holding only input+glyph (docwrap order)", rx["rx.wrapOrder"] === "true", String(rx["rx.wrapOrder"]));
    check("lock centered BOTH axes: |deltaY|<1px and outer gap = 6px", approx(rx["deltaY"], 0, 1) && approx(rx["gapX"], 6, 0.5), "deltaY=" + rx["deltaY"] + " gapX=" + rx["gapX"]);
    // R3-4: compare the paint against the page's own computed :root tokens, never a
    // palette snapshot. A retuned token now keeps these checks green when the rule
    // ("lock glyph is --muted, value is --text-2") still holds.
    check("lock glyph = :root --muted, anchored right:6px", rx["lock.color"] === rx["tok.muted"] && approx(rx["lock.right"], 6, 0.01), "paint=" + rx["lock.color"] + " token=" + rx["tok.muted"] + " right=" + rx["lock.right"]);
    check("rx value = :root --text-2, 36px", rx["rx.color"] === rx["tok.text2"] && approx(rx["rx.h"], 36, 0.6), "paint=" + rx["rx.color"] + " token=" + rx["tok.text2"] + " h=" + rx["rx.h"]);
    check("editable doc input: no lock, :root --text, 36px", rx["ed.lock"] === "false" && rx["ed.color"] === rx["tok.text"] && approx(rx["ed.h"], 36, 0.6) && rx["ed.readOnly"] === "false" && rx["ed.disabled"] === "false", "paint=" + rx["ed.color"] + " token=" + rx["tok.text"] + " h=" + rx["ed.h"]);
    check("readonly variant distinguishable from editable", rx["rx.color"] !== rx["ed.color"] && rx["rx.color"] === rx["tok.text2"], "rx=" + rx["rx.color"] + " ed=" + rx["ed.color"]);
    // R3-3 proof: fonts actually load through the absolutized references in the
    // OS-temp stamped copy (loaded >= 1 proves real resolution; error = 0 proves no
    // silent system-font fallback). The italic-only face may legitimately report
    // "unloaded": nothing on the board renders it, so it is never fetched.
    // T5-era advisory: the count pin is DERIVED from the @font-face declarations the
    // board actually contains, never the literal "4" — a board that adds or drops a
    // face must be able to change this number without breaking the probe.
    const faceCount = (readFileSync(BOARD, "utf8").match(/@font-face/g) || []).length;
    const fl = num(rx["fonts.loaded"]);
    const fe = num(rx["fonts.error"]);
    check("fonts load in the stamped OS-temp copy (count=" + faceCount + ", loaded>=1, error=0)",
      fl !== null && fe !== null && num(rx["fonts.count"]) === faceCount && fl >= 1 && fe === 0,
      "count=" + rx["fonts.count"] + "/" + faceCount + " loaded=" + rx["fonts.loaded"] + " error=" + rx["fonts.error"]);
  }
  check("no page/console error", !rx["pageerror"] && !rx[FATAL_KEY], rx["pageerror"] || rx[FATAL_KEY]);
}

// 3. Static/behaviour: the shared shell (T2). No board may carry an inline copy of
// it, and on the boards that load it the shared file must actually wire the nav.
// Signature for "inline copy": only the wiring the shell owns — a lookup of the
// first .scrim, the nav-open toggle, or an Escape handler conditioned on nav-open.
// The two board-local extras boards 01/02 keep (focusing the first nav link after
// the shared toggle; closing on a click outside) hold none of those, so they never
// false-positive, and board 07's modal script (its own Escape on !scrim.hidden)
// stays out of range too.
function checkShellInline() {
  const numbered = readdirSync(dir).filter((f) => /^[0-9]{2}-.*\.html$/.test(f));
  const offenders = [];
  for (const f of numbered) {
    const src = readFileSync(join(dir, f), "utf8");
    for (const m of src.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (/\ssrc\s*=/.test(m[1])) continue; // loaded file, not an inlined copy
      const body = m[2];
      const shellLike =
        /querySelector\(\s*['"]\.scrim['"]\s*\)/.test(body) ||
        /classList\.toggle\(\s*['"]nav-open['"]/.test(body) ||
        /key\s*===\s*['"]Escape['"]\s*&&\s*document\.body\.classList\.contains\(\s*['"]nav-open['"]/.test(body);
      if (shellLike) { offenders.push(f); break; }
    }
  }
  check("no board carries an inline copy of the shell script (" + numbered.length + " boards scanned)",
    offenders.length === 0, offenders.join(", ") || "ok");
}

// Behaviour: shell.js loads and wires the nav on the boards that reference it.
// Observed clicks and key events, not a src attribute: open via a real click on
// #menu-btn (body.nav-open + aria-expanded), close via a dispatched Escape (class
// cleared, aria-expanded back to false), reopen and close via a click on the first
// .scrim element. #menu-btn and .scrim are the script's own documented requirements.
const SHELL_BOARD_INJECT = `<script>
(function(){
  var res=[], out=document.createElement('pre'); out.id='checksout';
  function flush(){out.textContent=JSON.stringify(res);}
  function push(k,v){res.push([k,String(v)]);flush();}
  window.addEventListener('error',function(ev){push('pageerror',String(ev.message));});
  try{
    var mb=document.getElementById('menu-btn');
    var sc=document.querySelector('.scrim');
    push('mb',!!mb);
    push('scrim',!!sc);
    if(!mb||!sc){throw new Error('missing #menu-btn or .scrim: the shared shell cannot wire this board');}
    mb.click();
    push('open',document.body.classList.contains('nav-open'));
    push('aria',mb.getAttribute('aria-expanded'));
    document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    push('closed',!document.body.classList.contains('nav-open'));
    push('ariaAfter',mb.getAttribute('aria-expanded'));
    push('focusBack',document.activeElement===mb);
    mb.click();
    push('reopen',document.body.classList.contains('nav-open'));
    sc.click();
    push('closedByScrim',!document.body.classList.contains('nav-open'));
    push('ariaScrim',mb.getAttribute('aria-expanded'));
  }catch(e){push('fatal',String(e.message));}
  out.textContent=JSON.stringify(res);
  document.body.appendChild(out);
})();
</script>`;
function checkShellWiring() {
  // Probed at 800px (inside the <=900 breakpoint): #menu-btn is display:none at
  // desktop, and focus() on a non-rendered element is silently ignored there - the
  // behaviour being asserted exists exactly where the nav toggle exists.
  for (const name of ["01-command-dark.html", "02-neutral-signal.html", "04-perfil.html"]) {
    const w = kv(runChrome(join(dir, name), SHELL_BOARD_INJECT, 800));
    const ok = w["mb"] === "true" && w["scrim"] === "true" && w["open"] === "true" && w["aria"] === "true"
      && w["closed"] === "true" && w["ariaAfter"] === "false" && w["focusBack"] === "true"
      && w["reopen"] === "true" && w["closedByScrim"] === "true" && w["ariaScrim"] === "false"
      && !w["pageerror"] && !w[FATAL_KEY];
    check("shell.js wires the nav: open/aria/Escape(scrim close) behavior — " + name,
      ok, JSON.stringify(w).slice(0, 220));
  }
}

// 4. Runtime: the baja modal (T5). Same pair-list plumbing; one scenario: open the
// modal from the trigger, assert inert/no-aria-hidden on the background, close it with
// a real dispatched Escape keydown, assert focus back on the trigger, reopen and assert
// the confirm button destroys nothing in the window (the baja is a confirmation). Tag
// something the DOM genuinely cannot prove? A synthesised Tab keydown performs no
// default action in --dump-dom, so the real tab-cycle is NOT asserted anywhere: the
// keyboard-completeness rests on inert (background unreachable) plus native <button>
// semantics, both checked.
function checkModal() {
  const m = kv(runChrome(BOARD, MODAL_INJECT));
  if (m[FATAL_KEY]) {
    check("modal behaviour (T5 scenario)", false, "cannot measure: " + m[FATAL_KEY]);
    check("dialog semantics (role dialog, aria-modal, labelled by heading)", false, "cannot measure");
  } else {
    check("modal scrim: own class, one live overlay, shell .scrim intact",
      m["scrim.hasClass"] === "false" && m["live.count"] === "1" && m["navScrim.exists"] === "true" && m["navScrim.isModal"] === "false",
      "class=" + m["scrim.hasClass"] + " live=" + m["live.count"] + " navScrim=" + m["navScrim.exists"] + " isModal=" + m["navScrim.isModal"]);
    check("trigger opens: veil visible, shell inert, dialog live, no aria-hidden",
      m["init.hidden"] === "true" && m["open.hidden"] === "false" && m["open.shellInert"] === "true" && m["open.dlgInert"] === "false" && m["open.shellAriaHidden"] === "false",
      "hidden=" + m["init.hidden"] + "/" + m["open.hidden"] + " inert=" + m["open.shellInert"] + "/" + m["open.dlgInert"] + " ariaHidden=" + m["open.shellAriaHidden"]);
    check("initial focus on the safe action (baja-cancel)", m["open.focus"] === "baja-cancel", "focus=" + m["open.focus"]);
    check("Escape (dispatched KeyboardEvent) closes and releases the background",
      m["afterEsc.hidden"] === "true" && m["afterEsc.inert"] === "false",
      "hidden=" + m["afterEsc.hidden"] + " inert=" + m["afterEsc.inert"]);
    check("focus returns to the baja trigger", m["afterEsc.focus"] === "baja-trigger", "focus=" + m["afterEsc.focus"]);
    check("dialog semantics (role dialog, aria-modal, labelled by its heading)",
      m["dlg.role"] === "dialog" && m["dlg.modal"] === "true" && !!m["dlg.title"],
      "role=" + m["dlg.role"] + " modal=" + m["dlg.modal"] + " title=" + m["dlg.title"]);
    check("confirm does not destroy (chip PRESENT and unchanged, doc value PRESENT and unchanged)",
      m["confirm.hidden"] === "true" && !!m["chip.before"] && m["chip.before"] === m["chip.after"] && !!m["doc.before"] && m["doc.before"] === m["doc.after"],
      "hidden=" + m["confirm.hidden"] + " chipBefore=" + JSON.stringify(m["chip.before"]) + " chipAfter=" + JSON.stringify(m["chip.after"]) + " doc=" + m["doc.before"] + "/" + m["doc.after"]);
    // R3-003 of the T5 review: the STAGE count is derived from the stage markup the
    // board itself declares (same plasticity rule the fonts count already follows);
    // a legitimate added static stage no longer fails the probe on a literal, while
    // the behaviours the rule ratifies (the painted open stage and the focus ring)
    // still must hold.
    const stageCount = (boardSource().match(/<div class="stage"[^>]*>/g) || []).length;
    check("board paints its declared modal stages (derived " + stageCount + ", plus the painted open stage and focus ring)",
      m["states.stages"] === String(stageCount) && m["states.staticOpen"] === "true" && m["states.isFocus"] === "true",
      "stages=" + m["states.stages"] + "/" + stageCount + " open=" + m["states.staticOpen"] + " ring=" + m["states.isFocus"]);
  }
  const copy = [m["dlg.copy"], m["copy.open"], m["copy.decision"]];
  check("ratified copy in every dialog ('dar de baja', never 'eliminar', native trigger)",
    !m[FATAL_KEY] && copy.every((t) => /dar de baja/i.test(t || ""))
      && !copy.some((t) => /eliminar|delete/i.test(t || "")) && m["trigger.button"] === "true",
    "copies=" + JSON.stringify(copy));
  check("no page/console error (modal pass)", !m["pageerror"] && !m[FATAL_KEY], m["pageerror"] || m[FATAL_KEY] || "");
}

// T6-b — the ratified listing (board 02, S2): four behaviours the doc ratifies that the
// probe had never executed. All four are already painted on the board, so each check's
// RED proof is a mutated OS-temp copy of the board judged by THESE SAME assertions (see
// listingUnderTest()); a check that has never failed proves nothing.
function listingUnderTest() {
  const o = process.env.CHECKS_LISTING_BOARD;
  return o && existsSync(o) ? o : LISTING_BOARD;
}

// S1: the numbers this pass pins live ONCE, in design/system.md. The stated row
// height (and its tolerance) and the touch floor are read from the doc — the single
// prose authority — so a doc retune moves the probe with it and no second copy of the
// number survives in this file. A missing statement fails the check loudly instead of
// silently keeping a last-known literal.
function readSystemContracts() {
  let md = null;
  try { md = readFileSync(SYSTEM_MD, "utf8"); } catch {}
  // The sentence wraps across lines in the doc ("alto / de fila ... lo pina / con ±1px"),
  // so both segments may span newlines; they run to the matching ")" of the parenthetical.
  const row = md && md.match(/alto\s+de\s+fila\s+`(\d+(?:\.\d+)?)px`\s+a\s+1440[^)]*±(\d+(?:\.\d+)?)px/);
  const touch = md && md.match(/solo sube a (\d+(?:\.\d+)?)px las acciones de la tarjeta móvil/);
  return {
    rowH: row ? parseFloat(row[1]) : null,
    rowTol: row ? parseFloat(row[2]) : null,
    touchMin: touch ? parseFloat(touch[1]) : null,
  };
}

function checkListing() {
  const board = listingUnderTest();
  const wt = board === LISTING_BOARD ? "02" : "SABOTAGE copy";
  if (board !== LISTING_BOARD) {
    console.log("NOTE  listing checks run against a mutated copy (CHECKS_LISTING_BOARD): " + board);
  }
  const contract = readSystemContracts();
  const desk = kv(runChrome(board, LISTING_INJECT.replace("@@SCEN@@", "rows"), 1440));
  const mob = kv(runChrome(board, LISTING_INJECT.replace("@@SCEN@@", "rows"), 640));
  const empty = kv(runChrome(board, LISTING_EMPTY_INJECT, 1440));

  // Stated row height: system.md states the number the probe re-measures ("alto de
  // fila 52.8px a 1440 ... ±1px"); the check reads it from there, never from a local
  // literal. The tolerance is the doc's own ±1px.
  // The missing-value fallback must not repeat the label's own "stated" and must read
  // as a sentence when the doc value is null.
  // T4/R3-002: every missing segment gets a message that says what is missing. If a
  // future refactor ever lets the regex match one segment and not the other, the
  // label must still name exactly which segment is gone instead of printing
  // "±nullpx". Each branch is written so the sentence that continues after it
  // ("... for the stated row height (row0/row1 measured …)") still reads as a
  // sentence. The detail carries the whole read contract (height and tolerance) so
  // the reader also sees which half of the doc statement disappeared.
  const rowName = contract.rowH === null
    ? "row height (system.md); the check cannot see the number — MISSING: design/system.md's row-height statement for the stated "
    : contract.rowTol === null
      ? "row height (system.md); the stated number is there but its tolerance is not — MISSING: the ±Npx segment of the statement that reads " + contract.rowH + "px for the stated "
      : contract.rowH + "px ±" + contract.rowTol + "px (system.md) ";
  check("listing " + wt + " @1440: rows render on a real input and sit at the stated " + rowName + "row height (row0/row1 measured " + desk["row0.h"] + "/" + desk["row1.h"] + ")",
    contract.rowH !== null && contract.rowTol !== null && desk["rows"] === "15" && !desk[FATAL_KEY]
      && approx(desk["row0.h"], contract.rowH, contract.rowTol) && approx(desk["row1.h"], contract.rowH, contract.rowTol),
    "rows=" + desk["rows"] + " rowContract=" + JSON.stringify(contract) + (desk[FATAL_KEY] ? " fatal=" + desk[FATAL_KEY] : ""));

  // S5: the estado cell holds its own chip block — one element, no loose text beside it,
  // icon inside it, and a real box on the token floor so a collapse to a text run dies.
  check("estado cell " + wt + " @1440 is its own block: one chip element, cell text entirely inside it, icon inside its box, inline-flex at the token floor (chip " + desk["chip.h"] + "px vs floor " + desk["tokens.minChipH"] + "px)",
    !desk[FATAL_KEY] && desk["estado.children"] === "1"
      && /^SPAN\.chip/.test(desk["estado.child"] || "")
      && desk["estado.textMatches"] === "true" && desk["estado.icon"] === "true"
      && desk["estado.display"] === "inline-flex"
      && approx(desk["chip.h"], num(desk["tokens.minChipH"]), 1.2),
    "child=" + desk["estado.child"] + " textMatches=" + desk["estado.textMatches"] + " icon=" + desk["estado.icon"] + " display=" + desk["estado.display"] + (desk[FATAL_KEY] ? " fatal=" + desk[FATAL_KEY] : ""));

  // The mobile card is a LAYOUT MODE change: the display roles swap, not a class name.
  check("mobile card " + wt + " @640 switches layout mode: thead gone, table/tbody/tr/td all block (measured " + mob["ml.head"] + "/" + mob["ml.table"] + "/" + mob["ml.tbody"] + "/" + mob["ml.tr"] + "/" + mob["ml.td"] + ")",
    mob["view.mobile"] === "true" && !mob[FATAL_KEY]
      && mob["ml.head"] === "none" && mob["ml.table"] === "block" && mob["ml.tbody"] === "block"
      && mob["ml.tr"] === "block" && mob["ml.td"] === "block",
    "view.mobile=" + mob["view.mobile"] + (mob[FATAL_KEY] ? " fatal=" + mob[FATAL_KEY] : ""));

  // The card itself: skeleton + a DERIVED height (S1). system.md keeps 287.63px @640
  // as a measured observation of board 02's content ("no es un mínimo ratificado"),
  // so the probe pins the relation instead of the number: the card must equal its
  // own stacked content — every cell plus the card's declared padding and borders.
  // Anything inflating the card outside that stack turns the diff red.
  // T4/R3-003: the page no longer sums the cells' vertical margins into the stack,
  // so the relation is exact ONLY while no stacked cell carries a vertical margin;
  // the page reports the first cell that does (ml.marginCell), that report dies two
  // checks by name and the card relation is WITHHELD (no diff is scored against a
  // paint a collapsed margin already moved) — a collapsed margin can no longer ride
  // the sum as tolerance.
  if (mob["ml.marginCell"] !== undefined) {
    check("mobile card " + wt + " @640 stacked sum is exact: no stacked cell carries a vertical margin (card margin-collapse invariant)", false,
      "stacked cell with vertical margin: " + mob["ml.marginCell"] + " — the relation only holds margin-free; carry the spacing on ::before labels or the card's padding");
    check("mobile card " + wt + " @640 carries the card skeleton and its height is exactly its stacked content (withheld: margin-collapse invariant violated)", false,
      "stacked cell with vertical margin: " + mob["ml.marginCell"]);
    return;
  }
  const stacked = num(mob["ml.stack"]);
  const cardDiff = Number.isFinite(stacked) ? (num(mob["row0.h"]) - stacked) : NaN;
  check("mobile card " + wt + " @640 carries the card skeleton (10px radius, 1px solid border, 12px below) and its height is exactly its stacked content (card0 " + mob["row0.h"] + "px vs stacked " + mob["ml.stack"] + "px, diff " + (Number.isFinite(cardDiff) ? cardDiff.toFixed(2) : "n/a") + "px)",
    !mob[FATAL_KEY] && Number.isFinite(stacked) && Math.abs(cardDiff) <= 0.5
      && approx(mob["ml.radius"], 10, 0.5) && /^1px solid/.test(mob["ml.bw"] || "")
      && approx(mob["ml.margin"], 12, 0.5),
    "radius=" + mob["ml.radius"] + " border=" + mob["ml.bw"] + " margin=" + mob["ml.margin"] + " card0.h=" + mob["row0.h"] + " stack=" + mob["ml.stack"] + (mob[FATAL_KEY] ? " fatal=" + mob[FATAL_KEY] : ""));

  // The painted estado composition in the card: label stacked ABOVE, chip flush left at
  // its natural width — what the board paints; prose must say the same (see system.md).
  // S2: the offset arrives UNROUNDED from the page and is rounded ONCE here, at the
  // assertion — three separately-rounded measurements can no longer accumulate error.
  const offsetRaw = num(mob["ml.chip.offset"]);
  const chipOffset = offsetRaw === null ? NaN : Math.round(offsetRaw * 100) / 100;
  check("mobile estado " + wt + " @640 sits flush-left inside its cell: offset " + (Number.isFinite(chipOffset) ? chipOffset.toFixed(2) : chipOffset) + "px from the cell's left padding, natural width (chip " + mob["ml.chip.w"] + " of cell " + mob["ml.td.w"] + ")",
    !mob[FATAL_KEY] && Math.abs(chipOffset) <= 1.5 && num(mob["ml.chip.w"]) > 0 && num(mob["ml.chip.w"]) < num(mob["ml.td.w"]),
    "offset=" + mob["ml.chip.offset"] + " chip.w=" + mob["ml.chip.w"] + " cell.w=" + mob["ml.td.w"] + (mob[FATAL_KEY] ? " fatal=" + mob[FATAL_KEY] : ""));

  // S7: the 44px touch target of the row actions is proven, not only painted: at the
  // mobile viewport every row-action .btn-sm must measure at least the doc-stated
  // number on its shorter side, judged on the WORST button of the whole results set.
  check("touch target " + wt + " @640: every row-action .btn-sm in the mobile cards paints at least " + (contract.touchMin !== null ? contract.touchMin + "px" : "its stated minimum") + " on its shorter side (worst " + mob["touch.min"] + "px over " + mob["touch.count"] + " buttons)",
    contract.touchMin !== null && !mob[FATAL_KEY] && num(mob["touch.count"]) >= 10
      && num(mob["touch.min"]) >= contract.touchMin - 0.15,
    "count=" + mob["touch.count"] + " worst=" + mob["touch.min"] + " target=" + JSON.stringify(contract.touchMin) + (mob[FATAL_KEY] ? " fatal=" + mob[FATAL_KEY] : ""));

  // Empty state: reachable on first paint (no input at all) and actually painted,
  // against the board's own :root tokens (R3-4 lesson).
  check("empty state " + wt + " reachable on first paint and painted: dashed --line-strong box with 10px corners, icon block --panel-2 at 34px (measured " + empty["ico.h"] + "), copy in --text/--text-2",
    !empty[FATAL_KEY] && empty["empty.hidden"] === "false" && num(empty["empty.h"]) > 0 && num(empty["empty.w"]) > 0
      && empty["empty.borderStyle"] === "dashed" && empty["empty.borderColor"] === empty["tok.line-strong"]
      && approx(empty["empty.radius"], 10, 0.5)
      && empty["ico.bg"] === empty["tok.panel-2"] && approx(empty["ico.h"], 34, 0.6)
      && empty["h2.color"] === empty["tok.text"] && empty["p.color"] === empty["tok.text-2"],
    "hidden=" + empty["empty.hidden"] + " border=" + empty["empty.borderStyle"] + "/" + empty["empty.borderColor"] + " ico=" + empty["ico.bg"] + "/" + empty["ico.h"] + (empty[FATAL_KEY] ? " fatal=" + empty[FATAL_KEY] : ""));

  check("empty state " + wt + " carries the ratified copy ('Escribe para buscar'; 'La busqueda vacia no devuelve resultados') while both other states stay hidden",
    !empty[FATAL_KEY] && empty["h2.text"] === "Escribe para buscar"
      && String(empty["p.text"] || "").startsWith("La búsqueda vacía no devuelve resultados")
      && empty["none.hidden"] === "true" && empty["results.hidden"] === "true",
    "h2=" + JSON.stringify(empty["h2.text"]) + " p=" + JSON.stringify(String(empty["p.text"] || "").slice(0, 60)) + " none=" + empty["none.hidden"] + " results=" + empty["results.hidden"]);

  // Distinct from the no-match case: the two states never show together, the no-match
  // heading is its own ratified copy, and the state's own clear button returns to empty.
  check("empty state " + wt + " yields to the no-match state and returns via its clear button (no-match heading measured: " + JSON.stringify(empty["none2.h2"]) + ")",
    empty["none2.hidden"] === "false" && empty["empty2.hidden"] === "true" && empty["results2.hidden"] === "true"
      && /^Ningún socio coincide/.test(String(empty["none2.h2"] || ""))
      && empty["none2.h2SameAsEmpty"] === "false"
      && empty["clear.btn"] === "true"
      && empty["empty3.hidden"] === "false" && empty["none3.hidden"] === "true"
      && !empty[FATAL_KEY],
    "empty2=" + empty["empty2.hidden"] + " none2=" + empty["none2.hidden"] + " clear=" + empty["clear.btn"] + " empty3=" + empty["empty3.hidden"] + " none3=" + empty["none3.hidden"] + (empty[FATAL_KEY] ? " fatal=" + empty[FATAL_KEY] : ""));

  check("no page/console error (listing pass)",
    !desk["pageerror"] && !mob["pageerror"] && !empty["pageerror"],
    [desk["pageerror"], mob["pageerror"], empty["pageerror"]].filter(Boolean).join("; ") || "ok");
}

// Startup sweep, S3 (R3-002): the current scheme NEVER writes into the tracked
// directory — stamped copies live in this process's own OS-temp dir (mkdtempSync
// above) under a per-run random name, removed on exit and on signal. A ._checks07-*
// name in the tracked dir is therefore either litter from a dead OLD-scheme run (a
// hard kill; the one-hour age gate R3-002 removed swept it silently late or never) or
// a foreign file. Ownership is proven by the stamp's HASH against the bytes it signs,
// never by the name or the marker grammar alone: this probe deletes a copy only when
// ownsStampedCopy reproduces the stamp's sha256 over the bytes in front of it, and
// anything else of that name (a foreign file, or one that merely forged the marker
// text — the grammar-only rule deleted such a file, the exact failure S3 exists to
// prevent) stays UNTOUCHED and is reported. Own crash litter is still swept promptly: on sight, at startup, no age
// gate, and the sweep reports exactly which files it removed.
const LITTER_STAMP = /<!-- 07-checks-copy v1 sha256=([0-9a-f]{64}) -->/;
// Ownership proof beyond the marker (T1 correction): runChrome signs the bytes it
// stamps — the copy is board-head + stamp + injected script + tail, with the stamp
// sitting immediately after the head it hashes — so a copy is ours only when
// recomputing hash() over the bytes IN FRONT of the stamp reproduces the 64 hex chars
// inside it. A marker whose hash does not match its own body is a forgery (or a stale
// or foreign mix): keep it, report it, delete nothing. This ONE helper classifies for
// BOTH sweepLitter and checkLitter so the two can never drift apart.
function ownsStampedCopy(text) {
  const m = String(text).match(LITTER_STAMP);
  if (!m) return false;
  return hash(text.slice(0, m.index)) === m[1];
}
function sweepLitter() {
  const swept = [], kept = [];
  try {
    for (const f of readdirSync(dir)) {
      if (!/^._checks07-/.test(f)) continue;
      const p = join(dir, f);
      let owned = false;
      try { owned = ownsStampedCopy(readFileSync(p, "utf8")); } catch {}
      try {
        if (owned) { unlinkSync(p); swept.push(f); } else kept.push(f);
      } catch { kept.push(f); }
    }
  } catch {}
  return { swept, kept };
}

// After the sweep the tracked directory must hold no copy this probe could have
// written: a leftover stamped copy means one more run will report the directory as
// clean while it holds a dead run's board copy - the blind window R3-002 closed,
// pinned as a real check so it can never regress silently again. A foreign file of
// the same name pattern is none of this tool's business: it stays and is reported.
function checkLitter(sweep) {
  let stillOwned = [], foreign = [];
  try {
    for (const f of readdirSync(dir).filter((f) => /^._checks07-/.test(f))) {
      let owned = false;
      try { owned = ownsStampedCopy(readFileSync(join(dir, f), "utf8")); } catch {}
      (owned ? stillOwned : foreign).push(f);
    }
  } catch {}
  check("tracked design dir holds no ._checks07-* copy this probe wrote (swept: " + sweep.swept.length
    + (foreign.length ? "; foreign left untouched: " + foreign.join(", ") : "") + ")",
    stillOwned.length === 0,
    (stillOwned.length ? "owned litter still present: " + stillOwned.join(", ") : "ok")
      + (sweep.swept.length ? " (swept: " + sweep.swept.join(", ") + ")" : ""));
}

function main() {
  try {
    if (!existsSync(BOARD)) {
      check("board exists", false, "design/design-system/07-socio-detalle.html does not exist");
      throw new Error("board missing");
    }
    const swept = sweepLitter();
    checkAssets();
    checkProse();
    checkKvDecoder();
    checkRuntime();
    checkShellInline();
    checkShellWiring();
    checkModal();
    checkListing();
    checkLitter(swept);
    if (swept.length) console.log("NOTE  swept stamp litter from the design dir: " + swept.join(", "));
  } catch (e) {
    if (!/board missing/.test(String(e))) {
      check("probe self-check", false, "unhandled: " + (e && e.message ? e.message : String(e)));
    }
  }
  console.log(failures.length === 0 ? "ALL CHECKS PASS" : failures.length + " CHECK(S) FAILED");
  process.exit(failures.length === 0 ? 0 : 1);
}
main();
