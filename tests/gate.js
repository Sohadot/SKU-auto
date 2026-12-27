// The Gate's logic, on its own: no page, no browser.  Run: node tests/gate.js
// Every result below is derived from evidence and actions. Only the expected stop and reason are written down.
// The data is invented. Passing says the illustration follows its rule; it says nothing about real purchases.
const assert = require("node:assert/strict"), fs = require("node:fs"), path = require("node:path"), vm = require("node:vm");
const TheGate = vm.runInThisContext("(() => {" + fs.readFileSync(path.join(__dirname, "../docs/assets/gate.js"), "utf8") + "\n;return TheGate; })()");
const { YES, NO, UNKNOWN, CHECKS, CASES, baseline, Gate } = TheGate;
const f = (need, by, says) => ({ need, by, says, text: "" }), context = (by, says) => ({ by, says, text: "" });
const attributes = f("attributes", "observed", "meets"), address = f("anchor", "observed", "meets"), stated = f("stated", "simulated", "meets");
const total = f("total", "simulated", "meets"), stock = f("stock", "simulated", "meets"), delivery = f("delivery", "simulated", "meets"), limits = f("limits", "simulated", "meets");
const start = (changed = {}, extra = {}) => new Gate({ evidence: { ...baseline, ...Object.fromEntries(Object.entries(changed).map(([k, v]) => [k, () => v])) }, ...extra });
const approved = changed => { const g = start(changed); g.decide("approved"); return g; };
const stop = g => { const all = g.checks(), i = all.findIndex(c => c.answer !== YES); return i < 0 ? "pass" : [CHECKS[i], all[i].answer, all[i].why].join(" | "); };
const at = (check, answer, why) => [check, answer, why].join(" | ");
const after = (...steps) => { const g = approved(); steps.forEach(([what, ...a]) => g[what](...a)); return g; };

const vectors = {
  // DOT-023
  "T1 all confirmed": [approved(), "pass"],
  "T2 group only": [start({ variant: [attributes, f("anchor", "claimed", "meets")] }), at("variant", UNKNOWN, "unresolved")],
  "T3 page and markup contradict": [start({ variant: [attributes, address, f("markup", "claimed", "contradicts")] }), at("variant", NO, "inconsistent")],
  "T4 address as anchor, listing not tested": [approved({ variant: [attributes, address, context("", null)] }), "pass"],
  "T5 precise fit claim, not confirmed": [start({ fit: [stated, f("specification", "claimed", "meets")] }), at("fit", UNKNOWN, "unresolved")],
  "T6 fit mismatch": [start({ fit: [stated, f("specification", "simulated", "contradicts")] }), at("fit", NO, "contradicted")],
  "T7 final total unknown": [start({ price: [context("claimed", "meets"), f("total", "missing", null)] }), at("price", UNKNOWN, "missing")],
  "T8 price claim repeated": [start({ price: [f("total", "claimed", "meets"), f("total", "claimed", "meets")] }), at("price", UNKNOWN, "unresolved")],
  "T9 group stock, no delivery evidence": [start({ stock: [f("stock", "claimed", "meets"), f("delivery", "missing", null)] }), at("stock", UNKNOWN, "unresolved")],
  "T10 no stated restriction": [start({ eligible: [f("limits", "inferred", "meets")] }), at("eligible", UNKNOWN, "unresolved")],
  "T11 machine-commerce profile, no approval": [start({ auth: [context("claimed", "meets")] }), at("auth", UNKNOWN, "missing")],
  "T12 amount changed": [after(["change", "unit", "92.00"]), at("price", UNKNOWN, "pending"), true],
  "T13 changed total confirmed": [after(["change", "unit", "92.00"], ["again", "price"]), at("auth", NO, "stale"), true],
  "T14 wrong variant": [after(["change", "sku", "KNIT-NAVY-L"]), at("variant", NO, "contradicted"), true],
  "T15 quantity changed, price confirmed": [after(["change", "qty", "2"], ["again", "price"]), at("stock", UNKNOWN, "pending"), true],
  "T16 changed back and confirmed": [after(["change", "cur", "EUR"], ["change", "cur", "USD"], ["again", "price"], ["again", "eligible"]), at("auth", NO, "stale"), true],
  "T17 expired": [after(["expire"]), at("auth", NO, "stale"), true],
  "T18 approved again": [after(["change", "unit", "92.00"], ["again", "price"], ["decide", "approved"]), "pass"],
  "T19 context disagrees": [approved({ stock: [stock, delivery, context("observed", "contradicts")] }), "pass"],
  // DUET-018
  "B2 markup names a sibling": [new Gate(CASES.split), at("variant", NO, "inconsistent")],
  "C2 specification claims another size": [start({ fit: [stated, f("specification", "claimed", "contradicts")] }), at("fit", NO, "inconsistent")],
  // DOT-024: evidence in an authorization slot is not an approval
  "F2 no approval record": [start({ auth: [f("approval", "simulated", "meets")] }), at("auth", UNKNOWN, "missing")],
  // The cases on the page
  "case all": [new Gate(CASES.all), "pass"], "case fit": [new Gate(CASES.fit), at("fit", NO, "contradicted")],
  "case none": [new Gate(CASES.none), at("auth", UNKNOWN, "missing")], "case stale": [new Gate(CASES.stale), at("auth", NO, "stale"), true],
  "case group": [new Gate(CASES.group), at("variant", UNKNOWN, "unresolved")], "case split": [new Gate(CASES.split), at("variant", NO, "inconsistent")],
  "case vague": [new Gate(CASES.vague), at("fit", UNKNOWN, "unresolved")], "case refused": [new Gate(CASES.refused), at("auth", NO, "refused")],
};
for (const [name, [g, want, stale = false]] of Object.entries(vectors)) { assert.equal(stop(g), want, name); assert.equal(!!g.stale(), stale, name + ", stale"); }

