# Doomsday
Avengers: Doomsday presale tracker. Checks CinemaPlus (cinemastercard.az) every 5 minutes and shows whether presales are open.

## How it works
- **The check:** `checker/check.mjs` loads the Doomsday page on cinemastercard.az (both `/en/coming-soon/…` and
  `/en/films/…`, since the site moves a movie there once tickets are on sale). Presales count as **open** when the
  page lists bookable sessions (`data-session="…"` rows).
- **Every 5 minutes:** `.github/workflows/check.yml` runs `checker/loop.sh`, which checks on the clock
  (:00, :05, :10 …) for about 5 h 45 min and then starts the next run itself. An hourly schedule restarts it if
  the chain ever stops.
- **Results:** each check is published as `status.json` on the `status` branch (one commit, overwritten each time).
- **Website:** `docs/index.html` reads that file and refreshes every minute.

## Setup
Everything runs on its own once this is on `main` in a public repo: the checker starts automatically and
keeps itself going. The only extras:
- **Website on Vercel:** vercel.com → Add New → Project → import this repo → Deploy. `vercel.json` already
  sets everything (serves `docs/`, no build) and stops the `status` branch from deploying every 5 minutes.
  (GitHub Pages works too: Settings → Pages → `main`, folder `/docs`.)

## Phone notifications
1. Install the free **ntfy** app (App Store / Google Play). No account needed.
2. Tap **+** and subscribe to the topic in `config.json` (`ntfyTopic`).

The first run sends a "Doomsday tracker is on" notification, so you know it works. When presales open you get an
urgent alert; tapping it opens the CinemaPlus ticket page. If ntfy can't be reached, the alert is retried every
5 minutes until it goes through. To keep the topic name private instead, save it as a repository secret called
`NTFY_TOPIC` (it overrides `config.json`) and remove it from `config.json`.
