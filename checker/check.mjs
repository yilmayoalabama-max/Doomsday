// Fetches each configured ticket page and decides whether presales are open.
// Writes docs/status.json. Sets workflow output "opened=<names>" when a site
// flips to open, so the workflow can send a phone notification.
import { readFile, writeFile, appendFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const config = JSON.parse(await readFile(new URL("config.json", root), "utf8"));
const statusUrl = new URL("docs/status.json", root);

let previous = { sites: {}, history: [] };
try { previous = JSON.parse(await readFile(statusUrl, "utf8")); } catch {}

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36";

async function check(site) {
  const started = Date.now();
  try {
    const res = await fetch(site.url, {
      headers: { "User-Agent": UA, "Accept": "text/html,application/xhtml+xml", "Accept-Language": "en-US,en;q=0.9" },
      redirect: "follow",
      signal: AbortSignal.timeout(20000),
    });
    const html = await res.text();
    const text = html.replace(/<script[\s\S]*?<\/script>/gi, " ").replace(/<style[\s\S]*?<\/style>/gi, " ")
                     .replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").toLowerCase();
    const has = (list = []) => list.filter((p) => text.includes(p.toLowerCase()));
    const openHits = has(site.openWhenContains);
    const closedHits = has(site.closedWhenContains);
    let state;
    if (!res.ok) state = res.status === 404 ? "closed" : "error";
    else if (openHits.length && !closedHits.length) state = "open";
    else if (openHits.length && closedHits.length) state = "maybe";
    else state = "closed";
    return { state, httpStatus: res.status, openHits, closedHits, ms: Date.now() - started };
  } catch (e) {
    return { state: "error", error: String(e.message || e), ms: Date.now() - started };
  }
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
    url: site.url,
    checkedAt: now,
    since: changed ? now : prev.since,
    firstOpenedAt: prev?.firstOpenedAt ?? (r.state === "open" ? now : null),
  };
  if (r.state === "open" && prev?.state !== "open") opened.push(site.name);
  if (changed) history = [{ at: now, site: site.name, from: prev?.state ?? null, to: r.state }, ...history].slice(0, 100);
  console.log(`${site.name}: ${r.state} (${r.httpStatus ?? r.error})`);
}

const anyOpen = Object.values(sites).some((s) => s.state === "open");
const status = { movie: config.movie, releaseDate: config.releaseDate, checkedAt: now, anyOpen, sites, history };
await writeFile(statusUrl, JSON.stringify(status, null, 2) + "\n");

if (process.env.GITHUB_OUTPUT && opened.length) await appendFile(process.env.GITHUB_OUTPUT, `opened=${opened.join(", ")}\n`);
