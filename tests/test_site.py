"""Static checks for the published site in docs/. Standard library only.

Run: python3 -m unittest discover tests
"""
import html as html_module
import json
import re
import struct
import unittest
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / "docs"
URL = "https://sku.autos/"
CARD = URL + "assets/sku-autos-social-v1.png"
DISCLOSURE = (
    "SKU.autos is an independent digital asset owned and developed by Sohadot. "
    "It is offered as a name and conceptual identity, not as an operating company, "
    "product or service."
)


class Page(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.tags, self.text, self.headings, self._skip, self._h = [], [], [], 0, None
        self.feed(html)
        self.body_text = " ".join(" ".join(self.text).split())

    def handle_starttag(self, tag, attrs):
        self.tags.append((tag, dict(attrs)))
        if tag in ("script", "style"):
            self._skip += 1
        if re.fullmatch(r"h[1-6]", tag):
            self._h = [int(tag[1]), ""]

    def handle_endtag(self, tag):
        if tag in ("script", "style"):
            self._skip -= 1
        if self._h and tag == f"h{self._h[0]}":
            self.headings.append((self._h[0], " ".join(self._h[1].split())))
            self._h = None

    def handle_data(self, data):
        if not self._skip:
            self.text.append(data)
        if self._h:
            self._h[1] += data

    def all(self, tag, **want):
        want = {k.rstrip("_"): v for k, v in want.items()}
        return [a for t, a in self.tags if t == tag and all(a.get(k) == v for k, v in want.items())]


def luminance(hex_colour):
    channels = [int(hex_colour[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    r, g, b = [c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4 for c in channels]
    return .2126 * r + .7152 * g + .0722 * b


def contrast(a, b):
    hi, lo = sorted((luminance(a), luminance(b)), reverse=True)
    return (hi + .05) / (lo + .05)


class SiteTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (ROOT / "index.html").read_text(encoding="utf-8")
        cls.css = (ROOT / "assets/style.css").read_text(encoding="utf-8")
        cls.page = Page(cls.html)

    def meta(self, key, value):
        found = self.page.all("meta", **{key: value})
        self.assertEqual(len(found), 1, value)
        return found[0]["content"]

    def test_heading_order(self):
        levels = [level for level, _ in self.page.headings]
        self.assertEqual(levels.count(1), 1)
        self.assertEqual(self.page.headings[0], (1, "SKU . autos From Identity to Autonomy.".replace(" . ", ".")))
        for previous, current in zip(levels, levels[1:]):
            self.assertLessEqual(current, previous + 1)

    def test_canonical_and_social_metadata_agree(self):
        self.assertEqual(self.page.all("link", rel="canonical")[0]["href"], URL)
        self.assertEqual(self.meta("property", "og:url"), URL)
        self.assertEqual(self.meta("property", "og:image"), CARD)
        self.assertEqual(self.meta("name", "twitter:image"), CARD)
        self.assertEqual(self.meta("name", "twitter:card"), "summary_large_image")
        self.assertLessEqual(len(self.meta("name", "description")), 160)

    def test_social_card_is_1200_by_630_png(self):
        data = (ROOT / CARD.removeprefix(URL)).read_bytes()
        self.assertEqual(data[:8], b"\x89PNG\r\n\x1a\n")
        self.assertEqual(struct.unpack(">II", data[16:24]), (1200, 630))

    def test_structured_data_makes_no_company_or_product_claim(self):
        raw = re.search(r'<script type="application/ld\+json">(.*?)</script>', self.html, re.S).group(1)
        types = {node["@type"] for node in json.loads(raw)["@graph"]}
        self.assertEqual(types, {"WebSite", "WebPage"})

    def test_sitemap_and_robots(self):
        ns = {"s": "http://www.sitemaps.org/schemas/sitemap/0.9"}
        locs = [e.text for e in ET.parse(ROOT / "sitemap.xml").iterfind(".//s:loc", ns)]
        self.assertEqual(locs, [URL, URL + "manifesto/", URL + "ontology/", URL + "framework/"])
        self.assertIn(f"Sitemap: {URL}sitemap.xml", (ROOT / "robots.txt").read_text())

    def test_internal_links_and_files_resolve(self):
        ids = [a["id"] for _, a in self.page.tags if a.get("id")]
        self.assertEqual(len(ids), len(set(ids)), "duplicate id")
        for tag, attrs in self.page.tags:
            for ref in (attrs.get("href"), attrs.get("src")):
                if not ref or re.match(r"https?:|mailto:", ref):
                    continue
                if ref.startswith("#"):
                    self.assertIn(ref[1:], ids)
                elif ref.startswith("/"):
                    pass  # links between pages: see ExhibitionTest
                else:
                    self.assertTrue((ROOT / ref).is_file(), ref)
        for ref in re.findall(r"url\(([^)]+)\)", self.css):
            self.assertTrue((ROOT / "assets" / ref).is_file(), ref)

    def test_nothing_is_loaded_from_elsewhere_and_no_script_runs(self):
        self.assertNotRegex(self.css, r"https?:|@import")
        for tag, attrs in self.page.tags:
            if tag == "script":
                self.assertEqual(attrs.get("type"), "application/ld+json")
            if tag == "link" and attrs.get("rel") != "canonical":
                self.assertNotRegex(attrs["href"], r"^(https?:)?//")
            self.assertNotIn(tag, ("iframe", "form", "input", "button"))

    def test_ownership_contact_and_concept_statements(self):
        text = self.page.body_text
        self.assertIn(DISCLOSURE, text)
        self.assertIn("not as an industry standard or an existing piece of software", text)
        self.assertIn("not the registry’s definition of the extension", text)
        self.assertIn("The item, code and assistant are fictional", text)
        mail = [a["href"] for a in self.page.all("a") if a["href"].startswith("mailto:")]
        self.assertEqual([m.split("?")[0] for m in mail], ["mailto:agent@sohadot.com"])

    def test_no_price_or_unsupported_claim(self):
        self.assertNotRegex(
            self.page.body_text,
            r"(?i)[$€£]\s?\d|™|®|asking price|first[- ]ever|world.s first|leading|revolutioni[sz]|guarantee|trusted by|our customers",
        )

    def test_illustrations_are_named_or_hidden(self):
        for attrs in self.page.all("svg"):
            self.assertTrue(attrs.get("aria-hidden") == "true" or attrs.get("aria-label") or attrs.get("aria-labelledby"))

    def test_text_colours_meet_wcag_aa(self):
        c = dict(re.findall(r"--([\w-]+):(#[0-9a-f]{6})", self.css))
        pairs = [(t, b) for t in ("ink", "green", "copper-ink") for b in ("ivory", "paper", "sage-lit")]
        pairs += [("ivory", "green"), ("paper", "green"), ("copper-lit", "green"), ("deep", "copper-lit")]
        for text, ground in pairs:
            if (text, ground) == ("copper-ink", "sage-lit"):
                continue  # not used together
            self.assertGreaterEqual(contrast(c[text], c[ground]), 4.5, f"{text} on {ground}")

    def test_framework_is_linked_from_menu_entrance_idea_and_foot(self):
        self.assertEqual(len(self.page.all("a", href="/framework/")), 4)


class FrameworkTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.html = (ROOT / "framework/index.html").read_text(encoding="utf-8")
        cls.script = (ROOT / "assets/gate.js").read_text(encoding="utf-8")
        cls.css = (ROOT / "assets/framework.css").read_text(encoding="utf-8")
        cls.page = Page(cls.html)

    def test_text_is_exactly_the_approved_copy(self):
        """Everything in <main> except the Gate's own controls and its table."""
        main = re.search(r"<main.*?</main>", self.html, re.S).group()
        main = re.sub(r'  <div class="static".*?(?=</section>)', "", main, flags=re.S)
        self.assertNotIn("gate-app", main)
        main = re.sub(r"<nav.*?</nav>", "", main, flags=re.S)
        text = re.sub(r"\s+", " ", re.sub(r"<[^>]+>", "", re.sub(r"<(?=/?(p|h\d|li|div|section)\b)", " <", main)))
        approved = (Path(__file__).parent / "framework_copy.txt").read_text(encoding="utf-8")
        self.maxDiff = None
        # The disclosure closes the page, after the acquisition link.
        lines = approved.strip().split("\n")
        self.assertEqual(lines[-1], "Strategic acquisition")
        lines[-2:] = lines[:-3:-1]
        self.assertEqual(text.split(), " ".join(lines).split())

    def test_metadata(self):
        meta = {a.get("name") or a.get("property"): a.get("content") for a in self.page.all("meta")}
        self.assertIn("<title>The Autonomous SKU: A Framework for Agentic Commerce | SKU.autos</title>", self.html)
        self.assertEqual(meta["description"], "A framework proposed by Sohadot. Three questions before a system acts on a product: which exact variant, what is known about it, and is the action allowed?")
        self.assertEqual(self.page.all("link", rel="canonical")[0]["href"], URL + "framework/")
        self.assertEqual(meta["og:url"], URL + "framework/")
        self.assertEqual({meta["og:image"], meta["twitter:image"]}, {CARD})
        data = json.loads(re.search(r'ld\+json">(.*?)</script>', self.html, re.S).group(1))
        self.assertEqual((data["@type"], data["isPartOf"]["@type"]), ("WebPage", "WebSite"))

    def test_headings_and_files(self):
        levels = [level for level, _ in self.page.headings]
        self.assertEqual((levels[0], levels.count(1)), (1, 1))
        for previous, current in zip(levels, levels[1:]):
            self.assertLessEqual(current, previous + 1)
        ids = [a["id"] for _, a in self.page.tags if a.get("id")]
        self.assertEqual(len(ids), len(set(ids)))
        for tag, attrs in self.page.tags:
            ref = attrs.get("src") or attrs.get("href") or ""
            if ref.startswith("../"):
                self.assertTrue((ROOT / ref[3:]).is_file(), ref)
        self.assertIn('id="acquire"', (ROOT / "index.html").read_text(encoding="utf-8"))

    def test_gate_uses_the_approved_words(self):
        source = self.html + self.script
        for line in (Path(__file__).parent / "gate_copy.txt").read_text(encoding="utf-8").strip().split("\n"):
            self.assertIn(line, source)
        self.assertNotRegex(self.html, r'type="(radio|checkbox|text)"|<input|<form')

    def test_gate_has_no_network_storage_or_evaluated_code(self):
        self.assertNotRegex(self.script, r"fetch|XMLHttp|WebSocket|EventSource|sendBeacon|import\b|storage|indexedDB|cookie|https?:|eval|innerHTML|location")
        self.assertNotRegex(self.css, r"https?:|@import|url\(")
        self.assertEqual([a["src"] for a in self.page.all("script") if "src" in a], ["../assets/gate.js"])


PAGES = {
    "": None,
    "manifesto": ("Manifesto: Identity Before Autonomy | SKU.autos",
                  "Why a system must know which variant it means, what it knows about it, and whether it may act, before it acts. A thesis proposed by Sohadot."),
    "ontology": ("Ontology: Concepts of the Autonomous SKU | SKU.autos",
                 "Definitions, relationships and constraints behind the SKU.autos framework: variant, identifier, offer facts, evidence states, permission and action."),
    "framework": ("The Autonomous SKU: A Framework for Agentic Commerce | SKU.autos", None),
}


class ReportLinkTest(unittest.TestCase):
    def test_one_button_on_the_landing_page_and_one_on_the_framework(self):
        button = r'<a class="(plate|second)" href="https://zenodo\.org/records/25694920">Read the Research Report</a>'
        for page, style in {"": "second", "framework": "plate", "manifesto": None, "ontology": None}.items():
            html = (ROOT / page / "index.html").read_text(encoding="utf-8")
            self.assertEqual(re.findall(button, html), [style] if style else [], page)
            self.assertEqual(html.count("zenodo"), 1 if style else 0, page)


class ExhibitionTest(unittest.TestCase):
    """The four pages as one work."""

    @classmethod
    def setUpClass(cls):
        cls.html = {name: (ROOT / name / "index.html").read_text(encoding="utf-8") for name in PAGES}
        cls.pages = {name: Page(html) for name, html in cls.html.items()}

    def test_manifesto_and_ontology_are_exactly_the_approved_copy(self):
        for name in ("manifesto", "ontology"):
            main = re.search(r"<main.*?</main>", self.html[name], re.S).group()
            main = re.sub(r"<nav.*?</nav>|<figure.*?</figure>", "", main, flags=re.S)
            text = html_module.unescape(re.sub(r"<[^>]+>", "", re.sub(r"<(?=/?(p|h\d|li|div|section|td|th|tr|dd|dt)\b)", " <", main)))
            approved = (Path(__file__).parent / f"{name}_copy.txt").read_text(encoding="utf-8")
            approved = re.sub(r"^(#+|-) |^\|---.*$", "", approved, flags=re.M).replace("|", " ")
            self.maxDiff = None
            self.assertEqual(text.split(), approved.split(), name)

    def test_menu_is_the_same_everywhere_and_marks_the_page(self):
        for name, html in self.html.items():
            header = Page(re.search(r"<nav.*?</nav>", html, re.S).group())
            links = [a["href"] for a in header.all("a")]
            want = ["/manifesto/", "/ontology/", "/framework/"]
            self.assertEqual(links, want + ["#acquire"] if not name else ["/"] + want + ["/#acquire"], name)
            self.assertEqual([a["href"] for a in header.all("a") if a.get("aria-current") == "page"], [f"/{name}/"] if name else [])

    def test_links_between_pages_reach_a_page_and_a_place_in_it(self):
        for name, page in self.pages.items():
            for a in page.all("a"):
                if re.match(r"https?:|mailto:", a["href"]):
                    continue
                path, _, anchor = a["href"].partition("#")
                target = path.strip("/") if path else name
                self.assertIn(target, self.pages, a["href"])
                if anchor:
                    self.assertIn(anchor, [t.get("id") for _, t in self.pages[target].tags], a["href"])

    def test_metadata_headings_and_disclosure(self):
        for name, page in self.pages.items():
            address = URL + (name + "/" if name else "")
            meta = {a.get("name") or a.get("property"): a.get("content") for a in page.all("meta")}
            self.assertEqual({page.all("link", rel="canonical")[0]["href"], meta["og:url"]}, {address})
            self.assertEqual({meta["og:image"], meta["twitter:image"]}, {CARD})
            levels = [level for level, _ in page.headings]
            self.assertEqual((levels[0], levels.count(1)), (1, 1), name)
            for previous, current in zip(levels, levels[1:]):
                self.assertLessEqual(current, previous + 1, name)
            self.assertIn(DISCLOSURE, page.body_text)
            ids = [t["id"] for _, t in page.tags if t.get("id")]
            self.assertEqual(len(ids), len(set(ids)), name)
            if name:
                title, description = PAGES[name]
                self.assertIn(f"<title>{title}</title>", self.html[name])
                if description:
                    self.assertEqual({meta["description"], meta["og:description"], meta["twitter:description"]}, {description})
                    self.assertNotIn("ld+json", self.html[name])  # human-readable only

    def test_only_the_framework_runs_a_script(self):
        for name, page in self.pages.items():
            self.assertEqual([a["src"] for a in page.all("script") if "src" in a], ["../assets/gate.js"] if name == "framework" else [])
        self.assertNotRegex((ROOT / "assets/exhibition.css").read_text(encoding="utf-8"), r"https?:|@import|url\(")

    def test_drawings_are_named_or_hidden_and_files_exist(self):
        for name, page in self.pages.items():
            for attrs in page.all("svg"):
                self.assertTrue(attrs.get("aria-hidden") == "true" or attrs.get("aria-label") or attrs.get("aria-labelledby"), name)
            for _, attrs in page.tags:
                ref = attrs.get("src") or attrs.get("href") or ""
                if ref.startswith("../"):
                    self.assertTrue((ROOT / ref[3:]).is_file(), ref)


if __name__ == "__main__":
    unittest.main()
