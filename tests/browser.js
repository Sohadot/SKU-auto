// Rendered checks. Needs Playwright with Chromium; the site itself has no dependencies.
// Run: node tests/browser.js [folder for screenshots]
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, "../docs"), shots = process.argv[2];
const types = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".ico": "image/x-icon" };

const server = http.createServer((req, res) => {
  const file = path.join(root, req.url.split("?")[0].replace(/\/$/, "/index.html"));
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": types[path.extname(file)] || "text/plain" });
  res.end(fs.readFileSync(file));
});

// Every page: the menu shows every other page, nothing in the header touches, nothing leaves its frame.
async function everyPage(browser, url) {
  const names = ["", "manifesto/", "ontology/", "framework/"], problems = [];
  await Promise.all(names.map(async name => {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    page.on("console", m => problems.push(name + m.text()));
    page.on("pageerror", e => problems.push(name + e));
    page.on("request", r => { if (!r.url().startsWith(url)) problems.push("external: " + r.url()); });
    await page.goto(url + name);
    await page.evaluate(() => document.fonts.ready);
    for (const width of [320, 345, 346, 360, 390, 400, 401, 480, 560, 700, 701, 760, 761, 900, 901, 1024, 1440, 1920, 2560]) {
      await page.setViewportSize({ width, height: 800 });
      const r = await page.evaluate(() => {
        const W = document.documentElement.clientWidth, box = e => e.getBoundingClientRect();
        const links = [...document.querySelectorAll(".top nav a")].filter(a => a.offsetWidth);
        const all = [...document.querySelectorAll(".top > a"), ...links], touching = [];
        all.forEach((x, i) => all.slice(i + 1).forEach(y => {
          const p = box(x), q = box(y);
          if (p.left < q.right + 6 && q.left < p.right + 6 && p.top < q.bottom && q.top < p.bottom) touching.push(x.textContent + "/" + y.textContent);
        }));
        const spill = [...document.querySelectorAll("h1,h2,h3,p,dt,dd,a,li,td,th,figure text")].filter(e => {
          const b = box(e), f = e.tagName === "text" ? box(e.closest("svg")) : { left: 0, right: W };
          return b.width && !e.matches(".skip") && (b.right > f.right + 1 || b.left < f.left - 1);
        }).map(e => e.textContent.slice(0, 40));
        return { hrefs: links.map(a => a.getAttribute("href").replace(/^\/#/, "#")), touching, tall: links.filter(a => box(a).height > 50).length, spill, over: document.documentElement.scrollWidth - W };
      });
      const want = [...(name ? ["/"] : []), "/manifesto/", "/ontology/", "/framework/", "#acquire"];
      assert.deepEqual(r, { hrefs: want, touching: [], tall: 0, spill: [], over: 0 }, `/${name} at ${width}: ${JSON.stringify(r)}`);
    }
    if (shots && !["", "framework/"].includes(name)) for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await page.screenshot({ path: path.join(shots, `${name.slice(0, -1)}-${width}.png`), fullPage: true });
    }
    // Follow every link in the menu and at the foot, at phone size, and tab through the page.
    await page.setViewportSize({ width: 390, height: 800 });
    const count = await page.locator(".top nav a, .directory a, .jump a, .onto a, .onward a").count();
    for (let i = 0; i < count; i++) {
      await page.goto(url + name);
      const link = page.locator(".top nav a, .directory a, .jump a, .onto a, .onward a").nth(i);
      const to = await link.evaluate(a => a.href);
      await link.click(); await page.waitForURL(to);
      assert(await page.evaluate(() => !!document.querySelector("h1") && (!location.hash || !!document.querySelector(location.hash))), `${to} from /${name}`);
    }
    if (name && name !== "framework/") {
      await page.goto(url + name);
      for (let i = await page.locator("a").count(); i > 0; i--) {
        await page.keyboard.press("Tab");
        const f = await page.evaluate(() => { const e = document.activeElement, b = e.getBoundingClientRect(); return { t: e.textContent, ok: getComputedStyle(e).outlineStyle === "solid" && b.bottom > 0 && b.top < innerHeight }; });
        assert(f.ok, `focus shown on ${f.t} on /${name}`);
      }
    }
    await page.close();
  }));
  assert.deepEqual(problems, [], "console or network");
}

async function choose(page, name) {
  if (name === "changed") { await page.click("[data-case=all]"); await page.selectOption("#g-qty", "3"); }
  else if (await page.locator(`[data-case=${name}]`).count()) await page.click(`[data-case=${name}]`);
  else { await page.click("[data-case=all]"); await page.selectOption("#g-more", name); }
}

// The report button: on both pages, readable against the room it stands in, on one line, and reached by keyboard.
async function report(browser, url) {
  await Promise.all(["", "framework/"].map(async name => {
    const page = await browser.newPage({ reducedMotion: "reduce" }), link = page.getByRole("link", { name: "Read the Research Report", exact: true });
    await page.goto(url + name); await page.evaluate(() => document.fonts.ready);
    const look = () => link.evaluate(e => {
      const lum = c => { const [r, g, b] = c.match(/[\d.]+/g).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b; };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + .05) / (y + .05); };
      const clear = c => c === "rgba(0, 0, 0, 0)", style = getComputedStyle(e), b = e.getBoundingClientRect();
      let room = e.parentElement; while (clear(getComputedStyle(room).backgroundColor)) room = room.parentElement;
      const behind = getComputedStyle(room).backgroundColor, fill = clear(style.backgroundColor) ? behind : style.backgroundColor;
      const inner = b.height - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom) - 2 * parseFloat(style.borderTopWidth);
      return { text: ratio(style.color, fill), edge: ratio(fill === behind ? style.borderTopColor : fill, behind), height: b.height, lines: Math.round(inner / parseFloat(style.lineHeight)), inside: b.left >= 0 && b.right <= document.documentElement.clientWidth };
    });
    for (const width of [320, 390, 768, 1024, 1440, 2560]) {
      await page.setViewportSize({ width, height: 900 });
      const r = await look(); assert(r.text >= 4.5 && r.edge >= 3 && r.height >= 44 && r.lines === 1 && r.inside, `report button on /${name} at ${width}: ${JSON.stringify(r)}`);
    }
    await link.hover(); assert((await look()).text >= 4.5, "readable when hovered");
    let reached = false;
    for (let i = 0; i < 80 && !reached; i++) { await page.keyboard.press("Tab"); reached = await link.evaluate(e => e === document.activeElement && getComputedStyle(e).outlineStyle === "solid"); }
    assert(reached, "report button reached by keyboard on /" + name);
    // Answered here, so the check never visits the record.
    await page.route("https://zenodo.org/**", route => route.fulfill({ body: "" }));
    await page.keyboard.press("Enter"); await page.waitForURL("https://zenodo.org/records/25694920");
    await page.close();
  }));
}

