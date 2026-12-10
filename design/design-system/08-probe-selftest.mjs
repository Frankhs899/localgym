#!/usr/bin/env node
/* 08-probe-selftest.mjs — T5 (S12 of odd/tasks/probe-debt.md): the durable
 * non-vacuity harness for the permanent board probe 07-checks.mjs.
 *
 * Why this file exists: the RED proofs of the listing checks (S1/S2/S5/S7) and of the
 * litter ownership rule (S3) were each run once, by hand, against an OS-temp copy —
 * the ad-hoc scheme the review escalated as its item-6 risk. Nothing kept watching.
 * This harness re-proves, on demand and without needing the repo's temp artifacts:
 *   - every rewritten or added listing check can still fail FOR ITS OWN REASON
 *     (a named board sabotage through CHECKS_LISTING_BOARD turns exactly the named
 *     check RED, and nothing else goes red with it);
 *   - the numbers the probe reads from design/system.md really come from the doc:
 *     a missing row-height statement fails loudly with rowH null, and a retuned
 *     number moves the probe with the doc (both directions the S1 contract demands);
 *   - sweepLitter still owns what it wrote and nothing else: one stamped copy this
 *     probe could have written is swept, a forged stamp, a malformed near-marker and
 *     a plain foreign file stay BYTE-IDENTICAL and are reported;
 *   - the tracked board still runs green (40 checks), and a normal run leaves the
 *     tracked design dir clean (the probe never writes litter there).
 *
 * How: 07-checks.mjs runs as the REAL child process (spawnSync), so exit code, the
 * "PASS  "/"FAIL  " lines and the "ALL CHECKS PASS" summary are the probe's actual
 * contract — this file never imports the probe or re-implements a check.
 *
 * Mutations: board sabotages are <style> overrides appended before </body> of a copy
 * of 02-neutral-signal.html written to this harness's OS-temp root (the probe's own
 * CHECKS_LISTING_BOARD mechanism judges the copy; asset refs are re-resolved by the
 * probe to ITS script dir, so repo assets are used and no mirror is needed there).
 * Doc mutations need a temp MIRROR of design/ plus frontend/public/fonts — the probe
 * resolves design/system.md from its own script dir, so the mutated doc only exists
 * for a mirror-hosted probe. The mirror is built once and reused by the four doc
 * cases and the litter case; each doc case rewrites the mirror system.md from the
 * pristine original (no cumulative mutation ambiguity) and the last case restores it.
 *
 * Cleanup: one mkdtempSync root holds every scratch file (sabotage copies + mirror);
 * it is removed on the normal exit path, on any thrown error, and on SIGINT/SIGTERM.
 * Shell rm is never needed. Exit 0 when every expectation holds ("ok" lines), 1 when
 * any does not ("BAD" lines).
 *
 * Needs the same local Chrome and fonts the probe needs (it delegates every Chrome
 * run to the probe). Budget: ~13 probe runs at a few seconds each.
 *
 * Usage: node design/design-system/08-probe-selftest.mjs
 */

import {
  readFileSync, writeFileSync, existsSync, mkdirSync,
  mkdtempSync, rmSync, readdirSync, cpSync,
} from "node:fs";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const PROBE = join(dir, "07-checks.mjs");
const BOARD02 = join(dir, "02-neutral-signal.html");
const SYSTEM_MD = resolve(dir, "..", "system.md");
const DESIGN_TREE = resolve(dir, "..");          // design/ subtree mirrored for doc cases
const REPO = resolve(dir, "..", "..");           // repo root: frontend/public/fonts lives here
const FONTS = join(REPO, "frontend", "public", "fonts");

// Fail fast with the probe's own error when the environment cannot run it at all:
// 13 probe runs that all die on "No Chrome found" would print 13 BADs before this
// could say anything useful.
const CHROME_CANDIDATES = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].filter(Boolean);
if (!CHROME_CANDIDATES.some((p) => existsSync(p))) {
  console.error("No Chrome found; set CHROME=/path/to/chrome. Same need as 07-checks.mjs.");
  process.exit(1);
}

