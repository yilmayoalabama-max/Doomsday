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

## Setup (once)
1. Make the repository **public** (Settings → General → Danger Zone → Change visibility). Public repos get
   unlimited free Actions minutes and free GitHub Pages; a private repo on a free account runs out in days.
2. Merge this branch into `main`.
3. Settings → Actions → General → Workflow permissions → **Read and write**.
4. Settings → Pages → Deploy from a branch → `main`, folder `/docs`.
5. Actions → **Check presales** → **Run workflow** to start the first run. After that it keeps itself going.

## Phone notifications
When presales open you get an urgent push notification; tapping it opens the CinemaPlus ticket page.
1. Install the free **ntfy** app (App Store / Google Play). No account needed.
2. In the app tap **+** and subscribe to your private topic name.
3. Save the same name as a repository secret: Settings → Secrets and variables → Actions → New repository secret,
   name `NTFY_TOPIC`. Secrets stay hidden even in a public repo.
4. Actions → **Test phone notification** → **Run workflow**. Your phone should buzz within a few seconds.

If ntfy can't be reached when presales open, the alert is retried every 5 minutes until it goes through.
