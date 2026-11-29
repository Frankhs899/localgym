#!/usr/bin/env node
/* Checks for the socio-detail board (07-socio-detalle.html), #44 T4.
 *
 * What each check pins, and why it exists:
 *  assets     - every url()/script src the board references resolves on disk. A missing
 *               @font-face source falls back silently to the system font (T3 advisory).
 *  prose      - every opacity value the board paints is covered by design/system.md, and
 *               the board paints no disabled control at all (the R7 state is readonly,
 *               never disabled; a board literal without prose is the T2 advisory).
 *  lock rx    - the recepcion document input: readonly + aria-readonly, computed value
 *               --text-2, lock glyph --muted anchored right:6px, and the lock centered
 *               on the input in BOTH axes (T2 measured a -9.97px vertical miss because
 *               the wrapper also held the label; parity reference: 03-login .passwrap).
 *  editable   - the same record's editable document input: no lock, value --text, 36px.
 *  distinct   - the readonly variant is visibly distinguishable from the editable one.
 *
 * Usage: node design/design-system/07-checks.mjs
 * Exit 0 all pass / 1 any check failed. Requires Chrome (headless, --dump-dom).
 * The DOM measurements run on a stamped throwaway copy written NEXT to the original
 * (relative font URLs break in the OS temp dir); the copy is removed in finally.
 */

