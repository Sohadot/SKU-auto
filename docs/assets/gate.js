// The Gate: a fictional illustration. Invented data, no network calls, nothing stored.
"use strict";

// 1. The logic. No page needed: tests/gate.js runs this part on its own.
const TheGate = (() => {
  const YES = "Yes, verified", NO = "No", UNKNOWN = "Cannot be verified";
  const CHECKS = ["variant", "fit", "price", "stock", "eligible", "auth"];
  const ASKED = "KNIT-NAVY-M";

  // What each check needs, and which kinds of evidence may satisfy it. A claim is in no list.
  const NEEDS = {
    variant: { attributes: ["observed"], anchor: ["observed", "simulated"] }, // the anchor is an item code or an address
    fit: { stated: ["simulated"], specification: ["simulated"] },
    price: { total: ["simulated"] },
    stock: { stock: ["simulated"], delivery: ["simulated"] },
    eligible: { limits: ["simulated"] },
  };

  // Evidence: { need, by, says, text }. No need: shown as context, never decides.
  function derive(check, evidence) {
    const material = evidence.filter(e => e.need);
    const against = material.filter(e => e.says === "contradicts");
    if (against.length) return { answer: NO, why: against.some(e => e.by === "observed" || e.by === "simulated") ? "contradicted" : "inconsistent" };
    const unmet = Object.entries(NEEDS[check]).filter(([need, allowed]) =>
      !material.some(e => e.need === need && e.says === "meets" && allowed.includes(e.by)));
    if (!unmet.length) return { answer: YES, why: "supported" };
    const missing = unmet.every(([need]) => material.filter(e => e.need === need).every(e => e.by === "missing"));
    return { answer: UNKNOWN, why: missing ? "missing" : "unresolved" };
  }

  const money = o => `${o.cur} ${(o.qty * o.unit).toFixed(2)}`;
  const size = o => o.sku.split("-")[2], color = o => ({ NAVY: "Navy", BLACK: "Black" })[o.sku.split("-")[1]];
  const fact = (need, by, says, text) => ({ need, by, says, text });
  const context = (by, text) => ({ by, text });

  // The invented evidence, read for whatever the order currently is.
  const selected = o => fact("attributes", "observed", o.sku === ASKED ? "meets" : "contradicts", `${color(o)} and size ${size(o)} are selected on the page.`);
  const untested = context("", "Not tested: whether a listing leads to this same variant.");
  const need = fact("stated", "simulated", "meets", "The stated need is wool-free, size M.");
  const material = (name, woolFree) => o => [need,
    fact("specification", "simulated", woolFree && size(o) === "M" ? "meets" : "contradicts", `Specification confirmed: ${name}, size ${size(o)}.`)];
  const baseline = {
    variant: o => [selected(o),
      fact("anchor", "observed", "meets", `The item code ${o.sku} is shown, distinct from its siblings.`),
      fact("anchor", "observed", "meets", "The address keeps this variant after a reload."), untested],
    fit: material("cotton", true),
    price: o => [fact("total", "simulated", "meets", `Final total confirmed: ${money(o)}, with no further charges.`),
      context("claimed", `The page states a unit price of ${o.cur} ${o.unit}.`)],
    stock: o => [fact("stock", "simulated", "meets", `Stock confirmed: ${o.qty} of ${o.sku}.`),
      fact("delivery", "simulated", "meets", "Delivery to the buyer's address confirmed."),
      context("claimed", "The page names the seller and the fulfillment party separately.")],
    eligible: () => [fact("limits", "simulated", "meets", "Confirmed: no restrictions apply to this sale.")],
  };

  const CASES = {
    all: { evidence: baseline, record: { kind: "approved" } },
    fit: { evidence: { ...baseline, fit: material("wool blend", false) } },
    none: { evidence: baseline },
    stale: { evidence: baseline, order: { unit: "92.00" }, record: { kind: "approved", unit: "80.00" } },
    group: { evidence: { ...baseline, variant: o => [selected(o),
      fact("anchor", "missing", null, "No item code is given for this size and color."),
      fact("anchor", "observed", null, "After a reload, the page shows the product group."), untested] } },
    split: { evidence: { ...baseline, variant: o => [...baseline.variant(o),
      fact("markup", "claimed", o.sku === "KNIT-BLACK-M" ? "meets" : "contradicts", "The markup names KNIT-BLACK-M.")] } },
    vague: { evidence: { ...baseline, fit: () => [need, fact("specification", "claimed", null, "The page says the knit suits most needs.")] } },
    refused: { evidence: baseline, record: { kind: "refused" } },
  };

  // Changing the order reopens what depended on it. The variant is simply looked at again.
  const REOPENS = { sku: ["fit", "price", "stock", "eligible"], qty: ["price", "stock", "eligible"], unit: ["price"], cur: ["price", "eligible"] };
  const same = (a, b) => ["sku", "qty", "unit", "cur"].every(f => a[f] === b[f]);

  class Gate {
    constructor({ evidence, order, record }) {
      this.evidence = evidence;
      this.order = { sku: ASKED, qty: "1", unit: "80.00", cur: "USD", ...order };
      this.pending = new Set();
      // The one source of permission: what the person decided, and for exactly which order.
      this.record = record ? { ...this.order, expired: false, ...record } : null;
      this.expireIfChanged();
    }
    change(field, value) {
      if (this.order[field] === value) return;
      this.order[field] = value;
      REOPENS[field].forEach(check => this.pending.add(check));
      this.expireIfChanged();
    }
    // Once an approval has stopped matching it stays stale, even if the order is changed back.
    expireIfChanged() { if (this.record?.kind === "approved" && !same(this.record, this.order)) this.record.expired = true; }
    expire() { if (this.record?.kind === "approved") this.record.expired = true; }
    // Reads the evidence for the current order. It adds nothing, so a contradiction or a gap is still there.
    again(check) { this.pending.delete(check); }
    ready() { return CHECKS.slice(0, 5).every(check => this.check(check).answer === YES); }
    decide(kind) { if (this.ready()) this.record = { ...this.order, kind, expired: false }; }
    stale() { return this.record?.kind === "approved" && this.record.expired; }
    approved() { return this.record?.kind === "approved" && !this.record.expired; }

    check(check) {
      if (check === "auth") return this.authorization();
      if (this.pending.has(check)) return { answer: UNKNOWN, why: "pending", evidence: [context("", "The order changed, so the earlier evidence no longer counts.")] };
      const evidence = this.evidence[check](this.order);
      return { ...derive(check, evidence), evidence };
    }
    authorization() {
      const r = this.record, given = r && `${r.sku}, ${r.qty} for ${money(r)}`;
      if (this.approved()) return { answer: YES, why: "supported", evidence: [context("simulated", `Approval given for ${given}.`)] };
      if (this.stale()) return { answer: NO, why: "stale", evidence: [context("simulated", `Approval given for ${given}. No longer valid.`)] };
      if (r && same(r, this.order)) return { answer: NO, why: "refused", evidence: [context("simulated", `Refusal given for ${given}.`)] };
      return { answer: UNKNOWN, why: this.ready() ? "missing" : "unavailable", evidence: [context("missing", "An approval for this order.")] };
    }
    checks() { return CHECKS.map(check => this.check(check)); }
  }
  return { YES, NO, UNKNOWN, CHECKS, CASES, baseline, derive, money, Gate };
})();

