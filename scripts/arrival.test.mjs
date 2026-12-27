import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { ARRIVAL_SCRIPT } from "../web/src/lib/arrival.ts";

function visit(address, { referrer = "", jar = {}, stored = {} } = {}) {
  const written = [];
  const document = {
    referrer,
    get cookie() { return Object.entries(jar).map(([name, value]) => `${name}=${value}`).join("; "); },
    set cookie(line) {
      written.push(line);
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line);
      jar[name] = value;
    },
  };
  const localStorage = { setItem: (key, value) => { stored[key] = value; } };
  runInNewContext(ARRIVAL_SCRIPT, { location: new URL(address), document, localStorage, URL, URLSearchParams });
  const touch = (name) => jar[name] && JSON.parse(decodeURIComponent(jar[name]));
  return { jar, stored, written, first: touch("cc_ft"), last: touch("cc_lt") };
}

const LINK = "https://iskraapi.com/en?aff=Ivan&utm_source=vk&utm_medium=social&utm_campaign=launch&utm_term=api&utm_content=post";

test("a promotion link leaves its tags and invite code for sign-up", () => {
  const { first, last, stored, written } = visit(LINK, { referrer: "https://www.vk.com/feed" });
  const { a, ...fields } = last;
  assert.deepEqual(fields, { s: "vk", m: "social", c: "launch", t: "api", n: "post", r: "vk.com", l: "/en" });
  assert.ok(Math.abs(a - Date.now() / 1000) < 5);
  assert.deepEqual(first, last);
  assert.equal(stored.aff, "Ivan");
  for (const line of written) assert.match(line, /; Path=\/; Max-Age=7776000; SameSite=Lax; Secure$/);
});

test("a later link replaces the last touch and keeps the first", () => {
  const { jar } = visit(LINK);
  const { first, last } = visit("https://iskraapi.com/?utm_source=habr", { jar });
  assert.equal(first.s, "vk");
  assert.equal(last.s, "habr");
});

test("a plain visit, this site and a sign-in host leave the last touch alone", () => {
  for (const referrer of ["", "https://www.iskraapi.com/", "https://accounts.google.com/", "about:blank"]) {
    const { first, last } = visit("https://iskraapi.com/", { referrer });
    assert.equal(first.r, "", referrer);
    assert.equal(last, undefined, referrer);
  }
});

test("aff wins over ref, and a visit without a code keeps the saved one", () => {
  const { stored } = visit("https://iskraapi.com/?ref=other&aff=Ivan");
  assert.equal(stored.aff, "Ivan");
  assert.equal(visit("https://iskraapi.com/", { stored }).stored.aff, "Ivan");
  assert.equal(visit("https://iskraapi.com/?ref=Olga").stored.aff, "Olga");
});

test("long Cyrillic tags still fit the 1 KB the server accepts", () => {
  const long = encodeURIComponent("я".repeat(300));
  const { jar, last } = visit(`https://iskraapi.com/?utm_source=vk&utm_campaign=${long}&utm_content=${long}`);
  assert.ok(jar.cc_lt.length <= 1024);
  assert.equal(last.c, "я".repeat(40));
});
