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
    for (const name of ["reset", "all", "fit", "none", "stale"]) {
      await page.click(`[data-case=${name}]`);
      const r = await page.evaluate(() => {
        const W = document.documentElement.clientWidth;
        const spill = [...document.querySelectorAll("h1,h2,h3,p,dt,dd,a,li,legend,label,button,select")].filter(e => {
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
      await page.click("[data-case=reset]");
      await page.screenshot({ path: path.join(shots, `framework-${size}.png`), fullPage: true });
      for (const name of ["all", "stale"]) {
        await page.click(`[data-case=${name}]`);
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
  const STALE = "The previous approval no longer matches the variant, quantity, amount, currency or valid state. Ask again.";
  const say = () => page.textContent("#g-result"), preset = n => page.click(`[data-case=${n}]`);
  const set = (n, v) => page.locator(`fieldset[data-check="${n}"] input[value="${v}"]`).check();
  // The drawing has to agree with the words: how many walls the line gets through.
  const drawn = () => page.evaluate(() => [...document.querySelectorAll("#g-walls fieldset")].filter(f => new DOMMatrix(getComputedStyle(f, "::after").transform).d === 1).length);
  const is = async (text, passed, note) => { assert.equal(await say(), text, note); assert.equal(await drawn(), passed, "line: " + note); assert.equal(await page.getAttribute("body", "data-gate"), text === PASS ? "passed" : "stopped"); };

  await is(unknown("Exact variant"), 0, "starts stopped, all unknown");
  assert.equal(await page.locator(`#g-walls input[value="${UNKNOWN}"]:checked`).count(), 6);
  for (let i = 0; i < 6; i++) { await set(names[i], YES); await is(i < 5 ? unknown(names[i + 1]) : PASS, i + 1, "one yes at a time"); }
  for (let i = 0; i < 6; i++) for (const [v, text] of [[NO, no], [UNKNOWN, unknown]]) {
    await preset("all"); await set(names[i], v); await is(text(names[i]), i, `${names[i]}: ${v}`);
  }
  await preset("fit"); await is(no("Fit"), 1, "unmet need");
  assert(await page.locator(`fieldset[data-check=Fit] input[value="${YES}"]`).isDisabled(), "a wool blend cannot be a verified yes for wool-free");
  await preset("none"); await is(no("Authorization"), 5, "no authorization");
  await preset("stale"); await is(`Stopped at Authorization. ${STALE}`, 5, "stale approval");
  await set("Authorization", YES); await is(PASS, 6, "a renewed approval is bound to the new amount");
  assert.match(await page.textContent("#g-approval"), /^Given for KNIT-NAVY-M, 1 for 92\.00 USD$/);

  for (const [knob, value, back, first] of [["#g-sku", "KNIT-NAVY-L", "KNIT-NAVY-M", no("Exact variant")], ["#g-qty", "2", "1", unknown("Price and currency")],
    ["#g-unit", "92.00", "80.00", unknown("Price and currency")], ["#g-cur", "EUR", "USD", unknown("Price and currency")]]) {
    await preset("all"); await page.selectOption(knob, value);
    assert.equal(await say(), `${first} ${STALE}`, `${knob} invalidates`);
    if (knob === "#g-sku") assert(await page.locator(`fieldset[data-check="Exact variant"] input[value="${YES}"]`).isDisabled(), "another variant is not the one asked for");
    await page.selectOption(knob, back);
    for (const n of names.slice(0, 5)) await set(n, YES);
    await is(`Stopped at Authorization. ${STALE}`, 5, `${knob}: changing it back does not revive the approval`);
    await set("Authorization", YES); await is(PASS, 6, "renewed");
  }
  await preset("all"); await page.click("#g-expire"); await is(`Stopped at Authorization. ${STALE}`, 5, "expired approval");
  await preset("reset"); await is(unknown("Exact variant"), 0, "reset");
  assert.deepEqual(await page.evaluate(() => [g("g-sku"), g("g-qty"), g("g-unit"), g("g-cur"), document.getElementById("g-approval").textContent].map(String), await page.evaluate(() => { window.g = id => document.getElementById(id).value; })), ["KNIT-NAVY-M", "1", "80.00", "USD", "None"]);
  assert.equal(requests.length, loaded, "using the Gate makes no request");
  assert.deepEqual(await page.evaluate(async () => [localStorage.length, sessionStorage.length, document.cookie, (await indexedDB.databases()).length]), [0, 0, "", 0]);
  assert.equal(await page.getAttribute("#g-result", "role"), "status");

  // Keyboard alone: tab to every control, see focus, operate a preset and a radio.
  await page.reload();
  const reached = [];
  for (let i = 0; i < 60; i++) {
    await page.keyboard.press("Tab");
    const f = await page.evaluate(() => {
      const e = document.activeElement; if (e === document.body) return null;
      const shown = e.type === "radio" ? e.closest("label") : e, b = shown.getBoundingClientRect();
      return { id: e.name || e.id || e.dataset.case || e.getAttribute("href"), outline: getComputedStyle(shown).outlineStyle, visible: b.bottom > 0 && b.top < innerHeight };
    });
    if (!f) break;
    assert(f.outline === "solid" && f.visible, `focus shown on ${f.id}`); reached.push(f.id);
  }
  for (const id of ["all", "fit", "none", "stale", "reset", "g-sku", "g-qty", "g-unit", "g-cur", "check-0", "check-5", "/#acquire"]) assert(reached.includes(id), `reached ${id}`);
  await page.focus("[data-case=all]"); await page.keyboard.press("Enter"); assert.equal(await say(), PASS);
  await page.focus("input[name=check-3]:checked"); await page.keyboard.press("ArrowRight"); assert.equal(await say(), no("Availability"));

  // The link from the landing page, and the link back.
  await page.goto(url); await page.click("text=Read the framework"); assert.equal(page.url(), url + "framework/");
  await page.click("text=Strategic acquisition"); assert.equal(page.url(), url + "#acquire");
  await page.close();

  const plain = await open({ javaScriptEnabled: false }).catch(() => null);
  assert(plain, "opens without JavaScript");
  assert(await plain.locator("#gate-static").isVisible() && !(await plain.locator("#gate-app").isVisible()), "cases table without JavaScript");
  assert.equal(await plain.locator("#gate-static tbody tr").count(), 4);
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
    await Promise.all([framework(browser, url), everyPage(browser, url)]);
    console.log("browser checks passed");
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exit(1); });
