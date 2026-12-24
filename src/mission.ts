export type LL = { lat: number; lon: number };

export const T0 = Date.UTC(2026, 11, 21, 21, 13, 56); // liftoff 2:13:56 PM MST
export const hms = (h: number, m: number, s: number) => ((h * 60 + m) * 60 + s) * 1000;

/** SpaceX Flight 16 timeline: deorbit burn start T+21:35:27, catch T+22:32:09. */
export const T_DEORBIT = T0 + hms(21, 35, 27);
export const T_CATCH = T0 + hms(22, 32, 9);

export const PERIOD = 5400.7; // s, ~275 km circular orbit
export const INC = (30.5 * Math.PI) / 180;
export const OM = -3.017684545357737;
export const U0 = 2.108381334133531;
export const N = 0.0011634003448801169; // rad/s
export const ALT_KM = 275;
export const INC_DEG = 30.5;

export const SIDNEY = { lat: 48.6506, lon: -123.3986 };
export const STARBASE = { lat: 25.997, lon: -97.157 };

export const ESTIMATED_BADGE =
  "Estimated orbit (275 km, 30.5° inclination — awaiting Space-Track TLE)";

export type ShipFix = LL & { rev: number; altKm: number; speedKms: number };

export function gmst(ms: number): number {
  const jd = ms / 86400000 + 2440587.5;
  const T = (jd - 2451545.0) / 36525;
  const g =
    280.46061837 +
    360.98564736629 * (jd - 2451545.0) +
    0.000387933 * T * T -
    (T * T * T) / 38710000;
  return ((((g % 360) + 360) % 360) * Math.PI) / 180;
}

export function modeledShipAt(ms: number): ShipFix {
  const dt = (ms - T0) / 1000;
  const u = U0 + N * dt;
  const cO = Math.cos(OM),
    sO = Math.sin(OM),
    cu = Math.cos(u),
    su = Math.sin(u),
    ci = Math.cos(INC);
  const x = cO * cu - sO * su * ci;
  const y = sO * cu + cO * su * ci;
  const z = su * Math.sin(INC);
  const lat = (Math.asin(z) * 180) / Math.PI;
  let lon = ((Math.atan2(y, x) - gmst(ms)) * 180) / Math.PI;
  lon = ((((lon + 180) % 360) + 360) % 360) - 180;
  return {
    lat,
    lon,
    rev: (N * dt) / (2 * Math.PI),
    altKm: ALT_KM,
    speedKms: 7.7,
  };
}

export function sepDeg(a: LL, b: LL): number {
  const r = Math.PI / 180;
  const c =
    Math.sin(a.lat * r) * Math.sin(b.lat * r) +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.cos((a.lon - b.lon) * r);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}

export function regionOf(lat: number, lon: number): string {
  if (lat > 66) return "Arctic Ocean";
  if (lat < -60) return "Southern Ocean / Antarctica";
  if (lon >= -100 && lon <= -80 && lat >= 18 && lat <= 30) return "Gulf of Mexico";
  if (lon >= -85 && lon <= -60 && lat >= 9 && lat <= 22) return "Caribbean Sea";
  if (lon >= 32 && lon <= 44 && lat >= 12 && lat <= 30) return "Red Sea";
  if (lon >= 48 && lon <= 80 && lat >= -5 && lat <= 30) return "Arabian Sea";
  if (lon >= 80 && lon <= 100 && lat >= 0 && lat <= 22) return "Bay of Bengal";
  if (lon >= 100 && lon <= 121 && lat >= 0 && lat <= 24) return "South China Sea";
  if (lon >= -6 && lon <= 36 && lat >= 30 && lat <= 46) return "Mediterranean Sea";
  if (lon <= -100 || lon >= 147) {
    if (lat > 40) return "North Pacific Ocean";
    if (lat >= 0) return "Tropical North Pacific Ocean";
    return "South Pacific Ocean";
  }
  if (lon >= -70 && lon <= 20) {
    if (lat >= 40) return "North Atlantic Ocean";
    if (lat >= 0) return "Tropical North Atlantic Ocean";
    return "South Atlantic Ocean";
  }
  if (lon > 20 && lon < 147) {
    if (lat >= -45) return lat >= 0 && lon < 100 ? "Indian Ocean (north)" : "Indian Ocean";
  }
  return "Open ocean";
}

