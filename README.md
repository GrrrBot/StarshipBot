# StarshipBot — Starship Live Tracker

**Live site:** https://grrrbot.github.io/StarshipBot/

A public tracker for Starship flights. It follows the most recent Starship that appears on CelesTrak (last 30 days). If none is published, it shows a modeled orbit based on Flight 16 parameters and says so.

The sky, pointing, Moon transit, and ground-track results are for each visitor's own location, not one fixed place.

## What it does

- Checks CelesTrak for a recent Starship orbit on page load and every 6 hours, and has a Refresh data button.
- Lists upcoming Starship launches from Launch Library 2. Dates include the day of the week when the day is known. If only the month or year is known, it shows that instead of a made-up time.
- Lets each visitor use their browser location, search for a city or place, or enter latitude and longitude. If they decline, the page uses Sidney, BC, labeled as a fallback.
- Shows where to point to the ship from that location: altitude, azimuth, whether it is above the horizon, and the surface distance.
- Checks whether the ship is crossing in front of the Moon from that location, including right now and the next crossings in the next 7 days.
- Lists the next passes above the visitor's horizon over the next 48 hours.
- Draws an interactive ground track with zoom and pan. Labels stay readable when zoomed, and the Starship label hides while the ship is off the zoomed map.
- Shows scale views of low Earth orbit compared with the distance to the Moon, with labels that stay readable on phones.
- Switches times between Local, UTC, and MST.
- Keeps the Flight 16 timeline as a past reference. The mission clock, deorbit and catch countdowns, and that timeline still use Flight 16 times until timelines for each flight are added.

It runs entirely in the browser as a static site (Vite + React + TypeScript + satellite.js). There's no backend.

## How it picks a Starship

On load (and every 6 hours while the tab is open) it queries CelesTrak's last-30-days list and selects the highest-NORAD object whose name looks like a Starship. The name check uses whole words, so an unrelated satellite is not treated as a Starship. When a real orbit is found, the map, sky, pointing, and Moon transit switch to it automatically.

Upcoming launches are pulled from Launch Library 2 on load.

## Still to do

- Per-flight timelines, mission clocks, and catch windows
- Better reentry visibility estimates

## Develop

```bash
npm install
npm run dev      # local dev server
npm run build    # production build in dist/
```

`vite.config.ts` sets `base: "./"`, so the build works at the root of a domain or under a subpath like `/StarshipBot/`.

## Deploy

Every push to `main` runs `.github/workflows/deploy.yml`, which builds the site and publishes it to GitHub Pages.

This is an unofficial fan tracker and isn't affiliated with SpaceX.
