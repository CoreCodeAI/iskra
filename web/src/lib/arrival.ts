/**
 * Records how a visitor arrived, in the head of every page, so sign-up can credit the
 * campaign and the inviter. The console reads both: corecode-app web/src/lib/last-touch.ts
 * writes the same cookies on its own pages, and its server parses them at sign-up.
 *
 * - `cc_ft` is the first visit, `cc_lt` the latest one with a utm tag or an outside referrer.
 *   Each holds source, medium, campaign, term, content, referrer host, landing path and time
 *   as JSON, and the server refuses one over 1 KB.
 * - localStorage `aff` is the invite code from `?aff=` or `?ref=`, at most 32 characters.
 *
 * It runs inline, before hydration: a visitor who leaves for the console first would arrive
 * there with this site as the referrer and no tags.
 */
export const ARRIVAL_SCRIPT = String.raw`(function () {
  var query = new URLSearchParams(location.search);
  try {
    var code = ((query.get("aff") || "").trim() || (query.get("ref") || "").trim()).slice(0, 32);
    if (code) localStorage.setItem("aff", code);
  } catch (e) {}

  var bare = function (host) { return host.toLowerCase().replace(/^www\./, ""); };
  var referrer = "";
  try {
    var from = new URL(document.referrer);
    if (/^https?:$/.test(from.protocol) && bare(from.hostname) !== bare(location.hostname)) referrer = bare(from.hostname);
  } catch (e) {}
  // A sign-in host is a step of signing up, not where the visitor came from.
  if (/(^|\.)(oauth\.telegram\.org|connect\.linux\.do|accounts\.google\.com)$/.test(referrer)) referrer = "";

  var tag = function (name) { return query.get("utm_" + name) || ""; };
  var fields = { s: tag("source"), m: tag("medium"), c: tag("campaign"), t: tag("term"), n: tag("content"), r: referrer, l: location.pathname };
  var tagged = fields.s || fields.m || fields.c || fields.t || fields.n || fields.r;
  var value;
  [100, 40, 16].some(function (limit) {
    var touch = { a: Math.floor(Date.now() / 1000) };
    for (var key in fields) touch[key] = fields[key].slice(0, limit);
    try { value = encodeURIComponent(JSON.stringify(touch)); } catch (e) { return false; }
    return value.length <= 1024;
  });
  if (!value || value.length > 1024) return;
  var write = function (name) {
    document.cookie = name + "=" + value + "; Path=/; Max-Age=7776000; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "");
  };
  if (("; " + document.cookie).indexOf("; cc_ft=") < 0) write("cc_ft");
  if (tagged) write("cc_lt");
})()`;