// --- temp root: one mkdtemp dir, removed on every exit path (including signals) ---
let root = null;
function cleanup() {
  if (!root) return;
  try { rmSync(root, { recursive: true, force: true }); } catch {}
  root = null;
}
process.on("exit", cleanup);
for (const sig of ["SIGINT", "SIGTERM"]) {
  try {
    process.on(sig, () => { cleanup(); process.exit(1); });
  } catch {}
}

// --- case bookkeeping: one ok/BAD line per case; exit 1 if any BAD ---
let bads = 0, oks = 0;
function expect(id, ok, detail) {
  const line = (ok ? "ok  " : "BAD ") + id + (detail ? "  — " + detail : "");
  console.log(line);
  if (ok) oks++; else bads++;
}

function failNames(fails) {
  // Strip the "  -> detail" tail: the check NAME is the contract being asserted.
  return fails.map((f) => f.replace(/\s\s->.*$/, "").slice(6).trim());
}

// Runs the probe as a real child process and parses its contract lines. Never
// throws: a probe crash or timeout arrives as a structured result the case judges.
function runProbe(opts = {}) {
  const env = { ...process.env };
  if (opts.listingBoard) env.CHECKS_LISTING_BOARD = opts.listingBoard;
  else delete env.CHECKS_LISTING_BOARD;
  const r = spawnSync(process.execPath, [opts.probePath || PROBE], {
    encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 300000, env,
  });
  const out = String(r.stdout || "") + (r.stderr ? "\n[stderr]\n" + r.stderr : "");
  const lines = out.split(/\r?\n/);
  return {
    code: r.status,                     // null on signal/timeout — never a pass
    out,
    fails: lines.filter((l) => l.startsWith("FAIL  ")),
    passes: lines.filter((l) => l.startsWith("PASS  ")).length,
    allPass: lines.some((l) => l.trim() === "ALL CHECKS PASS"),
  };
}

// Board sabotage: <style> override appended before </body> of a temp copy. The copy
// is judged by the probe through CHECKS_LISTING_BOARD; the probe's own toAbs()
// resolves the copy's asset refs back to the repo, so no mirror is needed here.
function sabotagedCopy(id, rule) {
  const src = readFileSync(BOARD02, "utf8");
  const at = src.toLowerCase().lastIndexOf("</body>");
  if (at < 0) throw new Error("board 02 has no </body> to inject before");
  const p = join(root, id.replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) + ".html");
  writeFileSync(p, src.slice(0, at) + "<style>" + rule + "</style>\n" + src.slice(at), "utf8");
  return p;
}

// A sabotage case runs one shape: probe against a mutated copy, expect exit 1 and
// EXACTLY the named FAIL(s) — one red line for its own reason, nothing else red.
function sabotageCase(id, rule, expectedFailRegexes) {
  const copy = sabotagedCopy(id, rule);
  const r = runProbe({ listingBoard: copy });
  const names = failNames(r.fails);
  const named = expectedFailRegexes.map((re) => names.filter((n) => re.test(n)));
  const ok = r.code === 1
    && r.fails.length === expectedFailRegexes.length
    && named.every((m) => m.length === 1);
  expect(
    id,
    ok,
    ok
      ? r.fails.length + " FAIL, as named: " + names.join(" | ")
      : "expected exit 1 with exactly " + expectedFailRegexes.length + " FAIL(s) matching the named checks; got exit " + r.code
        + ", " + r.fails.length + " FAIL(s): " + (names.join(" | ") || "(none)") + (r.allPass ? " (ALL CHECKS PASS)" : ""),
  );
}

