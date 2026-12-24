import {
  Body,
  Equator,
  Horizon,
  Observer,
  KM_PER_AU,
} from "astronomy-engine";
import {
  eciToEcf,
  geodeticToEcf,
  gstime,
  propagate,
  type SatRec,
} from "satellite.js";
import { ALT_KM, INC, N, OM, T0, U0, gmst, type LL } from "./mission";

const DEG = Math.PI / 180;
const MOON_RADIUS_KM = 1737.4;
/** Coarse scan step. Closest approach inside each step is solved for, so short transits are not skipped. */
const STEP_MS = 2000;
/** Moon samples are cached this far apart and interpolated (the Moon moves ~0.5°/hour). */
const MOON_STEP_MS = 30000;

export type Vec3 = { x: number; y: number; z: number };

/** Returns the ship's Earth-fixed (ECEF) position in km, or null if it cannot be computed. */
export type ShipEcefFn = (ms: number) => Vec3 | null;

export type TransitEvent = {
  /** Time of closest approach, ms since epoch. */
  time: number;
  /** Smallest separation between the ship and the Moon's centre, degrees. */
  minSepDeg: number;
  /** Apparent radius of the Moon's disk, degrees. */
  moonRadiusDeg: number;
  moonAltDeg: number;
  shipAltDeg: number;
  /** How long the ship is on the Moon's disk, seconds. */
  durationSec: number;
};

export type SkyNow = {
  sepDeg: number;
  moonRadiusDeg: number;
  moonAltDeg: number;
  shipAltDeg: number;
  onDisk: boolean;
};

export type TransitSearch = {
  events: TransitEvent[];
  windowDays: number;
  /** True if the Moon never rises above the horizon in the window. */
  moonNeverUp: boolean;
  /** True if the ship never rises above the horizon in the window. */
  shipNeverUp: boolean;
};

/** Modeled Flight 16 circular orbit (275 km, 30.5°) as an ECEF position. */
export function modeledShipEcef(ms: number): Vec3 {
  const dt = (ms - T0) / 1000;
  const u = U0 + N * dt;
  const cO = Math.cos(OM),
    sO = Math.sin(OM),
    cu = Math.cos(u),
    su = Math.sin(u),
    ci = Math.cos(INC);
  const r = 6371 + ALT_KM;
  const eci = {
    x: r * (cO * cu - sO * su * ci),
    y: r * (sO * cu + cO * su * ci),
    z: r * su * Math.sin(INC),
  };
  return eciToEcf(eci, gmst(ms));
}

export function tleShipEcef(satrec: SatRec, ms: number): Vec3 | null {
  try {
    const date = new Date(ms);
    const pv = propagate(satrec, date);
    if (!pv || typeof pv.position === "boolean") return null;
    return eciToEcf(pv.position, gstime(date));
  } catch {
    return null;
  }
}

export function makeShipEcefFn(satrec: SatRec | null): ShipEcefFn {
  if (!satrec) return modeledShipEcef;
  return (ms) => tleShipEcef(satrec, ms) ?? modeledShipEcef(ms);
}

type Topo = {
  /** Unit vector in the local east/north/up frame. */
  e: number;
  n: number;
  u: number;
  altDeg: number;
  azDeg: number;
  rangeKm: number;
};

function observerEcef(obs: LL): Vec3 {
  return geodeticToEcf({
    latitude: obs.lat * DEG,
    longitude: obs.lon * DEG,
    height: 0,
  });
}

/** Topocentric direction of an Earth-fixed point from the observer. */
function topoFromEcef(obs: LL, obsEcef: Vec3, target: Vec3): Topo {
  const rx = target.x - obsEcef.x;
  const ry = target.y - obsEcef.y;
  const rz = target.z - obsEcef.z;
  const la = obs.lat * DEG;
  const lo = obs.lon * DEG;
  const e = -Math.sin(lo) * rx + Math.cos(lo) * ry;
  const n =
    -Math.sin(la) * Math.cos(lo) * rx - Math.sin(la) * Math.sin(lo) * ry + Math.cos(la) * rz;
  const u =
    Math.cos(la) * Math.cos(lo) * rx + Math.cos(la) * Math.sin(lo) * ry + Math.sin(la) * rz;
  const range = Math.hypot(e, n, u) || 1;
  return {
    e: e / range,
    n: n / range,
    u: u / range,
    altDeg: (Math.asin(u / range) / DEG),
    azDeg: ((Math.atan2(e, n) / DEG) + 360) % 360,
    rangeKm: range,
  };
}

