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
The checker starts automatically on `main` in a public repo and keeps itself going. Once:
1. **Website:** Settings → Pages → Deploy from a branch → `main`, folder `/docs` → Save.
   It will be at https://yilmayoalabama-max.github.io/Doomsday/
2. **Notification key:** Settings → Secrets and variables → Actions → New repository secret named
   `VAPID_PRIVATE_KEY` (the private half of the key pair whose public half is in `config.json`).

## Notifications
Push notifications come from the website itself, like an app's.
- **Computer / Android:** open the website, tap **Turn on notifications**, allow, then tap **Finish on GitHub** and
  **Create**. A "Notifications are on" notification confirms it within a minute.
- **iPhone / iPad:** Apple only allows notifications for sites on the Home Screen. In Safari tap Share →
  **Add to Home Screen**, open **Doomsday** from the Home Screen, then do the steps above.

How it works: turning notifications on subscribes the browser and opens a prefilled GitHub issue titled
"Push subscription" (that's how the device is registered without a server). `register-device.yml` sends the
confirmation and closes the issue. When presales open, `checker/push.mjs` pushes to every registered device;
failed pushes are retried every 5 minutes until they go through. Devices that unsubscribe are labelled `expired`
and skipped. **Test notification** in the Actions tab sends a test to all devices.
