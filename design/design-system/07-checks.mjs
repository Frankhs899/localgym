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
 */

import {
  readFileSync, writeFileSync, unlinkSync, existsSync,
  mkdtempSync, rmSync, statSync, readdirSync,
} from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";
import { tmpdir } from "node:os";

const dir = dirname(fileURLToPath(import.meta.url));
const BOARD = join(dir, "07-socio-detalle.html");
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
function runChrome(pagePath, inject) {
  try {
    const src = toAbs(readFileSync(pagePath, "utf8"));
    const at = src.toLowerCase().lastIndexOf("</body>");
    if (at < 0) return fatalPayload("no </body> in " + pagePath);
    const stamp = "\n<!-- 07-checks-copy v1 sha256=" + hash(src.slice(0, at)) + " -->\n";
    const tmp = join(work, "stamped-" + randomBytes(6).toString("hex") + ".html");
    writeFileSync(tmp, src.slice(0, at) + inject + stamp + src.slice(at), "utf8");
    try {
      const dom = execFileSync(chrome, [
        "--headless=new", "--disable-gpu", "--no-sandbox",
        "--virtual-time-budget=9000", "--window-size=1440,1000", "--dump-dom",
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
    var scrim=document.getElementById('baja-scrim');
    var shellEl=document.querySelector('.shell');
    if(!trigger||!scrim||!shellEl){throw new Error('missing #baja-trigger, #baja-scrim or .shell');}
    var dv=scrim.querySelector('div.dialog');
    if(!dv){throw new Error('missing .dialog inside #baja-scrim');}
    push('scrim.hasClass',scrim.classList.contains('scrim'));
    push('live.count',document.querySelectorAll('.baja-scrim').length-document.querySelectorAll('.stage .baja-scrim').length);
    var navScrim=document.querySelector('.scrim');
    push('navScrim.exists',!!navScrim);
    push('navScrim.isModal',navScrim===scrim);
    push('trigger.button',trigger.tagName==='BUTTON');
    push('init.hidden',scrim.hidden);
    push('states.stages',document.querySelectorAll('.stage').length);
    push('states.staticOpen',!!document.querySelector('.stage .baja-scrim:not([hidden])'));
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

// R3-5: structured payload decode. dump-dom HTML-escapes text content (<, >, &),
// so entities are decoded first; anything unreadable becomes a `fatal` entry rather
// than an exception. Values can never be truncated or mis-keyed: each entry is a
// two-element array.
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

const failures = [];
function check(name, ok, detail) {
  console.log((ok ? "PASS" : "FAIL") + "  " + name + (ok ? "" : "  -> " + detail));
  if (!ok) failures.push(name);
}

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

// 6. Runtime: the baja modal (T5). Same pair-list plumbing; one scenario: open the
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
    check("confirm does not destroy (veil closes; chip + doc value unchanged)",
      m["confirm.hidden"] === "true" && m["chip.before"] === m["chip.after"] && m["doc.before"] === m["doc.after"],
      "hidden=" + m["confirm.hidden"] + " chip=" + m["chip.before"] + "/" + m["chip.after"] + " doc=" + m["doc.before"] + "/" + m["doc.after"]);
    check("board paints the 3 states (live hidden, open stage, decision ring)",
      m["states.stages"] === "2" && m["states.staticOpen"] === "true" && m["states.isFocus"] === "true",
      "stages=" + m["states.stages"] + " open=" + m["states.staticOpen"] + " ring=" + m["states.isFocus"]);
  }
  const copy = [m["dlg.copy"], m["copy.open"], m["copy.decision"]];
  check("ratified copy in every dialog ('dar de baja', never 'eliminar', native trigger)",
    !m[FATAL_KEY] && copy.every((t) => /dar de baja/i.test(t || ""))
      && !copy.some((t) => /eliminar|delete/i.test(t || "")) && m["trigger.button"] === "true",
    "copies=" + JSON.stringify(copy));
  check("no page/console error (modal pass)", !m["pageerror"] && !m[FATAL_KEY], m["pageerror"] || m[FATAL_KEY] || "");
}

// Startup sweep (R3-3 migration): stamped copies an older probe version could have
// left in this directory after a hard kill are removed. T5-era advisory: a concurrent
// run may still be holding ITS stamped copy — those now live in the OS temp with a
// random name per run — so only legacy litter older than an hour is swept, never a
// file another fresh run could be reading.
function sweepLitter() {
  const LITTER_AGE_MS = 60 * 60 * 1000;
  let swept = 0;
  try {
    for (const f of readdirSync(dir)) {
      if (/^._checks07-/.test(f)) {
        try {
          if (Date.now() - statSync(join(dir, f)).mtimeMs > LITTER_AGE_MS) {
            unlinkSync(join(dir, f)); swept++;
          }
        } catch {}
      }
    }
  } catch {}
  return swept;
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
    checkRuntime();
    checkModal();
    if (swept) console.log("NOTE  swept " + swept + " stale ._checks07-* stamped copy(s) from the design dir");
  } catch (e) {
    if (!/board missing/.test(String(e))) {
      check("probe self-check", false, "unhandled: " + (e && e.message ? e.message : String(e)));
    }
  }
  console.log(failures.length === 0 ? "ALL CHECKS PASS" : failures.length + " CHECK(S) FAILED");
  process.exit(failures.length === 0 ? 0 : 1);
}
main();
