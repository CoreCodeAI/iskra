import importlib.util
import json
from pathlib import Path
import tempfile
import unittest
import urllib.error

ROOT = Path(__file__).resolve().parent.parent
spec = importlib.util.spec_from_file_location("indexnow", ROOT / "scripts/indexnow.py")
indexnow = importlib.util.module_from_spec(spec)
spec.loader.exec_module(indexnow)

ORIGIN = "https://iskraapi.com"


def page(text, title="T", extra=""):
    return f'<html><head><title>{title}</title><meta name="description" content="D">{extra}</head><body><nav>menu</nav><main>{text}</main></body></html>'


class Site:
    """A stand-in for the live site and for Yandex."""

    def __init__(self, **pages):
        self.pages = {f"{ORIGIN}/{name}": html for name, html in pages.items()}
        self.noindex, self.down, self.sent, self.refuse = set(), set(), [], False
        self.key = indexnow.KEY

    def get(self, url):
        if url in self.down:
            raise urllib.error.URLError("down")
        if url.endswith("/sitemap.xml"):
            return {}, "".join(f"<url><loc>{u}</loc></url>" for u in self.pages)
        if url.endswith(".txt"):
            return {}, self.key
        return ({"X-Robots-Tag": "noindex"} if url in self.noindex else {}), self.pages[url]

    def send(self, origin, urls):
        if self.refuse:
            raise urllib.error.HTTPError(indexnow.ENDPOINT, 429, "Too Many Requests", {}, None)
        self.sent.append(urls)
        return 200


class IndexNow(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.addCleanup(self.dir.cleanup)
        self.state = Path(self.dir.name) / "iskra" / "indexnow.json"
        self.site = Site(a=page("one"), b=page("two"))

    def run_once(self, *flags):
        self.assertEqual(indexnow.main([ORIGIN, str(self.state), *flags], self.site.get, self.site.send), 0)

    def test_first_run_submits_every_page_and_the_next_one_none(self):
        self.run_once()
        self.run_once()
        self.assertEqual(self.site.sent, [[f"{ORIGIN}/a", f"{ORIGIN}/b"]])

    def test_only_a_page_that_reads_differently_is_submitted(self):
        self.run_once()
        self.site.pages[f"{ORIGIN}/a"] = page("one", extra="<style>p{}</style><script>1</script>")
        self.site.pages[f"{ORIGIN}/b"] = page("two and a half")
        self.run_once()
        self.assertEqual(self.site.sent[1:], [[f"{ORIGIN}/b"]])

    def test_a_date_in_time_is_not_a_change(self):
        read = lambda day, price: page(f"Price {price}, <time>{day}</time>")
        self.assertEqual(indexnow.fingerprint(read("30", 13)), indexnow.fingerprint(read("31", 13)))
        self.assertNotEqual(indexnow.fingerprint(read("30", 13)), indexnow.fingerprint(read("30", 14)))

    def test_a_page_that_left_the_sitemap_is_submitted_once(self):
        self.run_once()
        del self.site.pages[f"{ORIGIN}/a"]
        self.run_once()
        self.run_once()
        self.assertEqual(self.site.sent[1:], [[f"{ORIGIN}/a"]])

    def test_a_page_that_does_not_answer_is_neither_submitted_nor_forgotten(self):
        self.run_once()
        self.site.down.add(f"{ORIGIN}/a")
        self.run_once()
        self.site.down.clear()
        self.run_once()
        self.assertEqual(len(self.site.sent), 1)

    def test_a_noindex_page_is_not_submitted(self):
        self.site.noindex.add(f"{ORIGIN}/a")
        self.run_once()
        self.assertEqual(self.site.sent, [[f"{ORIGIN}/b"]])

    def test_a_refused_submission_is_tried_again(self):
        self.site.refuse = True
        self.run_once()
        self.assertFalse(self.state.exists())
        self.site.refuse = False
        self.run_once()
        self.assertEqual(len(self.site.sent), 1)
        self.assertEqual(len(json.loads(self.state.read_text())), 2)

    def test_nothing_is_sent_without_the_key_file_or_in_a_dry_run(self):
        self.run_once("--dry-run")
        self.site.key = "<html>"
        self.run_once()
        self.assertEqual(self.site.sent, [])
        self.assertFalse(self.state.exists())

    def test_the_key_file_is_published_and_routed_to_the_site(self):
        name = f"{indexnow.KEY}.txt"
        self.assertEqual((ROOT / "web/public" / name).read_text(), indexnow.KEY)
        brand = next(l for l in (ROOT / "deploy/Caddyfile").read_text().splitlines() if "@brand path" in l)
        self.assertIn(f"/{name}", brand.split())


if __name__ == "__main__":
    unittest.main()