const LAND: { name: string; lat: [number, number]; lon: [number, number] }[] = [
  { name: "Hawaii", lat: [18.5, 22.5], lon: [-160.5, -154.5] },
  { name: "Cuba", lat: [19.7, 23.3], lon: [-85, -74] },
  { name: "Florida", lat: [24.5, 31], lon: [-83, -79.8] },
  { name: "Mexico", lat: [14, 32.5], lon: [-117, -97.2] },
  { name: "Central America", lat: [7, 18], lon: [-92.3, -77] },
  { name: "Texas / southern US", lat: [25.8, 36.5], lon: [-106.6, -93.5] },
  { name: "the United States", lat: [25, 49], lon: [-124.7, -67] },
  { name: "Canada", lat: [49, 70], lon: [-141, -53] },
  { name: "Brazil", lat: [-33.7, 5.3], lon: [-74, -34.8] },
  { name: "the Amazon / northern South America", lat: [-12, 12.5], lon: [-79, -50] },
  { name: "Argentina / Chile", lat: [-55, -22], lon: [-73.5, -53] },
  { name: "southern Africa", lat: [-35, -17], lon: [12, 35.9] },
  { name: "Madagascar", lat: [-25.6, -12], lon: [43, 50.5] },
  { name: "central Africa", lat: [-17, 15], lon: [8, 42] },
  { name: "West Africa", lat: [4, 17], lon: [-17.5, 15] },
  { name: "North Africa / the Sahara", lat: [15, 33], lon: [-13, 25] },
  { name: "the Arabian Peninsula", lat: [12.5, 30], lon: [35, 59.8] },
  { name: "India", lat: [8, 30], lon: [68.2, 89] },
  { name: "Australia", lat: [-39.2, -10.7], lon: [113, 153.6] },
  { name: "New Zealand", lat: [-47.3, -34.4], lon: [166.4, 178.6] },
  { name: "Southeast Asia", lat: [1, 23], lon: [92, 109.5] },
  { name: "China", lat: [21, 42], lon: [97, 122.5] },
  { name: "Japan", lat: [30, 45.5], lon: [129.5, 145.8] },
  { name: "western Europe", lat: [36, 59], lon: [-9.5, 15] },
];

export function placeOf(p: LL): string {
  for (const l of LAND) {
    if (p.lat >= l.lat[0] && p.lat <= l.lat[1] && p.lon >= l.lon[0] && p.lon <= l.lon[1]) {
      return "Over " + l.name;
    }
  }
  return "Over the " + regionOf(p.lat, p.lon);
}

export function fmtLL(p: LL): string {
  const la = Math.abs(p.lat).toFixed(1) + "°" + (p.lat >= 0 ? "N" : "S");
  const lo = Math.abs(p.lon).toFixed(1) + "°" + (p.lon >= 0 ? "E" : "W");
  return la + ", " + lo;
}

export function pad(n: number): string {
  return String(Math.floor(n)).padStart(2, "0");
}

export function fmtDur(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return pad(s / 3600) + ":" + pad((s % 3600) / 60) + ":" + pad(s % 60);
}

export type TimeZoneMode = "local" | "utc" | "mst";

export function localTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

export function fmtTime(ms: number, mode: TimeZoneMode, withDay = false): string {
  const d = new Date(ms);
  if (mode === "mst") {
    const shifted = new Date(ms - 7 * 3600 * 1000);
    let h = shifted.getUTCHours();
    const ap = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    const t = h + ":" + pad(shifted.getUTCMinutes()) + " " + ap + " MST";
    if (!withDay) return t;
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return days[shifted.getUTCDay()] + " " + t;
  }
  const tz = mode === "utc" ? "UTC" : localTimeZone();
  const opts: Intl.DateTimeFormatOptions = {
    timeZone: tz,
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  };
  if (withDay) {
    opts.weekday = "short";
  }
  return new Intl.DateTimeFormat("en-US", opts).format(d);
}

export function fmtLaunchTime(ms: number, mode: TimeZoneMode): string {
  if (mode === "mst") {
    const shifted = new Date(ms - 7 * 3600 * 1000);
    let h = shifted.getUTCHours();
    const ap = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    const t = h + ":" + pad(shifted.getUTCMinutes()) + " " + ap + " MST";
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return (
      days[shifted.getUTCDay()] + ", " + months[shifted.getUTCMonth()] + " " +
      shifted.getUTCDate() + ", " + t
    );
  }
  const tz = mode === "utc" ? "UTC" : localTimeZone();
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(new Date(ms));
}

const MONTHS_LONG = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const DAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/**
 * Upcoming-launch NET text that respects Launch Library 2 precision.
 * Coarse NETs are stored as 00:00 UTC at the end of the known period, so they are
 * read in UTC and never shifted into the previous local day.
 */
export function fmtLaunchNet(net: string, precision: string | undefined, mode: TimeZoneMode): string {
  const ms = new Date(net).getTime();
  if (!Number.isFinite(ms)) return "Date TBD";
  const d = new Date(ms);
  const p = (precision || "").toLowerCase();
  if (p.startsWith("year") || p.includes("half") || p.includes("quarter")) {
    const y = d.getUTCFullYear();
    if (p.includes("half")) return (d.getUTCMonth() < 6 ? "H1 " : "H2 ") + y;
    if (p.includes("quarter")) return "Q" + (Math.floor(d.getUTCMonth() / 3) + 1) + " " + y;
    return String(y);
  }
  if (p.startsWith("month")) return MONTHS_LONG[d.getUTCMonth()] + " " + d.getUTCFullYear();
  if (p.startsWith("day") || p.startsWith("week")) {
    return (
      DAYS_SHORT[d.getUTCDay()] + ", " + MONTHS_SHORT[d.getUTCMonth()] + " " + d.getUTCDate() +
      ", " + d.getUTCFullYear()
    );
  }
  return fmtLaunchTime(ms, mode);
}