async function framework(browser, url) {
  const problems = [], requests = [];
  const open = async (options = {}) => {
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce", ...options });
    page.on("console", m => problems.push(m.text()));
    page.on("pageerror", e => problems.push(String(e)));
    page.on("request", r => { requests.push(r.url()); if (!r.url().startsWith(url)) problems.push("external: " + r.url()); });
    await page.goto(url + "framework/");
    await page.evaluate(() => document.fonts.ready);
    return page;
  };

  for (const width of [320, 375, 390, 700, 768, 900, 901, 1024, 1280, 1440, 1920, 2560]) {
    const page = await open({ viewport: { width, height: 900 } });
    for (const name of ["all", "fit", "none", "stale", "group", "split", "vague", "refused", "changed"]) {
      await choose(page, name);
      await page.evaluate(() => document.querySelectorAll("#gate details").forEach(d => { d.open = true; }));
      const r = await page.evaluate(() => {
        const W = document.documentElement.clientWidth;
        const spill = [...document.querySelectorAll("h1,h2,h3,p,dt,dd,a,li,b,summary,label,button,select")].filter(e => {
          const b = e.getBoundingClientRect(); return b.width && !e.matches(".skip") && (b.right > W + 1 || b.left < -1);
        }).map(e => e.textContent.slice(0, 40));
        const pic = document.querySelector(".docket > svg").getBoundingClientRect();
        const under = [...document.querySelectorAll(".asked dd")].filter(e => { const b = e.getBoundingClientRect(); return b.right > pic.left && b.top < pic.bottom && b.bottom > pic.top; }).length;
        return { over: document.documentElement.scrollWidth - W, spill, under };
      });
      if (r.over || r.under || r.spill.length) console.error(width, name, r);
      assert.deepEqual(r, { over: 0, spill: [], under: 0 }, `framework layout at ${width}, ${name}`);
    }
    if (shots && (width === 1440 || width === 390)) {
      const size = width === 1440 ? "desktop-1440" : "mobile-390";
      await page.addStyleTag({ content: ".result,.side{position:static!important}" }); // pinned bars mislead in a full-length picture
      await choose(page, "none");
      await page.screenshot({ path: path.join(shots, `framework-${size}.png`), fullPage: true });
      for (const name of ["all", "stale", "split", "changed"]) {
        await choose(page, name);
        await page.locator("#gate").screenshot({ path: path.join(shots, `gate-${name}-${size}.png`) });
      }
    }
    await page.close();
  }

  const page = await open(), loaded = requests.length;
  const YES = "Yes, verified", NO = "No", UNKNOWN = "Cannot be verified";
  const names = ["Exact variant", "Fit", "Price and currency", "Availability", "Eligibility", "Authorization"];
  const PASS = "The line passes. Every check is a verified yes, for this variant, quantity and amount.";
  const no = n => `Stopped at ${n}. The answer is no.`, unknown = n => `Stopped at ${n}. It cannot be verified, and unknown is not yes.`;
  const STALE = "Stopped at Authorization. The previous approval no longer matches the variant, quantity, amount, currency or valid state. Ask again.";
  const say = () => page.textContent("#g-result"), row = n => page.locator("#g-walls .check").nth(names.indexOf(n));
  const again = n => row(n).locator(".again").click(), shows = async (n, answer, reason) => assert.deepEqual([await row(n).locator(".verdict b").textContent(), await row(n).locator(".reason").textContent()], [answer, reason], n);
  const waiting = () => page.evaluate(() => [...document.querySelectorAll("#g-walls .check")].filter(c => !c.querySelector(".again").hidden).map(c => c.querySelector("h3").textContent));
  const notice = () => page.locator("#g-stale").isVisible();
  // The drawing has to agree with the words: how many walls the line gets through.
  const drawn = () => page.evaluate(() => [...document.querySelectorAll("#g-walls .check")].filter(f => new DOMMatrix(getComputedStyle(f, "::after").transform).d === 1).length);
  const is = async (text, passed, note) => { assert.equal(await say(), text, note); assert.equal(await drawn(), passed, "line: " + note); assert.equal(await page.getAttribute("body", "data-gate"), text === PASS ? "passed" : "stopped"); };

  await is(unknown("Authorization"), 5, "opens on a complete record without an approval");
  assert.equal(await page.locator("#gate input, #gate [contenteditable], #gate textarea").count(), 0, "no answer can be chosen or typed");
  const cases = { all: [PASS, 6], fit: [no("Fit"), 1], none: [unknown("Authorization"), 5], stale: [STALE, 5], group: [unknown("Exact variant"), 0], split: [no("Exact variant"), 0], vague: [unknown("Fit"), 1], refused: [no("Authorization"), 5] };
  for (const [name, [text, passed]] of Object.entries(cases)) {
    await choose(page, name); await is(text, passed, name);
    assert.equal(await notice(), name === "stale", "stale notice: " + name);
    assert.equal(await page.locator("#g-walls details[open]").count(), passed < 6 ? 1 : 0, "the evidence it stopped on is open");
    assert.equal(await page.locator("#g-walls .beyond:visible").count(), Math.max(0, 5 - passed), "beyond the stop: " + name);
    assert.equal(await page.locator("[data-case][aria-pressed=true]").count(), ["all", "fit", "none", "stale"].includes(name) ? 1 : 0);
  }
  await shows("Authorization", NO, "The person refused this order.");
  await choose(page, "split"); await shows("Exact variant", NO, "Inconsistent evidence: the page and its markup name different variants.");
  assert.deepEqual(await waiting(), [], "nothing to check again before the order changes");

  for (const [knob, value, back, reopened, first] of [["#g-sku", "KNIT-NAVY-L", "KNIT-NAVY-M", names.slice(1, 5), no("Exact variant")], ["#g-qty", "2", "1", names.slice(2, 5), unknown("Price and currency")],
    ["#g-unit", "92.00", "80.00", ["Price and currency"], unknown("Price and currency")], ["#g-cur", "EUR", "USD", ["Price and currency", "Eligibility"], unknown("Price and currency")]]) {
    await choose(page, "all"); await page.selectOption(knob, value);
    assert.equal(await say(), first, knob); assert(await notice(), knob + " makes the approval stale"); assert.deepEqual(await waiting(), reopened, knob);
    assert(await page.locator("#g-approve").isDisabled() && await page.locator("#g-refuse").isDisabled(), "nothing to approve yet");
    await page.selectOption(knob, back);
    for (const n of await waiting()) await again(n);
    await is(STALE, 5, `${knob}: changing it back does not revive the approval`);
    await page.click("#g-approve"); await is(PASS, 6, "a fresh approval"); assert(!(await notice()));
  }
  await choose(page, "all"); await page.selectOption("#g-unit", "92.00"); await shows("Price and currency", UNKNOWN, "Order changed. Check again to confirm the total.");
  await again("Price and currency"); await is(STALE, 5, "the old approval does not cover the new total");
  assert.equal(await page.textContent("#g-approval"), "Given for KNIT-NAVY-M, 1 for USD 80.00");
  await page.click("#g-approve"); assert.equal(await page.textContent("#g-approval"), "Given for KNIT-NAVY-M, 1 for USD 92.00"); await is(PASS, 6, "bound to the new total");
  await page.click("#g-expire"); await is(STALE, 5, "expired"); assert(await page.locator("#g-expire").isDisabled());
  await page.click("#g-approve"); await page.click("#g-refuse"); await is(no("Authorization"), 5, "refused");
  // A contradiction is still there after checking again.
  await choose(page, "fit"); await page.selectOption("#g-sku", "KNIT-BLACK-M"); await page.selectOption("#g-sku", "KNIT-NAVY-M");
  for (const n of await waiting()) await again(n);
  await is(no("Fit"), 1, "still a wool blend"); assert(await page.locator("#g-approve").isDisabled());
  await page.click("#g-reset"); await is(no("Fit"), 1, "reset keeps the case"); assert.deepEqual(await waiting(), []);

  assert.equal(requests.length, loaded, "using the Gate makes no request");
  assert.deepEqual(await page.evaluate(async () => [localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length]), [0, 0, "", 0]);
  assert.equal(await page.getAttribute("#g-result", "role"), "status");

  // The item and the result fit a small laptop screen together, in the longest state.
  for (const height of [720, 800, 900]) {
    await page.setViewportSize({ width: 1280, height }); await choose(page, "stale");
    const side = await page.evaluate(() => document.querySelector(".side").offsetHeight); assert(side <= height - 20, `side panel ${side} at height ${height}`);
  }

  // Keyboard alone: tab to every control, see focus, and take an order from changed to approved.
  await page.setViewportSize({ width: 1280, height: 800 }); await page.reload();
  const reached = [];
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(() => {
      const e = document.activeElement; if (e === document.body) return null;
      const b = e.getBoundingClientRect();
      return { id: e.id || e.dataset.case || e.getAttribute("href") || e.tagName, outline: getComputedStyle(e).outlineStyle, visible: b.bottom > 0 && b.top < innerHeight };
    });
    if (!f) break;
    assert(f.outline === "solid" && f.visible, `focus shown on ${f.id}`); reached.push(f.id);
  }
  for (const id of ["all", "fit", "none", "stale", "g-more", "g-reset", "g-sku", "g-qty", "g-unit", "g-cur", "g-approve", "g-refuse", "/#acquire"]) assert(reached.includes(id), `reached ${id}`);
  assert.equal(reached.filter(id => id === "SUMMARY").length, 7, "the legend and six evidence lists");
  await page.focus("[data-case=all]"); await page.keyboard.press("Enter"); assert.equal(await say(), PASS);
  await page.selectOption("#g-unit", "92.00");
  await row("Price and currency").locator(".again").focus(); await page.keyboard.press("Enter"); assert.equal(await say(), STALE);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), YES, "focus goes to the new answer");
  await page.focus("#g-approve"); await page.keyboard.press("Space"); assert.equal(await say(), PASS);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), YES, "focus is not lost with the button");
  await row("Fit").locator("summary").focus(); await page.keyboard.press("Enter"); assert(await row("Fit").locator(".evidence").isVisible());

  // The link from the landing page, and the link back.
  await page.goto(url); await page.click("text=Read the framework"); assert.equal(page.url(), url + "framework/");
  await page.click("text=Strategic acquisition"); assert.equal(page.url(), url + "#acquire");
  await page.close();

  const plain = await open({ javaScriptEnabled: false }).catch(() => null);
  assert(plain, "opens without JavaScript");
  assert(await plain.locator("#gate-static").isVisible() && !(await plain.locator("#gate-app").isVisible()), "cases table without JavaScript");
  assert.equal(await plain.locator("#gate-static tbody tr").count(), 8);
  if (shots) await plain.locator("#gate").screenshot({ path: path.join(shots, "gate-no-javascript.png") });
  await plain.close();
  assert.deepEqual(problems, [], "console or network on /framework/");
}

