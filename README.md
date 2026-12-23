# StarshipBot — Live Starship Orbital Tracker

**Live site:** https://grrrbot.github.io/StarshipBot/

Tracks the most recent Starship that appears on CelesTrak (last 30 days). If none is published yet, it falls back to a modeled orbit.

- Automatically checks for a new Starship TLE on page load and every 6 hours
- Upcoming Starship launches from Launch Library 2
- Interactive ground track (real TLE when available, modeled otherwise)
- Your sky: altitude/azimuth pointing from your location + Moon proximity check
- Local / UTC / MST time toggle
- Reference timeline (currently Flight 16 as a template)

It runs entirely in the browser as a static site (Vite + React + TypeScript + satellite.js). There's no backend.

## How it picks a Starship

On load (and every 6 hours while the tab is open) it queries CelesTrak’s last-30-days group and selects the highest-NORAD object that looks like a Starship. When a real TLE is found the map and pointing switch to it automatically.

Upcoming launches are pulled from Launch Library 2 on load.

## Future improvements

- Per-flight timelines and catch windows
- Forward-looking lunar transit scan
- Better reentry visibility estimates

## Develop

```bash
npm install
npm run dev      # local dev server
npm run build    # production build in dist/
```

`vite.config.ts` sets `base: "./", so the build works at the root of a domain or under a subpath like `/StarshipBot/`.

## Deploy

Every push to `main` runs `.github/workflows/deploy.yml`, which builds the site and publishes it to GitHub Pages.

This is an unofficial fan tracker and isn't affiliated with SpaceX.
