// Web push for the Doomsday tracker.
//
// Devices register from the website: it opens a prefilled GitHub issue titled
// "Push subscription" whose body holds the browser's subscription as JSON.
// This script reads those issues and sends notifications to them.
//
//   node checker/push.mjs send "<title>" "<body>" "<url>"   push to every device
//   node checker/push.mjs register <issue number>           confirm one new device
//
// Needs VAPID_PRIVATE_KEY (repository secret), GH_TOKEN and GITHUB_REPOSITORY.
// `send` exits 1 when there were devices but none could be reached, so the
// caller can retry later.
import { readFile } from "node:fs/promises";
import webpush from "web-push";

const config = JSON.parse(await readFile(new URL("../config.json", import.meta.url), "utf8"));
const { GH_TOKEN, GITHUB_REPOSITORY: REPO, VAPID_PRIVATE_KEY } = process.env;
const TITLE_PREFIX = "Push subscription";
const PUSH_HOSTS = [/\.googleapis\.com$/, /\.mozilla\.com$/, /^web\.push\.apple\.com$/, /\.notify\.windows\.com$/];

function fail(msg) { console.log(`::error::${msg}`); process.exit(1); }
if (!VAPID_PRIVATE_KEY) fail("The VAPID_PRIVATE_KEY repository secret is missing, so push notifications can't be sent");
if (!GH_TOKEN || !REPO) fail("GH_TOKEN and GITHUB_REPOSITORY are needed");
webpush.setVapidDetails(config.push.contact, config.push.publicKey, VAPID_PRIVATE_KEY);

async function gh(path, init = {}) {
  const res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${GH_TOKEN}`, Accept: "application/vnd.github+json", "Content-Type": "application/json", ...init.headers },
  });
  if (!res.ok) throw new Error(`GitHub API ${path}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
}

function parse(issue) {
  const m = (issue.body || "").match(/```json\s*([\s\S]*?)```/);
  if (!m) return null;
  try {
    const sub = JSON.parse(m[1]);
    const host = new URL(sub.endpoint).hostname;
    if (!sub.endpoint.startsWith("https://") || !PUSH_HOSTS.some((re) => re.test(host))) return null;
    if (!sub.keys?.p256dh || !sub.keys?.auth) return null;
    return { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } };
  } catch { return null; }
}

async function devices() {
  const list = [];
  for (let page = 1; ; page++) {
    const issues = await gh(`/issues?state=all&per_page=100&page=${page}`);
    for (const i of issues) {
      if (i.pull_request || !i.title.startsWith(TITLE_PREFIX)) continue;
      if (i.labels.some((l) => l.name === "expired")) continue;
      const sub = parse(i);
      if (sub) list.push({ issue: i.number, sub });
    }
    if (issues.length < 100) break;
  }
  // one entry per browser, newest registration wins
  return [...new Map(list.reverse().map((d) => [d.sub.endpoint, d])).values()];
}

async function pushTo(d, payload) {
  try {
    await webpush.sendNotification(d.sub, JSON.stringify(payload), { TTL: 6 * 3600, urgency: "high" });
    return "sent";
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) {
      // the browser unsubscribed or the subscription expired: stop using it
      await gh(`/issues/${d.issue}/labels`, { method: "POST", body: JSON.stringify({ labels: ["expired"] }) }).catch(() => {});
      return "expired";
    }
    console.log(`push to device #${d.issue} failed: ${e.statusCode ?? ""} ${e.body || e.message}`);
    return "failed";
  }
}

const [mode, ...args] = process.argv.slice(2);

if (mode === "send") {
  const [title, body, url] = args;
  const list = await devices();
  if (!list.length) { console.log("::warning::No devices have turned on notifications yet"); process.exit(0); }
  const results = await Promise.all(list.map((d) => pushTo(d, { title, body, url })));
  const sent = results.filter((r) => r === "sent").length;
  console.log(`Push sent to ${sent} of ${list.length} device(s)`);
  const live = results.filter((r) => r !== "expired").length;
  process.exit(live > 0 && sent === 0 ? 1 : 0);
}

if (mode === "register") {
  const n = Number(args[0]);
  const issue = await gh(`/issues/${n}`);
  const sub = parse(issue);
  if (!sub) {
    await gh(`/issues/${n}/comments`, { method: "POST", body: JSON.stringify({ body: "This doesn't contain a valid browser subscription. Open the tracker website and tap **Turn on notifications** again." }) });
    await gh(`/issues/${n}`, { method: "PATCH", body: JSON.stringify({ state: "closed", state_reason: "not_planned" }) });
    process.exit(0);
  }
  const r = await pushTo({ issue: n, sub }, {
    title: "Notifications are on",
    body: "This device will get an alert the moment Avengers: Doomsday presales open at CinemaPlus.",
    url: config.sites[0].urls[0],
  });
  const note = r === "sent"
    ? "✅ This device is registered. A confirmation notification was just sent to it."
    : "⚠️ Couldn't reach this device. Open the tracker website and tap **Turn on notifications** again.";
  await gh(`/issues/${n}/comments`, { method: "POST", body: JSON.stringify({ body: note }) });
  await gh(`/issues/${n}`, { method: "PATCH", body: JSON.stringify({ state: "closed", state_reason: "completed" }) });
  console.log(note);
  process.exit(0);
}

fail(`Unknown mode "${mode}". Use send or register.`);