// --- the doc contract (S1): the numbers live in design/system.md, once ---
// The phrase wraps across CRLF lines in the doc, so every gap is \s+.
const ROW_STMT = /alto\s+de\s+fila\s+`52\.8px`\s+a\s+1440[^)]*\)/;
const ROW_HEAD = /alto\s+de\s+fila\s+`52\.8px`\s+a\s+1440/;
const TOUCH_STMT = /solo sube a 44px las acciones de la tarjeta móvil/;

function mdRowMissing(md) {
  return md.replace(ROW_STMT, "alto de fila a 1440 (el arnés de auto-prueba borró la cifra enunciada; la sonda ya no puede verla)");
}
function mdRowRetuned(md) {
  return md.replace(ROW_HEAD, "alto de fila `61.8px` a 1440");
}
function mdTouchRetuned(md) {
  return md.replace(TOUCH_STMT, "solo sube a 90px las acciones de la tarjeta móvil");
}

// Builds the temp mirror once: the whole design/ subtree (so the mirror-hosted probe
// finds its own system.md, boards and shell.js) plus frontend/public/fonts (the
// boards' font refs resolve from the probe's script dir, ../../frontend/public/fonts).
function buildMirror() {
  const mirror = join(root, "mirror");
  cpSync(DESIGN_TREE, join(mirror, "design"), { recursive: true });
  mkdirSync(join(mirror, "frontend", "public"), { recursive: true });
  cpSync(FONTS, join(mirror, "frontend", "public", "fonts"), { recursive: true });
  const probeDir = join(mirror, "design", "design-system");
  return { mirrorSystemMd: resolve(probeDir, "..", "system.md"), probeDir };
}

function runMirrorDocCase(probeDir, md, originalMd, id, expectFn, mustDiffer) {
  if (mustDiffer && md === originalMd) {
    // The mutation regex must actually bite: a silently-unchanged doc would prove
    // nothing while reporting green. (The restore case intentionally writes the
    // pristine doc back and passes mustDiffer=false.)
    expect(id, false, "the doc mutation regex did not match design/system.md — the harness itself is stale");
    return null;
  }
  writeFileSync(join(probeDir, "..", "system.md"), md, "utf8");
  const r = runProbe({ probePath: join(probeDir, "07-checks.mjs") });
  const names = failNames(r.fails);
  expect(id, expectFn(r, names, r.out),
    "exit " + r.code + ", " + r.passes + " PASS / " + r.fails.length + " FAIL: " + (names.join(" | ") || "(none)"));
  return r;
}

// --- S3 litter: ownership is proven by the stamp's hash over the bytes it signs ---
function sha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}
const MARKER = (h) => "<!-- 07-checks-copy v1 sha256=" + h + " -->\n";

function litterCase(probeDir) {
  const files = {
    owned: ["._checks07-selftest-owned.html",
      "<!DOCTYPE html><html><body>stamped copy written by this scheme</body></html>\n" + MARKER(sha256("<!DOCTYPE html><html><body>stamped copy written by this scheme</body></html>\n"))],
    forged: ["._checks07-selftest-forged.html",
      "<!DOCTYPE html><html><body>forged: valid marker grammar, hash of OTHER bytes</body></html>\n" + MARKER(sha256("bytes that are not in front of this stamp"))],
    malformed: ["._checks07-selftest-malformed.html",
      "<!DOCTYPE html><html><body>near-marker: the sha256 segment is not a hash</body></html>\n<!-- 07-checks-copy v1 sha256=not-a-hash -->\n"],
    foreign: ["._checks07-selftest-foreign.html",
      "<html><body>plain foreign file of the litter name pattern</body></html>\n"],
  };
  for (const [k, [name, body]] of Object.entries(files)) {
    writeFileSync(join(probeDir, name), body, "utf8");
  }
  // Bytes BEFORE the run: the three survivors must come back byte-identical.
  const before = {};
  for (const k of ["forged", "malformed", "foreign"]) before[k] = readFileSync(join(probeDir, files[k][0]));

  const r = runProbe({ probePath: join(probeDir, "07-checks.mjs") });
  const okOwned = !existsSync(join(probeDir, files.owned[0]));
  const survivors = ["forged", "malformed", "foreign"];
  const okBytes = survivors.every((k) => {
    try { return readFileSync(join(probeDir, files[k][0])).equals(before[k]); } catch { return false; }
  });
  const reported = r.out.includes("swept: 1") && r.out.includes("foreign left untouched")
    && survivors.every((k) => r.out.includes(files[k][0]));
  const green = r.code === 0 && r.fails.length === 0 && r.passes === 40 && r.allPass;
  expect("s3 litter ownership: owned swept, forged/malformed/foreign byte-identical and reported",
    okOwned && okBytes && reported && green,
    "owned gone=" + okOwned + " survivors byte-identical=" + okBytes + " reported(swept:1+foreign list)=" + reported
      + " probe green=" + green + " (exit " + r.code + ", " + r.passes + " PASS / " + r.fails.length + " FAIL)"
      + (r.fails.length ? " FAILs: " + failNames(r.fails).join(" | ") : ""));
}

