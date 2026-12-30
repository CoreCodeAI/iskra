#!/usr/bin/env python3
"""Tell Yandex which pages of the site read differently since the last release.

    python3 scripts/indexnow.py https://iskraapi.com /var/lib/iskra/indexnow.json
    python3 scripts/indexnow.py https://iskraapi.com state.json --dry-run

deploy/gcp/remote.sh runs this on the VM once a release is live. It reads every page the
live sitemap lists and compares what a search engine reads from it (the title, the
description and the text of <main>) with the hashes the last accepted submission left in
the state file. New and changed pages are submitted, and pages that left the sitemap, so
that the engine visits them again. A release that changes only code or styles submits
nothing: IndexNow asks for changed addresses only. Text inside <time> is left out, because
the price pages print the day their prices were read.

The notice goes to Yandex's own IndexNow address. The engines that take part share what
they receive (https://www.indexnow.org/faq). Google does not take part.

The key proves the host. web/public/<KEY>.txt holds it and deploy/Caddyfile sends that path
to the site. It is public by design.

Nothing here fails a release: a page that does not answer is skipped, and a refused
submission leaves the state file alone, so the next release tries again.
"""
from html.parser import HTMLParser
import hashlib
import json
from pathlib import Path
import re
import sys
import urllib.error
import urllib.request

KEY = "c4fb45cfafe69ac69eebb7b9047ea564"
ENDPOINT = "https://yandex.com/indexnow"
AGENT = "iskra-release/1.0"
SKIP = {"script", "style", "svg", "template", "noscript", "time"}


class _Reader(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.skip = self.main = 0
        self.in_title = False
        self.title, self.description, self.text = [], "", []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag in SKIP:
            self.skip += 1
        elif tag == "main":
            self.main += 1
        elif tag == "title" and not self.skip:
            self.in_title = True
        elif tag == "meta" and (a.get("name") or "").lower() == "description":
            self.description = a.get("content") or ""

    def handle_endtag(self, tag):
        if tag in SKIP and self.skip:
            self.skip -= 1
        elif tag == "main" and self.main:
            self.main -= 1
        elif tag == "title":
            self.in_title = False

    def handle_data(self, data):
        if self.in_title:
            self.title.append(data)
        elif self.main and not self.skip:
            self.text.append(data)


def fingerprint(html):
    """A hash of what a search engine reads: title, description and the text of <main>."""
    reader = _Reader()
    reader.feed(html)
    parts = [" ".join(reader.title), reader.description, " ".join(reader.text)]
    return hashlib.sha256("\n".join(" ".join(p.split()) for p in parts).encode()).hexdigest()


def fetch(url):
    """(headers, body) of a page that answers 200, else an exception."""
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=20) as response:
        return response.headers, response.read().decode("utf-8", "replace")


def read_pages(origin, get=fetch):
    """The hash of every indexable page in the sitemap, None for one that cannot be read."""
    _, sitemap = get(f"{origin}/sitemap.xml")
    pages = {}
    for url in re.findall(r"<loc>([^<]+)</loc>", sitemap):
        if url != origin and not url.startswith(f"{origin}/"):
            continue
        try:
            headers, html = get(url)
        except (urllib.error.URLError, TimeoutError) as error:
            print(f"indexnow: {url} skipped: {error}")
            pages[url] = None
            continue
        if "noindex" in (headers.get("X-Robots-Tag") or "").lower():
            print(f"indexnow: {url} skipped: noindex")
            continue
        pages[url] = fingerprint(html)
    return pages


def compare(before, now):
    """(addresses to submit, state to keep once they are accepted)."""
    changed = [url for url, digest in now.items() if digest and before.get(url) != digest]
    removed = [url for url in before if url not in now]
    state = {url: digest or before[url] for url, digest in now.items() if digest or url in before}
    return changed + removed, state


def submit(origin, urls):
    body = {"host": origin.split("//")[1], "key": KEY, "keyLocation": f"{origin}/{KEY}.txt", "urlList": urls}
    request = urllib.request.Request(
        ENDPOINT, data=json.dumps(body).encode(), method="POST",
        headers={"Content-Type": "application/json; charset=utf-8", "User-Agent": AGENT},
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.status


def main(argv, get=fetch, send=submit):
    args = [a for a in argv if not a.startswith("--")]
    if len(args) != 2:
        print("usage: indexnow.py <origin> <state-file> [--dry-run]", file=sys.stderr)
        return 2
    origin, state_file = args[0].rstrip("/"), Path(args[1])
    try:
        before = json.loads(state_file.read_text()) if state_file.exists() else {}
        urls, state = compare(before, read_pages(origin, get))
        if not urls:
            print("indexnow: no page reads differently")
            return 0
        print("indexnow: " + " ".join(urls))
        if "--dry-run" in argv:
            return 0
        _, served = get(f"{origin}/{KEY}.txt")
        if served.strip() != KEY:
            print("indexnow: the key file is not served; nothing was submitted")
            return 0
        print(f"indexnow: Yandex answered {send(origin, urls)} for {len(urls)} address(es)")
        state_file.parent.mkdir(parents=True, exist_ok=True)
        state_file.write_text(json.dumps(state, indent=1) + "\n")
    except (urllib.error.URLError, TimeoutError, ValueError, OSError) as error:
        print(f"indexnow: nothing was recorded: {error}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
