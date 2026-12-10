# Doomsday
Presale tracker: checks movie ticket sites every 5 minutes and shows whether presales are open.

## How it works
- `config.json` lists the movie and the pages to watch. It tracks *Avengers: Doomsday* on CinemaPlus
  (cinemastercard.az). Presales count as **open** when the page lists real bookable sessions
  (`data-session="…"` rows in the sessions table). It checks both the `/en/coming-soon/…` page and the
  `/en/films/…` page, because the site moves a movie there once tickets are on sale.
- `.github/workflows/check.yml` runs `checker/check.mjs` every 5 minutes on GitHub Actions and commits
  the result to `docs/status.json`.
- `docs/index.html` is the website. It reads `status.json` and refreshes every minute.

## Setup
1. **Turn on the website:** Settings → Pages → Source: *Deploy from a branch* → branch `main`, folder `/docs`.
2. **Allow the bot to save results:** Settings → Actions → General → Workflow permissions → *Read and write*.
3. **Run it once:** Actions → *Check presales* → *Run workflow*.
4. **(Optional) Phone alerts:** install the free [ntfy](https://ntfy.sh) app, subscribe to a hard-to-guess
   topic name, and add that name as a repository secret called `NTFY_TOPIC`.

## Notes
- GitHub runs scheduled jobs on a best-effort basis, so checks can sometimes be several minutes late.
- Some ticket sites block automated requests. Those show as "Couldn't check". You can swap in another URL.
- To track a different movie, edit `config.json`.