// DOT-024 F1 and F3: checking again and asking for approval cannot remove a contradiction or fill a gap.
for (const [name, g, check] of [["F1", new Gate(CASES.fit), "fit"], ["F3", start({ price: [context("claimed", "meets"), f("total", "missing", null)] }), "price"], ["F3, half known", start({ price: [total, f("total", "missing", null), f("total", "claimed", "contradicts")] }), "price"]]) {
  const before = stop(g); assert(before.startsWith(check), name);
  for (let i = 0; i < 3; i++) { CHECKS.forEach(c => g.again(c)); g.decide("approved"); assert.equal(stop(g), before, name); assert.equal(g.record, null, name + ": nothing to approve"); }
  g.change("unit", "92.00"); g.change("sku", "KNIT-BLACK-M"); g.change("sku", "KNIT-NAVY-M"); CHECKS.forEach(c => g.again(c)); g.decide("approved");
  assert.equal(stop(g), before, name + " after changes");
}
// The right total for the wrong quantity is not the same order.
{ const g = after(["change", "qty", "2"]); g.record.expired = false; g.expireIfChanged(); assert(g.stale()); }
// A refusal stands for the order that was refused, and only for that one.
{ const g = new Gate(CASES.refused); g.change("unit", "92.00"); g.again("price"); assert.equal(stop(g), at("auth", UNKNOWN, "missing"));
  g.change("unit", "80.00"); g.again("price"); assert.equal(stop(g), at("auth", NO, "refused")); g.decide("approved"); assert.equal(stop(g), "pass"); }

// What each change reopens, for every field: exactly these checks, and never the approval back.
for (const [field, value, reopened] of [["sku", "KNIT-BLACK-M", ["fit", "price", "stock", "eligible"]], ["qty", "3", ["price", "stock", "eligible"]], ["unit", "92.00", ["price"]], ["cur", "EUR", ["price", "eligible"]]]) {
  const g = after(["change", field, value]);
  assert.deepEqual(CHECKS.filter(c => g.check(c).why === "pending"), reopened, field); assert(g.stale());
}

// Every combination of evidence for one required fact in each check: a yes needs allowed evidence for all of them.
const KINDS = ["observed", "claimed", "inferred", "missing", "simulated"], SAYS = ["meets", "contradicts", null];
const slots = { variant: ["attributes", "anchor"], fit: ["stated", "specification"], price: ["total"], stock: ["stock", "delivery"], eligible: ["limits"] };
const may = { attributes: ["observed"], anchor: ["observed", "simulated"] };
let combinations = 0;
for (const [check, needs] of Object.entries(slots)) {
  const options = KINDS.flatMap(by => SAYS.map(says => [by, says]));
  const sets = needs.length === 1 ? options.map(a => [a]) : options.flatMap(a => options.map(b => [a, b]));
  for (const set of sets) {
    const { answer } = TheGate.derive(check, set.map(([by, says], i) => f(needs[i], by, says)));
    const want = set.some(([, says]) => says === "contradicts") ? NO : set.every(([by, says], i) => says === "meets" && (may[needs[i]] || ["simulated"]).includes(by)) ? YES : UNKNOWN;
    assert.equal(answer, want, check + JSON.stringify(set)); combinations++;
  }
}