type MoonSample = { e: number; n: number; u: number; radiusDeg: number };

function moonSample(observer: Observer, ms: number): MoonSample {
  const date = new Date(ms);
  // Topocentric equatorial coordinates of date, so lunar parallax (~1°) is included.
  const eq = Equator(Body.Moon, date, observer, true, false);
  const hor = Horizon(date, observer, eq.ra, eq.dec);
  const alt = hor.altitude * DEG;
  const az = hor.azimuth * DEG;
  const distKm = eq.dist * KM_PER_AU;
  return {
    e: Math.cos(alt) * Math.sin(az),
    n: Math.cos(alt) * Math.cos(az),
    u: Math.sin(alt),
    radiusDeg: Math.asin(Math.min(1, MOON_RADIUS_KM / distKm)) / DEG,
  };
}

class MoonTrack {
  private observer: Observer;
  private cache = new Map<number, MoonSample>();
  constructor(obs: LL) {
    this.observer = new Observer(obs.lat, obs.lon, 0);
  }
  private at(k: number): MoonSample {
    let s = this.cache.get(k);
    if (!s) {
      s = moonSample(this.observer, k * MOON_STEP_MS);
      this.cache.set(k, s);
    }
    return s;
  }
  get(ms: number): MoonSample & { altDeg: number } {
    const k = Math.floor(ms / MOON_STEP_MS);
    const f = (ms - k * MOON_STEP_MS) / MOON_STEP_MS;
    const a = this.at(k);
    const b = this.at(k + 1);
    let e = a.e + (b.e - a.e) * f;
    let n = a.n + (b.n - a.n) * f;
    let u = a.u + (b.u - a.u) * f;
    const len = Math.hypot(e, n, u) || 1;
    e /= len;
    n /= len;
    u /= len;
    return {
      e,
      n,
      u,
      radiusDeg: a.radiusDeg + (b.radiusDeg - a.radiusDeg) * f,
      altDeg: Math.asin(Math.max(-1, Math.min(1, u))) / DEG,
    };
  }
}

function angleDeg(a: { e: number; n: number; u: number }, b: { e: number; n: number; u: number }): number {
  const d = a.e * b.e + a.n * b.n + a.u * b.u;
  return Math.acos(Math.max(-1, Math.min(1, d))) / DEG;
}

type State = {
  sepDeg: number;
  moonRadiusDeg: number;
  moonAltDeg: number;
  shipAltDeg: number;
};

function stateAt(
  ms: number,
  obs: LL,
  obsEcef: Vec3,
  ship: ShipEcefFn,
  moon: MoonTrack,
): State | null {
  const p = ship(ms);
  if (!p) return null;
  const s = topoFromEcef(obs, obsEcef, p);
  const m = moon.get(ms);
  return {
    sepDeg: angleDeg(s, m),
    moonRadiusDeg: m.radiusDeg,
    moonAltDeg: m.altDeg,
    shipAltDeg: s.altDeg,
  };
}

export type ShipLook = {
  altDeg: number;
  azDeg: number;
  rangeKm: number;
  /** Great-circle distance along the surface from the observer to the point under the ship, km. */
  surfaceKm: number;
  /** Same surface separation as an angle at Earth's centre, degrees. */
  surfaceDeg: number;
};

/** Topocentric look angles of the ship from the observer, using the same geometry as the Moon transit check. */
export function shipLook(ms: number, obs: LL, ship: ShipEcefFn): ShipLook | null {
  const p = ship(ms);
  if (!p) return null;
  const o = observerEcef(obs);
  const s = topoFromEcef(obs, o, p);
  const dot = o.x * p.x + o.y * p.y + o.z * p.z;
  const cross = Math.hypot(
    o.y * p.z - o.z * p.y,
    o.z * p.x - o.x * p.z,
    o.x * p.y - o.y * p.x,
  );
  const surfaceDeg = Math.atan2(cross, dot) / DEG;
  return {
    altDeg: s.altDeg,
    azDeg: s.azDeg,
    rangeKm: s.rangeKm,
    surfaceKm: (surfaceDeg * Math.PI) / 180 * 6371,
    surfaceDeg,
  };
}

