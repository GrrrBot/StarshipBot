import {
  twoline2satrec,
  gstime,
  propagate,
  eciToGeodetic,
  degreesLat,
  degreesLong,
  type SatRec,
} from "satellite.js";
import { ALT_KM, PERIOD, T0, type PositionFn, type ShipFix } from "./mission";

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

function nameLooksLikeShip43(raw: string): boolean {
  const name = raw.toUpperCase();
  const compact = name.replace(/[\s_-]/g, "");
  return (
    compact.includes("STARSHIP16") ||
    compact.includes("SHIP43") ||
    compact === "S43" ||
    (name.includes("STARSHIP") && (name.includes("16") || name.includes("43")))
  );
}

function looksLikeShip43(set: TleSet): boolean {
  if (nameLooksLikeShip43(set.name)) return true;
  const inc = inclinationOf(set.line2);
  const name = set.name.toUpperCase();
  return inc >= 29.5 && inc <= 31.5 && name.includes("STARSHIP") && !name.includes("DEB");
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

function jsonLooksLikeShip43(rec: GpJson): boolean {
  const name = String(rec.OBJECT_NAME || "");
  if (nameLooksLikeShip43(name)) return true;
  const inc = Number(rec.INCLINATION);
  return inc >= 29.5 && inc <= 31.5 && name.toUpperCase().includes("STARSHIP");
}

function pickMatch(sets: TleSet[]): TleMatch | null {
  for (const set of sets) {
    if (!looksLikeShip43(set)) continue;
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

/** Non-blocking CelesTrak lookup. Any failure returns null so the modeled orbit stays live. */
export async function findShip43Tle(timeoutMs = 7000): Promise<TleMatch | null> {
  const ctrl = new AbortController();
  const timer = window.setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const recent = await fetchJson(
      "https://celestrak.org/NORAD/elements/gp.php?GROUP=last-30-days&FORMAT=json",
      ctrl.signal,
    );
    const candidate = recent.find(jsonLooksLikeShip43);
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
      if (tle[0]) {
        try {
          const satrec = twoline2satrec(tle[0].line1, tle[0].line2);
          if (satrec && !satrec.error) {
            return {
              name: candidate.OBJECT_NAME || tle[0].name,
              noradId: Number(candidate.NORAD_CAT_ID) || noradOf(tle[0].line1),
              epoch: tle[0].line1.slice(18, 32).trim(),
              inclination: Number(candidate.INCLINATION) || inclinationOf(tle[0].line2),
              satrec,
            };
          }
        } catch {
          /* fall through to modeled orbit */
        }
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    window.clearTimeout(timer);
  }
}

export function tleShipAt(satrec: SatRec, ms: number): ShipFix | null {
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
      rev: (ms - T0) / 1000 / periodSec,
      altKm: gd.height || ALT_KM,
      speedKms,
    };
  } catch {
    return null;
  }
}

export function tlePositionFn(satrec: SatRec, fallback: PositionFn): PositionFn {
  return (ms: number) => tleShipAt(satrec, ms) ?? fallback(ms);
}