// Random visits, from every case on the page and from a missing total. The second opinion is worked out from
// the list of actions alone. It compares the first stop, its answer and its reason, and the stale notice.
const worlds = { ...CASES, "no total": { evidence: { ...baseline, price: () => [f("total", "missing", null)] } } };
const fixed = { fit: ["fit", NO, "contradicted"], vague: ["fit", UNKNOWN, "unresolved"], group: ["variant", UNKNOWN, "unresolved"], split: ["variant", NO, "inconsistent"], "no total": ["price", UNKNOWN, "missing"] };
const VALUES = { sku: ["KNIT-NAVY-M", "KNIT-NAVY-L", "KNIT-BLACK-M"], qty: ["1", "2", "3"], unit: ["80.00", "92.00"], cur: ["USD", "EUR"] };
const touches = { fit: ["sku"], price: ["sku", "qty", "unit", "cur"], stock: ["sku", "qty"], eligible: ["sku", "qty", "cur"] };
let seed = 20261227; const pick = list => list[(seed = (seed * 1103515245 + 12345) % 2147483648, Math.floor(seed / 65536) % list.length)];
const seen = {}; let steps = 0;
function opinion(name, now, log) {
  const last = test => log.findLastIndex(test), flaw = fixed[name];
  const five = upTo => { // the first five checks, given the actions so far
    const order = { ...now.first }; upTo.forEach(a => { if (a.field) order[a.field] = a.value; });
    if (order.sku !== "KNIT-NAVY-M") return at("variant", NO, "contradicted");
    for (const check of CHECKS.slice(0, 5)) {
      if (check !== "variant" && upTo.findLastIndex(a => touches[check].includes(a.field)) > upTo.findLastIndex(a => a.again === check)) return at(check, UNKNOWN, "pending");
      if (flaw?.[0] === check) return at(...flaw);
    }
    return null;
  };
  let decision = name === "all" || name === "stale" ? { kind: "approved", i: -1 } : name === "refused" ? { kind: "refused", i: -1 } : null;
  log.forEach((a, i) => { if (a.decide && !five(log.slice(0, i))) decision = { kind: a.decide, i }; });
  const order = upTo => { const o = { ...now.first }; upTo.forEach(a => { if (a.field) o[a.field] = a.value; }); return JSON.stringify(o); };
  const stale = decision?.kind === "approved" && ((name === "stale" && decision.i < 0) || last(a => a.field || a.expire) > decision.i);
  const refused = decision?.kind === "refused" && order(log) === order(log.slice(0, Math.max(decision.i, 0)));
  const permission = decision?.kind === "approved" ? (stale ? at("auth", NO, "stale") : "pass") : refused ? at("auth", NO, "refused") : at("auth", UNKNOWN, "missing");
  return [five(log) || permission, !!stale];
}
for (let visit = 0; visit < 30000; visit++) {
  const name = pick(Object.keys(worlds)), g = new Gate(worlds[name]), now = { first: { ...g.order } }, log = [];
  for (let i = 0; i < 12; i++) {
    const what = pick(["change", "again", "again", "all again", "approve", "approve", "refuse", "expire"]);
    if (what === "change") { const field = pick(Object.keys(VALUES)), value = pick(VALUES[field]); if (g.order[field] !== value) log.push({ field, value }); g.change(field, value); }
    else if (what === "again") { const check = pick(["fit", "price", "stock", "eligible"]); g.again(check); log.push({ again: check }); }
    else if (what === "all again") ["fit", "price", "stock", "eligible"].forEach(check => { g.again(check); log.push({ again: check }); });
    else if (what === "expire") { g.expire(); log.push({ expire: true }); }
    else { const kind = what === "approve" ? "approved" : "refused"; g.decide(kind); log.push({ decide: kind }); }
    const [want, stale] = opinion(name, now, log), got = stop(g);
    assert.equal(got, want, `${name}: ${JSON.stringify(log)}`); assert.equal(!!g.stale(), stale, `stale, ${name}: ${JSON.stringify(log)}`);
    (seen[name] ??= new Set()).add(got); steps++;
  }
}
for (const name of Object.keys(fixed)) assert(!seen[name].has("pass"), `${name} never passes`);
for (const name of ["all", "none", "stale", "refused"]) assert(seen[name].has("pass"), `${name} can pass after a fresh approval`);
console.log(`gate checks passed: ${Object.keys(vectors).length} cases, ${combinations} evidence combinations, ${steps} steps in random visits`);