export function skyNow(ms: number, obs: LL, ship: ShipEcefFn): SkyNow | null {
  const st = stateAt(ms, obs, observerEcef(obs), ship, new MoonTrack(obs));
  if (!st) return null;
  return {
    sepDeg: st.sepDeg,
    moonRadiusDeg: st.moonRadiusDeg,
    moonAltDeg: st.moonAltDeg,
    shipAltDeg: st.shipAltDeg,
    onDisk:
      st.sepDeg <= st.moonRadiusDeg && st.moonAltDeg > 0 && st.shipAltDeg > 0,
  };
}

/** Golden-section search for the minimum separation on [a, b]. */
function refineMin(
  a: number,
  b: number,
  f: (t: number) => number,
): { t: number; v: number } {
  const g = (Math.sqrt(5) - 1) / 2;
  let c = b - g * (b - a);
  let d = a + g * (b - a);
  let fc = f(c);
  let fd = f(d);
  for (let i = 0; i < 40 && b - a > 20; i++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - g * (b - a);
      fc = f(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + g * (b - a);
      fd = f(d);
    }
  }
  const t = (a + b) / 2;
  return { t, v: f(t) };
}

function onDisk(st: State | null): boolean {
  return !!st && st.sepDeg <= st.moonRadiusDeg && st.moonAltDeg > 0 && st.shipAltDeg > 0;
}

export function findMoonTransits(
  startMs: number,
  obs: LL,
  ship: ShipEcefFn,
  windowDays = 3,
): TransitSearch {
  const obsEcef = observerEcef(obs);
  const moon = new MoonTrack(obs);
  const endMs = startMs + windowDays * 86400000;
  const sepOf = (t: number) => {
    const st = stateAt(t, obs, obsEcef, ship, moon);
    return st ? st.sepDeg : 999;
  };

  const events: TransitEvent[] = [];
  let moonNeverUp = true;
  let shipNeverUp = true;

  type Sample = { t: number; sep: number; moonUp: boolean; shipUp: boolean };
  const samples: Sample[] = [];
  for (let t = startMs; t <= endMs + STEP_MS; t += STEP_MS) {
    const st = stateAt(t, obs, obsEcef, ship, moon);
    if (!st) continue;
    const moonUp = st.moonAltDeg > 0;
    const shipUp = st.shipAltDeg > 0;
    if (moonUp) moonNeverUp = false;
    if (shipUp) shipNeverUp = false;
    samples.push({ t, sep: st.sepDeg, moonUp, shipUp });
  }

  for (let i = 1; i < samples.length - 1; i++) {
    const prev = samples[i - 1];
    const cur = samples[i];
    const next = samples[i + 1];
    if (!(cur.sep <= prev.sep && cur.sep < next.sep)) continue;
    // Only consider passes where both could be above the horizon nearby.
    if (!(prev.moonUp || cur.moonUp || next.moonUp)) continue;
    const r = refineMin(prev.t, next.t, sepOf);
    const st = stateAt(r.t, obs, obsEcef, ship, moon);
    if (!st) continue;
    if (st.sepDeg > st.moonRadiusDeg) continue;
    if (!(st.moonAltDeg > 0 && st.shipAltDeg > 0)) continue;
    if (r.t < startMs) continue;
    if (events.length && Math.abs(events[events.length - 1].time - r.t) < 60000) continue;

    // Duration on the disk: walk out from closest approach until the ship leaves the disk.
    const edge = (dir: number) => {
      let inside = r.t;
      let outside = r.t + dir * 1000;
      for (let k = 0; k < 12 && onDisk(stateAt(outside, obs, obsEcef, ship, moon)); k++) {
        inside = outside;
        outside += dir * 2000;
      }
      for (let k = 0; k < 30; k++) {
        const mid = (inside + outside) / 2;
        if (onDisk(stateAt(mid, obs, obsEcef, ship, moon))) inside = mid;
        else outside = mid;
      }
      return inside;
    };
    const tIn = edge(-1);
    const tOut = edge(1);
    events.push({
      time: r.t,
      minSepDeg: st.sepDeg,
      moonRadiusDeg: st.moonRadiusDeg,
      moonAltDeg: st.moonAltDeg,
      shipAltDeg: st.shipAltDeg,
      durationSec: Math.max(0, (tOut - tIn) / 1000),
    });
  }

  return { events, windowDays, moonNeverUp, shipNeverUp };
}
