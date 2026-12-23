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

type TleSet = { name: string; line1: string; line2: string };

function parseTle(text: string): TleSet[] {
  const lines = text
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  const out: TleSet[] = [];
  for (let i = 0; i < lines.length; i++) {
    const a = lines[i];
    const b = lines[i + 1];
    const c = lines[i + 2];
    if (a && b?.startsWith("1 ") && c?.startsWith("2 ")) {
      out.push({ name: a.trim(), line1: b, line2: c });
      i += 2;
    } else if (a?.startsWith("1 ") && b?.startsWith("2 ")) {
      out.push({ name: "UNKNOWN", line1: a, line2: b });
      i += 1;
    }
  }
  return out;
}

function inclinationOf(line2: string): number {
  return Number(line2.slice(8, 16).trim());
}

function noradOf(line1: string): number {
  return Number(line1.slice(2, 7).trim());
}

function nameLooksLikeStarship(raw: string): boolean {
  const name = raw.toUpperCase();
  const compact = name.replace(/[\s_-]/g, "");
  return (
    compact.includes("STARSHIP") ||
    compact.includes("SHIP") ||
    /S\d{2}/.test(compact) ||
    name.includes("STARLINK") && name.includes("STARSHIP")
  );
}

function looksLikeStarship(set: TleSet): boolean {
  if (nameLooksLikeStarship(set.name)) return true;
  const inc = inclinationOf(set.line2);
  const name = set.name.toUpperCase();
  // Common Starship orbital inclinations so far have been ~30.5°; keep a wide window
  return (
    (inc >= 28 && inc <= 33) &&
    (name.includes("STARSHIP") || name.includes("SHIP") || /S\d{2}/.test(name)) &&
    !name.includes("DEB")
  );
}

async function fetchText(url: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(url, { signal, mode: "cors" });
  if (!res.ok) return "";
  const text = await res.text();
  if (!text || text.startsWith("No GP") || text.startsWith("Invalid")) return "";
  return text;
}

async function fetchTle(url: string, signal: AbortSignal): Promise<TleSet[]> {
  return parseTle(await fetchText(url, signal));
}

type GpJson = {
  OBJECT_NAME?: string;
  NORAD_CAT_ID?: number | string;
  INCLINATION?: number | string;
  EPOCH?: string;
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
  const name = String(rec.OBJECT_NAME || "");
  if (nameLooksLikeStarship(name)) return true;
  const inc = Number(rec.INCLINATION);
  return (
    inc >= 28 &&
    inc <= 33 &&
    (name.toUpperCase().includes("STARSHIP") || name.toUpperCase().includes("SHIP"))
  );
}

function pickMatch(sets: TleSet[]): TleMatch | null {
  // Prefer the most recent-looking match (higher NORAD ID usually = newer)
  const candidates = sets.filter(looksLikeStarship);
  candidates.sort((a, b) => noradOf(b.line1) - noradOf(a.line1));
  for (const set of candidates) {
    try {
      const satrec = twoline2satrec(set.line1, set.line2);
      if (!satrec || satrec.error) continue;
      return {
        name: set.name,
        noradId: noradOf(set.line1),
        epoch: set.line1.slice(18, 32).trim(),
        inclination: inclinationOf(set.line2),
        satrec,
      };
    } catch {
      continue;
    }
  }
  return null;
}

/**
 * Looks for any recent Starship on CelesTrak (last 30 days).
 * Returns the highest-NORAD match it finds, or null.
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
    candidates.sort(
      (a, b) => Number(b.NORAD_CAT_ID || 0) - Number(a.NORAD_CAT_ID || 0),
    );
    const candidate = candidates[0];
    if (candidate?.NORAD_CAT_ID != null) {
      const tle = await fetchTle(
        "https://celestrak.org/NORAD/elements/gp.php?CATNR=" +
          encodeURIComponent(String(candidate.NORAD_CAT_ID)) +
          "&FORMAT=tle",
        ctrl.signal,
      );
      const named = tle.map((s) => ({ ...s, name: candidate.OBJECT_NAME || s.name }));
      const hit = pickMatch(named) ?? pickMatch(tle);
      if (hit) return hit;
    }
    // Fallback: scan the raw last-30-days TLE file
    const raw = await fetchTle(
      "https://celestrak.org/NORAD/elements/gp.php?GROUP=last-30-days&FORMAT=tle",
      ctrl.signal,
    );
    return pickMatch(raw);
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
