// Rendered checks. Needs Playwright with Chromium; the site itself has no dependencies.
// Run: node tests/browser.js [folder for screenshots]
const { chromium } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, "../docs"), shots = process.argv[2];
const types = { ".html": "text/html", ".css": "text/css", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2", ".ico": "image/x-icon" };

const server = http.createServer((req, res) => {
  const file = path.join(root, req.url === "/" ? "index.html" : req.url.split("?")[0]);
  if (!fs.existsSync(file)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { "content-type": types[path.extname(file)] || "text/plain" });
  res.end(fs.readFileSync(file));
});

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
    console.log("browser checks passed");
  } finally { await browser.close(); server.close(); }
})().catch(e => { console.error(e); process.exit(1); });
