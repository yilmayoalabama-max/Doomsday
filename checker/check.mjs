// Checks each configured ticket page and decides whether presales are open.
// Writes docs/status.json. Sets workflow output "opened=<names>" when a site
// flips to open, so the workflow can send a phone notification.
//
// Site options (config.json):
//   urls / url              pages to check; the site is open if ANY of them is open
//   openWhenHtmlMatches     regex on the raw HTML; each match is one bookable session
//   datesFrom               regex with one capture group, used to list session dates
//   closedMarker            text in the HTML that the site shows while presale is closed (informational)
//   openWhenContains        visible-text phrases meaning open (simple mode)
//   closedWhenContains      visible-text phrases meaning closed (simple mode)
import { readFile, writeFile, appendFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const config = JSON.parse(await readFile(new URL(process.env.CONFIG || "config.json", root), "utf8"));
const statusUrl = new URL("docs/status.json", root);

let previous = { sites: {}, history: [] };
try { previous = JSON.parse(await readFile(statusUrl, "utf8")); } catch {}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

async function fetchPage(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, {
        headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml", "Accept-Language": "en-US,en;q=0.9" },
        redirect: "follow",
        signal: AbortSignal.timeout(25000),
      });
      return { status: res.status, ok: res.ok, finalUrl: res.url, html: await res.text() };
    } catch (e) {
      if (attempt >= 2) throw e;
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
}

function judge(site, page) {
  const html = page.html;
  if (site.openWhenHtmlMatches) {
    const sessions = html.match(new RegExp(site.openWhenHtmlMatches, "g")) || [];
    const dates = site.datesFrom
      ? [...new Set([...html.matchAll(new RegExp(site.datesFrom, "g"))].map((m) => m[1]))]
          .sort((a, b) => a.split(".").reverse().join("").localeCompare(b.split(".").reverse().join("")))
      : [];
    const closedMarker = site.closedMarker ? html.includes(site.closedMarker) : false;
    return { state: sessions.length ? "open" : "closed", sessions: sessions.length, dates, closedMarker };
  }
  const text = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
                   .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").toLowerCase();
  const has = (list = []) => list.filter((p) => text.includes(p.toLowerCase()));
  const openHits = has(site.openWhenContains), closedHits = has(site.closedWhenContains);
  const state = openHits.length && !closedHits.length ? "open" : openHits.length ? "maybe" : "closed";
  return { state, openHits, closedHits };
}

async function check(site) {
  const urls = site.urls || [site.url];
  const pages = [];
  for (const url of urls) {
    try {
      const p = await fetchPage(url);
      const r = p.ok ? judge(site, p) : { state: p.status === 404 ? "missing" : "error" };
      pages.push({ url, httpStatus: p.status, ...r });
    } catch (e) {
      pages.push({ url, state: "error", error: String(e.message || e) });
    }
  }
  const open = pages.find((p) => p.state === "open");
  const best = open || pages.find((p) => p.state === "maybe") || pages.find((p) => p.state === "closed");
  if (best) return { ...best, pages };
  // Every page is missing or failed.
  return { state: pages.every((p) => p.state === "missing") ? "maybe" : "error", url: urls[0], pages,
           note: pages.every((p) => p.state === "missing") ? "Movie page disappeared — check the site" : undefined };
}

const now = new Date().toISOString();
const sites = {};
const opened = [];
let history = previous.history || [];
for (const site of config.sites) {
  const r = await check(site);
  const prev = previous.sites?.[site.name];
  const changed = !prev || prev.state !== r.state;
  sites[site.name] = {
    ...r,
    checkedAt: now,
    since: changed ? now : prev.since,
    firstOpenedAt: prev?.firstOpenedAt ?? (r.state === "open" ? now : null),
  };
  if (r.state === "open" && prev?.state !== "open") opened.push(site.name);
  if (changed) history = [{ at: now, site: site.name, from: prev?.state ?? null, to: r.state }, ...history].slice(0, 100);
  console.log(`${site.name}: ${r.state}` + (r.sessions != null ? ` (${r.sessions} sessions${r.dates?.length ? ", " + r.dates.join(" ") : ""})` : "")
    + " | " + r.pages.map((p) => `${p.url} → ${p.httpStatus ?? p.error} ${p.state}`).join(" | "));
}

const anyOpen = Object.values(sites).some((s) => s.state === "open");
const status = { movie: config.movie, releaseDate: config.releaseDate, checkedAt: now, anyOpen, sites, history };
await writeFile(statusUrl, JSON.stringify(status, null, 2) + "\n");

if (process.env.GITHUB_OUTPUT && opened.length) {
  const s = sites[opened[0]];
  await appendFile(process.env.GITHUB_OUTPUT, `opened=${opened.join(", ")}\nurl=${s.url}\ndates=${(s.dates || []).join(", ")}\n`);
}