(async () => {
  await new Promise(r => server.listen(0, r));
  const url = `http://localhost:${server.address().port}/`, browser = await chromium.launch();
  try {
    for (const width of [320, 375, 390, 700, 768, 820, 901, 1024, 1280, 1440, 1920, 2560]) {
      const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: "reduce" });
      const problems = [];
      page.on("console", m => problems.push(m.text()));
      page.on("pageerror", e => problems.push(String(e)));
      page.on("requestfailed", r => problems.push(r.url()));
      page.on("request", r => { if (!r.url().startsWith(url)) problems.push("external: " + r.url()); });
      await page.goto(url);
      const r = await page.evaluate(async () => {
        await document.fonts.ready;
        const W = document.documentElement.clientWidth, d = document.querySelector(".domain");
        const range = document.createRange(); range.selectNodeContents(d);
        const spill = [...document.querySelectorAll("h1,h2,h3,h4,p,dt,dd,a,td,th,text")].filter(e => {
          const b = e.getBoundingClientRect(); if (!b.width || e.matches(".skip")) return false;
          const box = e.tagName === "text" ? e.closest("svg").getBoundingClientRect() : { left: 0, right: W, top: -Infinity };
          return b.right > box.right + 1 || b.left < box.left - 1 || b.top < box.top - 1;
        }).map(e => e.textContent.slice(0, 40));
        return { W, scroll: document.documentElement.scrollWidth, domain: range.getBoundingClientRect().width / W, font: document.fonts.check("700 20px Archivo"), spill,
          animations: document.getAnimations().length };
      });
      assert.equal(r.scroll, r.W, `horizontal overflow at ${width}`);
      assert.deepEqual(r.spill, [], `text outside its frame at ${width}`);
      assert(r.domain > .8 && r.domain < 1, `domain width ${r.domain} at ${width}`);
      assert(r.font, "typeface loaded");
      assert.equal(r.animations, 0, "no animation when reduced motion is requested");
      assert.deepEqual(problems, [], `console or network at ${width}`);
      if (shots && (width === 1440 || width === 390)) {
        fs.mkdirSync(shots, { recursive: true });
        await page.screenshot({ path: path.join(shots, width === 1440 ? "desktop-1440.png" : "mobile-390.png"), fullPage: true });
      }
      await page.close();
    }

    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
    await page.goto(url);
    const links = await page.locator("a").count(), seen = [];
    for (let i = 0; i < links; i++) {
      await page.keyboard.press("Tab");
      seen.push(await page.evaluate(() => {
        const e = document.activeElement, b = e.getBoundingClientRect();
        return { href: e.getAttribute("href"), outline: getComputedStyle(e).outlineStyle, visible: b.bottom > 0 && b.top < innerHeight };
      }));
    }
    assert.equal(seen[0].href, "#main", "skip link comes first");
    assert.equal(new Set(seen.map(s => s.href)).size, await page.evaluate(() => new Set([...document.links].map(a => a.getAttribute("href"))).size), "every link is reachable");
    for (const s of seen) assert(s.outline === "solid" && s.visible, `focus shown on ${s.href}`);

    await page.goto(url);
    await page.keyboard.press("Tab"); await page.keyboard.press("Enter");
    assert.equal(await page.evaluate(() => document.activeElement.id), "main", "skip link moves focus");
    await page.close();
    await Promise.all([framework(browser, url), everyPage(browser, url), report(browser, url)]);
    console.log("browser checks passed");
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exit(1); });