import { readFileSync, writeFileSync, unlinkSync, existsSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { pathToFileURL, fileURLToPath } from "node:url";
import { dirname, resolve, join } from "node:path";

const dir = dirname(fileURLToPath(import.meta.url));
const BOARD = join(dir, "07-socio-detalle.html");
const LOGIN = join(dir, "03-login.html");
const SYSTEM_MD = resolve(dir, "..", "system.md");

// --- Chrome plumbing (same environment expectations as design/tools/probe.mjs) ---
const CHROME_CANDIDATES = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
const chrome = CHROME_CANDIDATES.find((p) => existsSync(p));
if (!chrome) { console.error("No Chrome found; set CHROME=/path/to/chrome."); process.exit(1); }

// Runs the page with the injected script, returns the <pre id="checksout"> payload.
function runChrome(pagePath, inject) {
  const src = readFileSync(pagePath, "utf8");
  const at = src.toLowerCase().lastIndexOf("</body>");
  if (at < 0) throw new Error("no </body> in " + pagePath);
  const stamp = "\n<!-- 07-checks-copy v1 sha256=" + hash(src.slice(0, at)) + " -->\n";
  const tmp = join(dir, "._checks07-" + randomBytes(6).toString("hex") + ".html");
  writeFileSync(tmp, src.slice(0, at) + inject + stamp + src.slice(at), "utf8");
  try {
    const dom = execFileSync(chrome, [
      "--headless=new", "--disable-gpu", "--no-sandbox",
      "--virtual-time-budget=9000", "--window-size=1440,1000", "--dump-dom",
      pathToFileURL(resolve(tmp)).href,
    ], { encoding: "utf8", maxBuffer: 96 * 1024 * 1024, timeout: 60000, stdio: ["ignore", "pipe", "pipe"] });
    const m = dom.match(/<pre id="checksout">([\s\S]*?)<\/pre>/);
    if (!m) throw new Error("injected probe produced no <pre id=checksout> for " + pagePath);
    return m[1];
  } finally { try { unlinkSync(tmp); } catch {} }
}
function hash(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

// Injected for the board under test: the geometry/state measurements.
const BOARD_INJECT = `<script>
(function(){
  var res=[];var p=null;
  function push(k,v){res.push(k+'='+v);if(p)p.textContent=res.join(' ; ');}
  window.addEventListener('error',function(ev){push('pageerror|'+ev.message);});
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
  }catch(e){push('fatal|'+e.message);}
  p=document.createElement('pre');
  p.id='checksout';
  p.textContent=res.join(' ; ');
  document.body.appendChild(p);
})();
</script>`;

// Injected for the parity reference: 03-login .passwrap, same axes, same formula.
const LOGIN_INJECT = `<script>
(function(){
  var res=[];
  try{
    var wrap=document.querySelector('.passwrap');
    var inp=wrap.querySelector('input');
    var btn=wrap.querySelector('.reveal');
    var ri=inp.getBoundingClientRect(), rb=btn.getBoundingClientRect();
    res.push('p.deltaY='+((ri.top+ri.height/2)-(rb.top+rb.height/2)).toFixed(2));
    res.push('p.gapX='+(ri.right-rb.right).toFixed(2));
  }catch(e){res.push('fatal|'+e.message);}
  var p=document.createElement('pre');
  p.id='checksout';
  p.textContent=res.join(' ; ');
  document.body.appendChild(p);
})();
</script>`;

function kv(payload) {
  const out = {};
  payload.split(" ; ").forEach((part) => {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i)] = part.slice(i + 1);
  });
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

// 2. Static: opacity values covered by prose; no disabled control painted.
function checkProse() {
  const src = readFileSync(BOARD, "utf8");
  const md = readFileSync(SYSTEM_MD, "utf8");
  const opacities = [...src.matchAll(/opacity\s*:\s*([\d.]+)/g)].map((m) => m[1]);
  const uncovered = opacities.filter((v) => !md.includes("." + (v.endsWith("0") ? v.replace(/0+$/, "") : v)));
  // "Paints no disabled control" means: no disabled attribute on any element and no
  // :disabled / [disabled] selector in the CSS. Commentary that merely names the word
  // (the board's annotations are in Spanish prose quoting the rule) is not a state.
  const paintsDisabled = /:disabled/.test(src) || /\[disabled\]/.test(src) || /<[a-z]+[^>]*\sdisabled[\s=>]/i.test(src);
  check("board paints no disabled control", !paintsDisabled, paintsDisabled ? "a control or selector carries 'disabled'" : "");
  check("every opacity value is in system.md prose (" + (opacities.join(",") || "none") + ")",
    uncovered.length === 0, uncovered.join(", "));
}

// 3-5. Runtime: DOM measurements on the board + parity baseline on login.
function checkRuntime() {
  const rx = kv(runChrome(BOARD, BOARD_INJECT));
  const parity = kv(runChrome(LOGIN, LOGIN_INJECT));
  const profail = parity.fatal || !approx(parity["p.deltaY"], 0, 1) || !approx(parity["p.gapX"], 6, 0.5);
  check("parity baseline 03-login .passwrap (deltaY/gapX " + parity["p.deltaY"] + "/" + parity["p.gapX"] + ")", !profail, parity.fatal || "reference moved");
  if (profail) { check("board lock geometry", false, "cannot measure: login parity failed"); }
  else {
    check("rx is readonly+aria, never disabled", rx["rx.disabled"] === "false" && rx["rx.readOnly"] === "true" && rx["rx.aria"] === "true", JSON.stringify(rx).slice(0, 200));
    check("rx has no aria-invalid", !rx["rx.invalid"] || rx["rx.invalid"] === "null", String(rx["rx.invalid"]));
    check("rx within a wrap holding only input+glyph (docwrap order)", rx["rx.wrapOrder"] === "true", String(rx["rx.wrapOrder"]));
    check("lock centered BOTH axes: |deltaY|<1px and outer gap = 6px", approx(rx["deltaY"], 0, 1) && approx(rx["gapX"], 6, 0.5), "deltaY=" + rx["deltaY"] + " gapX=" + rx["gapX"]);
    check("lock glyph is --muted rgb(160,166,175), anchored right:6px", rx["lock.color"] === "rgb(160, 166, 175)" && approx(rx["lock.right"], 6, 0.01), "color=" + rx["lock.color"] + " right=" + rx["lock.right"]);
    check("rx value --text-2 rgb(198,203,212), 36px", rx["rx.color"] === "rgb(198, 203, 212)" && approx(rx["rx.h"], 36, 0.6), "color=" + rx["rx.color"] + " h=" + rx["rx.h"]);
    check("editable doc input: no lock, --text, 36px", rx["ed.lock"] === "false" && rx["ed.color"] === "rgb(243, 245, 247)" && approx(rx["ed.h"], 36, 0.6) && rx["ed.readOnly"] === "false" && rx["ed.disabled"] === "false", "color=" + rx["ed.color"] + " h=" + rx["ed.h"]);
    check("readonly variant distinguishable from editable", rx["rx.color"] !== rx["ed.color"] && rx["rx.color"] === "rgb(198, 203, 212)", "rx=" + rx["rx.color"] + " ed=" + rx["ed.color"]);
  }
  check("no page/console error", !rx["pageerror"] && !rx.fatal, rx["pageerror"] || rx.fatal);
}

function main() {
  if (!existsSync(BOARD)) {
    console.error("FAIL  board exists  ->  design/design-system/07-socio-detalle.html does not exist");
    process.exit(1);
  }
  checkAssets();
  checkProse();
  checkRuntime();
  console.log(failures.length === 0 ? "ALL CHECKS PASS" : failures.length + " CHECK(S) FAILED");
  process.exit(failures.length === 0 ? 0 : 1);
}
main();