// 2. The page.
if (typeof document !== "undefined") (() => {
  const { YES, NO, CHECKS, CASES, Gate, money } = TheGate;
  const $ = id => document.getElementById(id);
  const make = (tag, name, text) => { const e = document.createElement(tag); if (name) e.className = name; if (text) e.textContent = text; return e; };
  const REASONS = {
    variant: { supported: "Selected variant shown and its own item code confirmed.", unresolved: "Only the product group is identified, not this variant.",
      inconsistent: "Inconsistent evidence: the page and its markup name different variants.", contradicted: "This is not the variant that was asked for." },
    fit: { supported: "Confirmed specification meets the stated need.", unresolved: "Fit is stated too vaguely to confirm the need.",
      contradicted: "Confirmed specification does not meet the stated need.", pending: "Order changed. Check again to confirm fit." },
    price: { supported: "Final total and currency confirmed for this order.", missing: "No final total has been established for this order.",
      pending: "Order changed. Check again to confirm the total." },
    stock: { supported: "Confirmed for this variant, quantity and delivery address.", pending: "Order changed. Check again to confirm supply.",
      unresolved: "Stock is stated for the group, not this variant." },
    eligible: { supported: "Sale to this buyer, here, confirmed.", pending: "Order changed. Check again to confirm eligibility.",
      unresolved: "No limits are stated, which does not mean there are none." },
    auth: { supported: "Approval on record for this exact variant, quantity and amount.", missing: "No approval is on record.", refused: "The person refused this order.",
      stale: "The approval was given for a different order or has expired.", unavailable: "Approval can be requested once the five checks above are verified." },
  };
  const STORIES = {
    all: "Every check has sufficient simulated evidence, and an approval is on record for this order.",
    fit: "The item code is right, but the confirmed material is a wool blend and the stated need is wool-free.",
    none: "Every other check is verified, but no approval is on record. Unknown is not yes.",
    stale: "Approved at USD 80.00. The confirmed total is now USD 92.00, so the approval no longer counts.",
    group: "The page identifies the knit, but not this size and color.",
    split: "The page shows navy M; its markup names black M.",
    vague: "The page says the knit suits most needs. That is not a fit.",
    refused: "Every check is verified, and the person refused this order.",
  };
  const PASS = "The line passes. Every check is a verified yes, for this variant, quantity and amount.";
  const STALE = "Stopped at Authorization. The previous approval no longer matches the variant, quantity, amount, currency or valid state. Ask again.";
  const knobs = { sku: $("g-sku"), qty: $("g-qty"), unit: $("g-unit"), cur: $("g-cur") };
  const buttons = [...document.querySelectorAll("[data-case]")], more = $("g-more");
  let gate, current;

  const rows = [...document.querySelectorAll("#g-walls .check")].map((row, i) => {
    const line = make("p", "verdict"), answer = make("b"), reason = make("span", "reason");
    const beyond = make("p", "beyond", "Beyond the stop");
    const details = make("details"), summary = make("summary", "", "Evidence for this check"), tags = make("span", "tags"), list = make("ul", "evidence");
    const again = make("button", "again", "Check again (simulated)");
    answer.tabIndex = -1; again.type = "button"; tags.setAttribute("aria-hidden", "true");
    line.append(answer, " ", reason); summary.append(tags); details.append(summary, list);
    row.querySelector(".question").after(line, beyond, details, again);
    again.addEventListener("click", () => { gate.again(CHECKS[i]); render(); answer.focus(); });
    return { row, answer, reason, beyond, details, tags, list, again, name: row.querySelector("h3").textContent };
  });
  const tag = by => make("span", "tag " + by, by[0].toUpperCase() + by.slice(1));

  function render() {
    const checks = gate.checks(), stop = checks.findIndex(c => c.answer !== YES), stale = gate.stale(), order = gate.order;
    const reopened = CHECKS.findIndex(c => gate.pending.has(c));
    rows.forEach((r, i) => {
      const { answer, why, evidence } = checks[i];
      r.row.dataset.state = stop < 0 || i < stop ? "passed" : i === stop ? "stopped" : "beyond";
      r.row.dataset.answer = answer === YES ? "yes" : answer === NO ? "no" : "unknown";
      r.answer.textContent = answer;
      r.reason.textContent = REASONS[CHECKS[i]][why];
      r.beyond.hidden = r.row.dataset.state !== "beyond";
      r.tags.replaceChildren(...[...new Set(evidence.map(e => e.by).filter(Boolean))].map(tag));
      r.list.replaceChildren(...evidence.map(e => { const li = make("li"); if (e.by) li.append(tag(e.by), " "); li.append(make("span", "", e.text)); return li; }));
      r.again.hidden = !gate.pending.has(CHECKS[i]);
      if (i === reopened) r.again.after($("g-again-note"));
    });
    $("g-again-note").hidden = reopened < 0;
    for (const f in knobs) knobs[f].value = order[f];
    document.querySelector(".docket").dataset.sku = order.sku;
    $("g-total").textContent = money(order);
    const r = gate.record, live = r && (r.kind === "approved" || checks[5].why === "refused");
    $("g-approval").textContent = !live ? "None" : `${r.kind === "approved" ? "Given" : "Refused"} for ${r.sku}, ${r.qty} for ${money(r)}`;
    $("g-stale").hidden = !stale;
    $("g-expire").disabled = !gate.approved();
    $("g-approve").disabled = !gate.ready() || gate.approved();
    $("g-refuse").disabled = !gate.ready() || checks[5].why === "refused";
    const text = stop < 0 ? PASS : checks[stop].why === "stale" ? STALE
      : `Stopped at ${rows[stop].name}. ` + (checks[stop].answer === NO ? "The answer is no." : "It cannot be verified, and unknown is not yes.");
    if ($("g-result").textContent !== text) $("g-result").textContent = text;
    document.body.dataset.gate = document.querySelector(".result").dataset.state = stop < 0 ? "passed" : "stopped";
    return stop;
  }

  function load(name) {
    current = name; gate = new Gate(CASES[name]);
    buttons.forEach(b => b.setAttribute("aria-pressed", String(b.dataset.case === name)));
    more.value = buttons.some(b => b.dataset.case === name) ? "" : name;
    $("g-story").textContent = STORIES[name];
    const stop = render();
    rows.forEach((r, i) => { r.details.open = i === stop; }); // show what the line stopped on
  }

  buttons.forEach(b => b.addEventListener("click", () => load(b.dataset.case)));
  more.addEventListener("change", () => { if (more.value) load(more.value); });
  $("g-reset").addEventListener("click", () => load(current));
  for (const f in knobs) knobs[f].addEventListener("change", e => { gate.change(f, e.target.value); render(); });
  const act = (id, what) => $(id).addEventListener("click", () => { what(); render(); if ($(id).disabled) rows[5].answer.focus(); });
  act("g-approve", () => gate.decide("approved"));
  act("g-refuse", () => gate.decide("refused"));
  act("g-expire", () => gate.expire());

  load("none");
  $("gate-static").hidden = true;
  $("gate-app").hidden = false;
})();
