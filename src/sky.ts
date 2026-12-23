import type { LL } from "./mission";

/** Low-precision Moon position (good enough for "near the Moon" checks). */
export function moonPosition(ms: number): { ra: number; dec: number; distKm: number } {
  // Simplified Meeus-style approximation for RA/Dec.
  const jd = ms / 86400000 + 2440587.5;
  const T = (jd - 2451545.0) / 36525;

  const L = 218.316 + 13.176396 * (jd - 2451545.0); // mean longitude
  const M = 134.963 + 13.064993 * (jd - 2451545.0); // mean anomaly
  const F = 93.272 + 13.229350 * (jd - 2451545.0); // argument of latitude

  const l = (L % 360) * Math.PI / 180;
  const m = (M % 360) * Math.PI / 180;
  const f = (F % 360) * Math.PI / 180;

  // Longitude and latitude of Moon
  const lon = l + 6.289 * Math.sin(m) * Math.PI / 180;
  const lat = 5.128 * Math.sin(f) * Math.PI / 180;

  // Convert to RA/Dec (equatorial)
  const eps = 23.439 * Math.PI / 180; // obliquity
  const ra = Math.atan2(
    Math.sin(lon) * Math.cos(eps) - Math.tan(lat) * Math.sin(eps),
    Math.cos(lon),
  );
  const dec = Math.asin(
    Math.sin(lat) * Math.cos(eps) + Math.cos(lat) * Math.sin(eps) * Math.sin(lon),
  );

  return {
    ra: ((ra * 180) / Math.PI + 360) % 360,
    dec: (dec * 180) / Math.PI,
    distKm: 384400,
  };
}

/** Approximate altitude / azimuth of a geocentric lat/lon point from an observer. */
export function altAzFromObserver(
  observer: LL,
  target: LL,
  altKm: number,
  ms: number,
): { alt: number; az: number; elevDeg: number } {
  const R = 6371;
  const lat1 = (observer.lat * Math.PI) / 180;
  const lon1 = (observer.lon * Math.PI) / 180;
  const lat2 = (target.lat * Math.PI) / 180;
  const lon2 = (target.lon * Math.PI) / 180;

  const dLon = lon2 - lon1;
  const y = Math.sin(dLon) * Math.cos(lat2);
  const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
  let az = Math.atan2(y, x);
  az = ((az * 180) / Math.PI + 360) % 360;

  // Elevation angle (rough)
  const d = Math.acos(
    Math.sin(lat1) * Math.sin(lat2) + Math.cos(lat1) * Math.cos(lat2) * Math.cos(dLon),
  );
  const elev = Math.atan2(altKm + R * (1 - Math.cos(d)), R * Math.sin(d));
  const elevDeg = (elev * 180) / Math.PI;

  return { alt: elevDeg, az, elevDeg };
}

/** Angular separation in degrees between two RA/Dec positions. */
export function angularSep(
  ra1: number,
  dec1: number,
  ra2: number,
  dec2: number,
): number {
  const r1 = (ra1 * Math.PI) / 180;
  const d1 = (dec1 * Math.PI) / 180;
  const r2 = (ra2 * Math.PI) / 180;
  const d2 = (dec2 * Math.PI) / 180;
  const c =
    Math.sin(d1) * Math.sin(d2) +
    Math.cos(d1) * Math.cos(d2) * Math.cos(r1 - r2);
  return (Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI;
}