/** Same style as fmtLaunchTime, plus seconds (for brief events such as Moon transits). */
export function fmtLaunchTimeSec(ms: number, mode: TimeZoneMode): string {
  if (mode === "mst") {
    const shifted = new Date(ms - 7 * 3600 * 1000);
    let h = shifted.getUTCHours();
    const ap = h >= 12 ? "PM" : "AM";
    h = h % 12 || 12;
    const t =
      h + ":" + pad(shifted.getUTCMinutes()) + ":" + pad(shifted.getUTCSeconds()) +
      " " + ap + " MST";
    const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    return (
      days[shifted.getUTCDay()] + ", " + months[shifted.getUTCMonth()] + " " +
      shifted.getUTCDate() + ", " + t
    );
  }
  const tz = mode === "utc" ? "UTC" : localTimeZone();
  return new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(new Date(ms));
}

export function zoneLabel(mode: TimeZoneMode): string {
  if (mode === "utc") return "UTC";
  if (mode === "mst") return "MST";
  return localTimeZone();
}

export const px = (lon: number) => ((lon + 180) / 360) * 1000;
export const py = (lat: number) => ((90 - lat) / 180) * 500;

export type PositionFn = (ms: number) => ShipFix;

export function trackPath(from: number, to: number, at: PositionFn, step = 30000): string {
  let d = "";
  let prevX: number | null = null;
  for (let t = from; t <= to + 1; t += step) {
    const p = at(Math.min(t, to));
    const x = px(p.lon),
      y = py(p.lat);
    if (prevX === null || Math.abs(x - prevX) > 500) d += "M" + x.toFixed(1) + "," + y.toFixed(1);
    else d += "L" + x.toFixed(1) + "," + y.toFixed(1);
    prevX = x;
  }
  return d;
}

export const MILESTONES: { t: number; label: string; note?: string }[] = [
  { t: 0, label: "Liftoff from Starbase Pad 2" },
  { t: hms(0, 2, 20), label: "Hot-staging and separation" },
  {
    t: hms(0, 6, 29),
    label: "Booster 23 caught by the Pad 2 chopsticks",
    note: "One center engine didn't relight; a middle-ring engine filled in",
  },
  { t: hms(0, 8, 8), label: "Ship engine cutoff (SECO-1)" },
  { t: hms(0, 26, 16), label: "Orbital insertion burn done, about 275 km up" },
  {
    t: hms(1, 15, 10),
    label: "All 24 Starlink V3 satellites deployed",
    note: "SpaceX confirmed at 3:30 PM MST",
  },
  { t: hms(1, 27, 36), label: "Return check 1 (early Hawaii off-ramp): go" },
  { t: hms(7, 2, 53), label: "Return check 2 (mid-flight, Chile contingency)" },
  { t: hms(20, 38, 32), label: "Return check 3 (final Hawaii contingency)" },
  { t: hms(21, 35, 27), label: "Deorbit burn (about 10 seconds)" },
  { t: hms(22, 10, 1), label: "Atmospheric entry / reentry" },
  { t: hms(22, 31, 51), label: "Landing burn and flip" },
  { t: hms(22, 32, 9), label: "Tower catch at Starbase Pad 2" },
];

export const SOURCES = [
  {
    title: "SpaceX: Starship Flight 16",
    href: "https://www.spacex.com/launches/starship-flight-16",
    site: "spacex.com",
  },
  {
    title: "Starship Desk: Flight 16 live status",
    href: "https://starshipdesk.com/launch/",
    site: "starshipdesk.com",
  },
  {
    title: "NASASpaceflight: Flight 16 preview (30.5° inclination)",
    href: "https://www.nasaspaceflight.com/2026/12/starship-flight-16-catch-ship-booster/",
    site: "nasaspaceflight.com",
  },
  {
    title: "Wikipedia: Starship flight 16 timeline",
    href: "https://en.wikipedia.org/wiki/Starship_flight_16",
    site: "wikipedia.org",
  },
  {
    title: "Space.com: Flight 16 launch and booster catch",
    href: "https://www.space.com/space-exploration/launches-spacecraft/spacex-starship-flight-16-super-heavy-catch-starlink-satellites",
    site: "space.com",
  },
  {
    title: "CelesTrak: latest 30 days of orbital data",
    href: "https://celestrak.org/NORAD/elements/gp.php?GROUP=last-30-days",
    site: "celestrak.org",
  },
];
