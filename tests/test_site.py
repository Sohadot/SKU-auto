"""Static checks for the published site in docs/. Standard library only.

Run: python3 -m unittest discover tests
"""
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
        self.assertEqual(locs, [URL])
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


if __name__ == "__main__":
    unittest.main()
