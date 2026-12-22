# StarshipBot — Live Starship Orbital Tracker

**Live site:** https://grrrbot.github.io/StarshipBot/

Right now this site tracks **Starship 43 (Flight 16)**, which lifted off from Starbase Pad 2 on 21 Dec 2026 at 21:13:56 UTC (1:13 PM MST).

- Mission elapsed time (T+), current orbit, and countdowns to the planned deorbit burn and tower catch
- Interactive estimated ground track. It uses Ship 43's CelesTrak TLE if one is published, and otherwise the modeled 275 km / 30.5° orbit.
- Earth–Moon scale views and the Flight 16 milestone timeline
- Local / UTC / MST time toggle and a copy-share-link button

It runs entirely in the browser as a static site (Vite + React + TypeScript + satellite.js). There's no backend.

## Future flights

The app is built so it can cover later Starship flights. Mission constants and the timeline live in `src/mission.ts`, and the element lookup lives in `src/celestrak.ts`. To add flights, move those into per-flight configs and add a flight switcher.

## Develop

```bash
npm install
npm run dev      # local dev server
npm run build    # production build in dist/
```

`vite.config.ts` sets `base: "./"`, so the build works at the root of a domain or under a subpath like `/StarshipBot/`.

## Deploy

Every push to `main` runs `.github/workflows/deploy.yml`, which builds the site and publishes it to GitHub Pages.

The built site is also committed in `docs/` as a fallback. Pages can serve it from **Settings → Pages → Deploy from a branch → main / docs**.

This is an unofficial fan tracker and isn't affiliated with SpaceX.
