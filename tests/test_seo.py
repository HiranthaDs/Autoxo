"""Check crawlable metadata, local links and inventory-refresh discovery."""
import importlib.util
import io
import json
from html.parser import HTMLParser
from pathlib import Path
import tempfile
import unittest
from urllib.parse import unquote, urlsplit
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[1]
PAGES = ['index.html', 'all-vehicles.html', 'contactus.html', 'aboutus.html', 'vezel.html', 'fronx.html']


class Page(HTMLParser):
    def __init__(self, text):
        super().__init__(convert_charrefs=True)
        self.tags = []
        self.visible = []
        self.schemas = []
        self.script = None
        self.feed(text)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        self.tags.append((tag, attrs))
        if tag == 'script':
            self.script = [] if attrs.get('type') == 'application/ld+json' else False

    def handle_data(self, text):
        if isinstance(self.script, list):
            self.script.append(text)
        elif self.script is None:
            self.visible.append(text)

    def handle_endtag(self, tag):
        if tag == 'script':
            if isinstance(self.script, list):
                self.schemas.append(json.loads(''.join(self.script)))
            self.script = None


class SEOTests(unittest.TestCase):
    def test_public_metadata_and_local_page_links(self):
        for name in PAGES:
            with self.subTest(page=name):
                page = Page((ROOT / name).read_text(encoding='utf-8'))
                for tag, key, value in [('link', 'rel', 'canonical'), ('meta', 'name', 'description')]:
                    matches = [a for t, a in page.tags if t == tag and a.get(key) == value]
                    self.assertEqual(len(matches), 1)
                    self.assertTrue(matches[0].get('content') or matches[0].get('href'))
                self.assertTrue(page.schemas)
                for tag, attrs in page.tags:
                    href = attrs.get('href', '')
                    parts = urlsplit(href)
                    if tag == 'a' and not parts.scheme and parts.path.endswith('.html'):
                        self.assertTrue((ROOT / unquote(parts.path.lstrip('/'))).is_file(), href)

    def test_new_faq_answers_are_visible_without_javascript(self):
        for name in ['index.html', 'fronx.html']:
            page = Page((ROOT / name).read_text(encoding='utf-8'))
            visible = ' '.join(' '.join(page.visible).split())
            nodes = []
            for schema in page.schemas:
                nodes.extend(schema if isinstance(schema, list) else schema.get('@graph', [schema]))
            faqs = [node for node in nodes if node.get('@type') == 'FAQPage']
            self.assertEqual(len(faqs), 1)
            for question in faqs[0]['mainEntity']:
                self.assertIn(question['name'], visible)
                self.assertIn(question['acceptedAnswer']['text'], visible)

    def test_inventory_refresh_keeps_model_discovery(self):
        spec = importlib.util.spec_from_file_location('refresh', ROOT / 'scripts/refresh_inventory.py')
        refresh = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(refresh)
        source = io.StringIO('ID,brand,model,year,engine_capacity_cc,price\n1,Suzuki,Fronx,2026,1000,\n')
        with tempfile.TemporaryDirectory() as directory:
            refresh.generate(source, Path(directory))
            tree = ET.parse(Path(directory) / 'vehicles-1.xml')
            urls = [node.text for node in tree.iter() if node.tag.endswith('}loc')]
            self.assertIn(refresh.SITE + 'fronx.html', urls)
            self.assertIn(refresh.SITE + 'vezel.html', urls)
            self.assertEqual(len(urls), len(set(urls)))


if __name__ == '__main__':
    unittest.main()
