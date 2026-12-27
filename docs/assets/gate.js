// The Gate: a fictional illustration. Invented data, no network calls, nothing stored.
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  const YES = "Yes, verified", NO = "No", UNKNOWN = "Cannot be verified";
  const ASKED = "KNIT-NAVY-M", WARM = "A warm knit", WOOL_FREE = "Must be wool-free";
  const [VARIANT, FIT, PRICE, STOCK, ELIGIBLE, AUTH] = [0, 1, 2, 3, 4, 5];
  const rows = [...document.querySelectorAll("#g-walls fieldset")];
  const knobs = { sku: $("g-sku"), qty: $("g-qty"), unit: $("g-unit"), cur: $("g-cur") };
  let order, need, answers, approval; // approval: null, or the exact order it was given for

  const blank = () => {
    order = { sku: ASKED, qty: "1", unit: "80.00", cur: "USD" };
    need = WARM; answers = rows.map(() => UNKNOWN); approval = null;
  };
  const total = o => (o.qty * o.unit).toFixed(2) + " " + o.cur;
  const key = o => [o.sku, o.qty, total(o)].join("|");
  const approve = () => { approval = { key: key(order), text: `${order.sku}, ${order.qty} for ${total(order)}`, expired: false }; };
  const stale = () => approval !== null && (approval.expired || approval.key !== key(order));

  // A yes the item's own facts contradict cannot be given.
  const contradicted = i => (i === VARIANT && order.sku !== ASKED) || (i === FIT && need === WOOL_FREE);

  function answer(i, value) {
    if (value === YES && contradicted(i)) value = NO;
    answers[i] = value;
    if (i === AUTH) value === YES ? approve() : approval = null;
  }

  // Changing the order reopens every check that depended on what changed. The approval is
  // kept as it was given, so it can be seen not to match.
  function change(field, value) {
    order[field] = value;
    const reopen = { sku: [VARIANT, FIT, PRICE, STOCK, ELIGIBLE], qty: [PRICE, STOCK, ELIGIBLE], unit: [PRICE], cur: [PRICE, ELIGIBLE] }[field];
    reopen.forEach(i => { answers[i] = contradicted(i) ? NO : UNKNOWN; });
    expireIfChanged();
  }
  // Once an approval has stopped matching it stays stale, even if the order is changed back.
  function expireIfChanged() { if (stale()) { approval.expired = true; answers[AUTH] = NO; } }

  const cases = {
    reset() {},
    all() { rows.forEach((_, i) => answer(i, YES)); },
    fit() { need = WOOL_FREE; rows.forEach((_, i) => answer(i, i === FIT ? NO : YES)); },
    none() { rows.forEach((_, i) => answer(i, i === AUTH ? NO : YES)); },
    stale() { cases.all(); change("unit", "92.00"); answer(PRICE, YES); },
  };

  function render() {
    const stop = answers.findIndex(a => a !== YES), old = stale();
    rows.forEach((row, i) => {
      row.dataset.state = stop < 0 || i < stop ? "passed" : i === stop ? "stopped" : "beyond";
      row.classList.toggle("open", answers[i] === YES);
      for (const input of row.querySelectorAll("input")) {
        input.checked = !(i === AUTH && old) && input.value === answers[i];
        input.disabled = input.value === YES && contradicted(i);
      }
    });
    for (const f in knobs) knobs[f].value = order[f];
    document.querySelector(".docket").dataset.sku = order.sku;
    $("g-need").textContent = need;
    $("g-total").textContent = total(order);
    $("g-approval").textContent = !approval ? "None" : old ? `No longer valid. Given for ${approval.text}` : `Given for ${approval.text}`;
    $("g-expire").disabled = !approval || old;
    const name = stop < 0 ? "" : rows[stop].dataset.check;
    const STALE = "The previous approval no longer matches the variant, quantity, amount, currency or valid state. Ask again.";
    let text = "The line passes. Every check is a verified yes, for this variant, quantity and amount.";
    if (stop === AUTH && old) text = `Stopped at Authorization. ${STALE}`;
    else if (stop >= 0) {
      text = `Stopped at ${name}. ` + (answers[stop] === NO ? "The answer is no." : "It cannot be verified, and unknown is not yes.");
      if (old) text += ` ${STALE}`;
    }
    if ($("g-result").textContent !== text) $("g-result").textContent = text;
    document.body.dataset.gate = stop < 0 ? "passed" : "stopped";
    $("g-result").dataset.state = document.body.dataset.gate;
  }

  rows.forEach((row, i) => {
    const box = document.createElement("div");
    box.className = "answers";
    for (const value of [YES, NO, UNKNOWN]) {
      const label = document.createElement("label"), input = document.createElement("input");
      input.type = "radio"; input.name = "check-" + i; input.value = value; input.autocomplete = "off";
      input.addEventListener("change", () => { answer(i, value); render(); });
      label.append(input, value);
      box.append(label);
    }
    row.append(box);
  });
  for (const f in knobs) knobs[f].addEventListener("change", e => { change(f, e.target.value); render(); });
  $("g-expire").addEventListener("click", () => { approval.expired = true; expireIfChanged(); render(); });
  document.querySelectorAll("[data-case]").forEach(b => b.addEventListener("click", () => { blank(); cases[b.dataset.case](); render(); }));

  blank(); render();
  $("gate-static").hidden = true;
  $("gate-app").hidden = false;
})();
