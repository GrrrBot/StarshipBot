import {
  twoline2satrec,
  gstime,
  propagate,
  eciToGeodetic,
  degreesLat,
  degreesLong,
  type SatRec,
} from "satellite.js";
import { ALT_KM, PERIOD, type PositionFn, type ShipFix } from "./mission";

export type TleMatch = {
  name: string;
  noradId: number;
  epoch: string;
  inclination: number;
  satrec: SatRec;
};

function nameLooksLikeStarship(raw: string): boolean {
  const name = raw.toUpperCase();
  const compact = name.replace(/[\s_-]/g, "");
  if (compact.includes("STARSHIP")) return true;
  // Whole-word checks only, so names like "COSMOS 2625" (which contains "S2") are not mistaken for a Starship.
  return /\bSHIP\b/.test(name) || /(^|[\s_-])S\d{2}(?=$|[\s_-])/.test(name);
}

async function fetchText(url: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(url, { signal, mode: "cors" });
  if (!res.ok) return "";
  const text = await res.text();
  if (!text || text.startsWith("No GP") || text.startsWith("Invalid")) return "";
  return text;
}

type GpJson = {
  OBJECT_NAME?: string;
  OBJECT_ID?: string;
  EPOCH?: string;
  MEAN_MOTION?: number | string;
  ECCENTRICITY?: number | string;
  INCLINATION?: number | string;
  RA_OF_ASC_NODE?: number | string;
  ARG_OF_PERICENTER?: number | string;
  MEAN_ANOMALY?: number | string;
  EPHEMERIS_TYPE?: number | string;
  CLASSIFICATION_TYPE?: string;
  NORAD_CAT_ID?: number | string;
  ELEMENT_SET_NO?: number | string;
  REV_AT_EPOCH?: number | string;
  BSTAR?: number | string;
  MEAN_MOTION_DOT?: number | string;
  MEAN_MOTION_DDOT?: number | string;
};

async function fetchJson(url: string, signal: AbortSignal): Promise<GpJson[]> {
  const text = await fetchText(url, signal);
  if (!text) return [];
  try {
    const data = JSON.parse(text) as unknown;
    return Array.isArray(data) ? (data as GpJson[]) : [];
  } catch {
    return [];
  }
}

function jsonLooksLikeStarship(rec: GpJson): boolean {
  return nameLooksLikeStarship(String(rec.OBJECT_NAME || ""));
}

/** Catalog number field (5 characters); numbers above 99999 use Alpha-5 encoding. */
function catalogField(n: number): string {
  if (!Number.isFinite(n) || n < 0) return "00000";
  if (n < 100000) return String(Math.floor(n)).padStart(5, "0");
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lead = Math.floor(n / 10000);
  const letter = alphabet[lead - 10];
  if (!letter) return String(Math.floor(n)).slice(-5);
  return letter + String(Math.floor(n) % 10000).padStart(4, "0");
}

/** 8-character TLE exponential field: sign, 5 mantissa digits, exponent sign and digit. */
function expField(v: number): string {
  if (!v || !Number.isFinite(v)) return " 00000-0";
  const sign = v < 0 ? "-" : " ";
  const a = Math.abs(v);
  let exp = Math.floor(Math.log10(a)) + 1;
  let mant = Math.round((a / Math.pow(10, exp)) * 1e5);
  if (mant >= 100000) {
    mant = Math.round(mant / 10);
    exp += 1;
  }
  return sign + String(mant).padStart(5, "0") + (exp < 0 ? "-" : "+") + String(Math.abs(exp));
}

function checksum(line: string): string {
  let sum = 0;
  for (const ch of line.slice(0, 68)) {
    if (ch >= "0" && ch <= "9") sum += Number(ch);
    else if (ch === "-") sum += 1;
  }
  return String(sum % 10);
}

/**
 * Builds two-line elements from a CelesTrak GP JSON (OMM) record, so the orbit
 * comes straight from the JSON response and no separate TLE download is needed.
 */