// --- the green control: the tracked board still runs green and leaves no litter ---
function greenCase() {
  const beforeList = readdirSync(dir).sort();
  const preLitter = beforeList.filter((f) => /^._checks07-/.test(f));
  const r = runProbe({});
  const afterList = readdirSync(dir).sort();
  const postLitter = afterList.filter((f) => /^._checks07-/.test(f));
  const clean = afterList.join("\n") === beforeList.join("\n");
  expect("s8 green control: tracked board 40 PASS, exit 0, tracked design dir clean after the run",
    preLitter.length === 0 && r.code === 0 && r.passes === 40 && r.fails.length === 0 && r.allPass && clean,
    "pre-existing litter=" + preLitter.length + " exit=" + r.code + " PASS=" + r.passes
      + " FAIL=" + r.fails.length + " ALL CHECKS PASS=" + r.allPass
      + " dir listing unchanged after run=" + clean
      + (postLitter.length ? " litter left: " + postLitter.join(", ") : "")
      + (r.fails.length ? " FAILs: " + failNames(r.fails).join(" | ") : ""));
}

function main() {
  const t0 = Date.now();
  root = mkdtempSync(join(tmpdir(), "08-selftest-"));
  try {
    // 0. Baseline sanity first: if the tracked board is not green, every sabotage
    //    case below would be comparing against a broken baseline.
    greenCase();

    // 1. S1 row height — board direction: real geometry moves, only the row check dies.
    sabotageCase("s1 row height: td vertical padding 20px on an OS-temp copy -> exactly one FAIL, the row-height check",
      "tbody td{padding-top:20px;padding-bottom:20px}",
      [/^listing .* @1440: rows render on a real input and sit at the stated/]);

    // 2. S1 row height — doc direction, missing statement: the check cannot see the
    //    number and fails loudly with rowH null (never a stale literal).
    // 3. S1 row height — doc direction, retuned number: the probe moves WITH the doc.
    // 4. S1 row height — doc restored: the mirror runs green again.
    const { mirrorSystemMd, probeDir } = buildMirror();
    const originalMd = readFileSync(SYSTEM_MD, "utf8");
    if (!ROW_STMT.test(originalMd) || !TOUCH_STMT.test(originalMd)) {
      expect("s1/s7 doc contract: design/system.md still states the row height and the 44px touch floor",
        false, "the harness's statement regexes no longer match design/system.md — the doc or the probe drifted; the harness is stale");
    } else {
      expect("s1/s7 doc contract: design/system.md still states the row height and the 44px touch floor", true,
        "both statement regexes match; the mirror cases below can move the real numbers");
    }

    runMirrorDocCase(probeDir, mdRowMissing(originalMd), originalMd,
      "s1 doc direction: row-height statement removed -> FAIL with rowContract rowH null",
      (r) => r.code === 1 && r.fails.length === 1
        && /^FAIL  listing .* @1440: rows render on a real input and sit at the stated/.test(r.fails[0])
        && r.out.includes('rowContract={"rowH":null,"rowTol":null'), true);

    runMirrorDocCase(probeDir, mdRowRetuned(originalMd), originalMd,
      "s1 doc direction: row statement retuned 52.8 -> 61.8 moves the probe with the doc (RED on the new number)",
      (r) => r.code === 1 && r.fails.length === 1
        && /61\.8px ±1px \(system\.md\)/.test(r.fails[0])
        && r.out.includes('"rowH":61.8'), true);

    runMirrorDocCase(probeDir, mdTouchRetuned(originalMd), originalMd,
      "s7 doc direction: touch floor retuned 44 -> 90 -> the doc-stated check goes RED on the new number",
      (r) => r.code === 1 && r.fails.length === 1
        && /^FAIL  touch target .* @640/.test(r.fails[0])
        && /paints at least 90px/.test(r.fails[0]), true);

    runMirrorDocCase(probeDir, originalMd, originalMd,
      "s7 doc restored: the mirror runs the full probe green again (40 PASS, exit 0)",
      (r) => r.code === 0 && r.passes === 40 && r.fails.length === 0 && r.allPass, false);

    // 5. S1 card relation — the two REDs the relation must keep: inflating the card
    //    outside its stack, and a stacked cell carrying a vertical margin (the
    //    margin-collapse invariant from T4/R3-003, which dies by name).
    sabotageCase("s1 card relation: tbody tr min-height 320px inflates the card outside its stack -> card check RED",
      "tbody tr{min-height:320px}",
      [/^mobile card .* @640 carries the card skeleton/]);
    sabotageCase("s1 card relation: stacked cell carries margin-bottom 12px -> the margin-collapse invariant dies by name (2 FAILs: invariant + withheld relation)",
      'tbody td[data-label="Documento"]{margin-bottom:12px}',
      [/^mobile card .* @640 stacked sum is exact: no stacked cell carries a vertical margin/,
       /^mobile card .* @640 carries the card skeleton/]);

    // 6. S2 offset — a real padding/push on the chip breaks the flush-left check.
    sabotageCase("s2 offset: estado chip pushed margin-left 6px -> flush-left check RED",
      'tbody td[data-label="Estado"] .chip{margin-left:6px}',
      [/^mobile estado .* @640 sits flush-left/]);

    // 7. S5 chip floor — crushing the chip below the token floor dies.
    sabotageCase("s5 chip floor: estado chip padding zeroed -> floor check RED",
      'tbody td[data-label="Estado"] .chip{padding:0}',
      [/^estado cell .* @1440 is its own block/]);

    // 8. S7 touch target — sabotaging the row-action size dies on its own check.
    sabotageCase("s7 touch target: row-action min-height 20px -> touch check RED (worst shorter side drops)",
      'tbody td[data-label="Acciones"] .btn{min-height:20px}',
      [/^touch target .* @640/]);

    // 9. S3 litter ownership, in the mirror (the sweep judges the probe's own dir).
    litterCase(probeDir);

    console.log((bads === 0 ? "ALL EXPECTATIONS PASS (" : bads + " EXPECTATION(S) FAILED OUT OF ") + (oks + bads) + ") in " + ((Date.now() - t0) / 1000).toFixed(1) + "s");
    process.exit(bads === 0 ? 0 : 1);
  } catch (e) {
    expect("harness ran to completion", false, "unhandled: " + (e && e.stack ? e.stack.split("\n")[0] + " (" + (e.stack.split("\n")[1] || "").trim() + ")" : String(e)));
    console.log("SELF-TEST HAD " + bads + " BAD CASE(S) (harness error)");
    process.exit(1);
  }
}
main();