function ommToTle(o: GpJson): { line1: string; line2: string } | null {
  const epochText = String(o.EPOCH || "");
  const epoch = new Date(/[zZ]$|[+-]\d\d:?\d\d$/.test(epochText) ? epochText : epochText + "Z");
  const nums = [o.MEAN_MOTION, o.ECCENTRICITY, o.INCLINATION, o.RA_OF_ASC_NODE, o.ARG_OF_PERICENTER, o.MEAN_ANOMALY];
  if (Number.isNaN(epoch.getTime()) || nums.some((v) => v == null || !Number.isFinite(Number(v)))) return null;
  const year = epoch.getUTCFullYear();
  const doy = (epoch.getTime() - Date.UTC(year, 0, 1)) / 86400000 + 1;
  const cat = catalogField(Number(o.NORAD_CAT_ID));
  const cls = String(o.CLASSIFICATION_TYPE || "U").slice(0, 1);
  const m = String(o.OBJECT_ID || "").match(/^(\d{4})-(\d{3})([A-Z]*)$/);
  const intl = (m ? m[1].slice(2) + m[2] + m[3] : "").padEnd(8, " ").slice(0, 8);
  const ep = String(year % 100).padStart(2, "0") + doy.toFixed(8).padStart(12, "0");
  const ndot = Number(o.MEAN_MOTION_DOT || 0) / 2;
  const nd = ((ndot < 0 ? "-" : " ") + Math.abs(ndot).toFixed(8).replace(/^0/, "")).padStart(10, " ").slice(-10);
  const elset = String(Number(o.ELEMENT_SET_NO || 999) % 10000).padStart(4, " ");
  let l1 =
    "1 " + cat + cls + " " + intl + " " + ep + " " + nd + " " +
    expField(Number(o.MEAN_MOTION_DDOT || 0) / 6) + " " + expField(Number(o.BSTAR || 0)) + " " +
    String(o.EPHEMERIS_TYPE ?? 0).slice(0, 1) + " " + elset;
  l1 = l1.padEnd(68, " ").slice(0, 68);
  l1 += checksum(l1);
  const ecc = Math.abs(Number(o.ECCENTRICITY)).toFixed(7).slice(2).padEnd(7, "0").slice(0, 7);
  let l2 =
    "2 " + cat + " " +
    Number(o.INCLINATION).toFixed(4).padStart(8, " ") + " " +
    Number(o.RA_OF_ASC_NODE).toFixed(4).padStart(8, " ") + " " +
    ecc + " " +
    Number(o.ARG_OF_PERICENTER).toFixed(4).padStart(8, " ") + " " +
    Number(o.MEAN_ANOMALY).toFixed(4).padStart(8, " ") + " " +
    Number(o.MEAN_MOTION).toFixed(8).padStart(11, " ") +
    String(Number(o.REV_AT_EPOCH || 0) % 100000).padStart(5, " ");
  l2 = l2.padEnd(68, " ").slice(0, 68);
  l2 += checksum(l2);
  return { line1: l1, line2: l2 };
}

function epochLabel(o: GpJson, line1: string): string {
  const raw = String(o.EPOCH || "");
  const t = new Date(/[zZ]$|[+-]\d\d:?\d\d$/.test(raw) ? raw : raw + "Z");
  if (Number.isNaN(t.getTime())) return line1.slice(18, 32).trim();
  const p = (n: number) => String(n).padStart(2, "0");
  return (
    t.getUTCFullYear() + "-" + p(t.getUTCMonth() + 1) + "-" + p(t.getUTCDate()) + " " +
    p(t.getUTCHours()) + ":" + p(t.getUTCMinutes()) + " UTC"
  );
}

function matchFromJson(o: GpJson): TleMatch | null {
  const tle = ommToTle(o);
  if (!tle) return null;
  try {
    const satrec = twoline2satrec(tle.line1, tle.line2);
    if (!satrec || satrec.error) return null;
    return {
      name: String(o.OBJECT_NAME || "Starship").trim(),
      noradId: Number(o.NORAD_CAT_ID) || 0,
      epoch: epochLabel(o, tle.line1),
      inclination: Number(o.INCLINATION),
      satrec,
    };
  } catch {
    return null;
  }
}

/**
 * Looks for any recent Starship in CelesTrak's last-30-days JSON list.
 * Returns the highest-NORAD match it finds, or null (then the modeled orbit is shown).
 */
export async function findRecentStarshipTle(timeoutMs = 8000): Promise<TleMatch | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const recent = await fetchJson(
      "https://celestrak.org/NORAD/elements/gp.php?GROUP=last-30-days&FORMAT=json",
      ctrl.signal,
    );
    const candidates = recent.filter(jsonLooksLikeStarship);
    // Prefer highest NORAD ID (newest)
    candidates.sort((a, b) => Number(b.NORAD_CAT_ID || 0) - Number(a.NORAD_CAT_ID || 0));
    for (const candidate of candidates) {
      const hit = matchFromJson(candidate);
      if (hit) return hit;
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

// Keep the old name so existing imports don't break during transition
export const findShip43Tle = findRecentStarshipTle;

export function tleShipAt(satrec: SatRec, ms: number, t0 = Date.now()): ShipFix | null {
  try {
    const date = new Date(ms);
    const pv = propagate(satrec, date);
    if (!pv || typeof pv.position === "boolean" || typeof pv.velocity === "boolean") return null;
    const gmst = gstime(date);
    const gd = eciToGeodetic(pv.position, gmst);
    const lat = degreesLat(gd.latitude);
    let lon = degreesLong(gd.longitude);
    lon = ((((lon + 180) % 360) + 360) % 360) - 180;
    const { x: vx, y: vy, z: vz } = pv.velocity;
    const speedKms = Math.sqrt(vx * vx + vy * vy + vz * vz) || 7.7;
    const periodSec = satrec.no ? ((2 * Math.PI) / satrec.no) * 60 : PERIOD;
    return {
      lat,
      lon,
      rev: (ms - t0) / 1000 / periodSec,
      altKm: gd.height || ALT_KM,
      speedKms,
    };
  } catch {
    return null;
  }
}

export function tlePositionFn(
  satrec: SatRec,
  fallback: PositionFn,
  t0?: number,
): PositionFn {
  return (ms: number) => tleShipAt(satrec, ms, t0) ?? fallback(ms);
}
