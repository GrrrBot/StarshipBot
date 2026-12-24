import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { findRecentStarshipTle, tlePositionFn, type TleMatch } from "./celestrak";
import { GroundTrack, TrackLegend } from "./components/GroundTrack";
import { ScaleDiagram, type ScaleMode } from "./components/ScaleDiagram";
import { fetchUpcomingStarships, type UpcomingLaunch } from "./launches";
import { searchPlaces, type PlaceMatch } from "./places";
import {
  ESTIMATED_BADGE,
  MILESTONES,
  SIDNEY,
  SOURCES,
  T0,
  T_CATCH,
  T_DEORBIT,
  fmtDur,
  fmtLL,
  fmtTime,
  fmtLaunchNet,
  fmtLaunchTimeSec,
  localTimeZone,
  modeledShipAt,
  placeOf,

  zoneLabel,
  type LL,
  type PositionFn,
  type TimeZoneMode,
} from "./mission";
import {
  findMoonTransits,
  makeShipEcefFn,
  shipLook,
  skyNow,
  findHorizonPasses,
  skyLight,
  compassPoint,
  type TransitEvent,
} from "./transit";

function useNow(): number {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

const TRANSIT_WINDOW_DAYS = 7;
const PASS_WINDOW_HOURS = 48;
const SAVED_LOC_KEY = "starshipbot.savedLocation.v1";

type SavedLocation = { lat: number; lon: number; label: string; status: string };

function loadSavedLocation(): SavedLocation | null {
  try {
    const raw = window.localStorage.getItem(SAVED_LOC_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<SavedLocation>;
    if (
      typeof v.lat !== "number" ||
      typeof v.lon !== "number" ||
      !Number.isFinite(v.lat) ||
      !Number.isFinite(v.lon) ||
      Math.abs(v.lat) > 90 ||
      Math.abs(v.lon) > 180
    ) {
      return null;
    }
    return {
      lat: v.lat,
      lon: v.lon,
      label: typeof v.label === "string" ? v.label : `${v.lat.toFixed(2)}°, ${v.lon.toFixed(2)}°`,
      status: typeof v.status === "string" ? v.status : "Using your saved location",
    };
  } catch {
    return null;
  }
}

function storeSavedLocation(v: SavedLocation | null) {
  try {
    if (v) window.localStorage.setItem(SAVED_LOC_KEY, JSON.stringify(v));
    else window.localStorage.removeItem(SAVED_LOC_KEY);
  } catch {
    /* storage unavailable: the choice just won't be remembered */
  }
}

const SCALE_OPTIONS: { value: ScaleMode; label: string }[] = [
  { value: "true", label: "True Earth–Moon scale" },
  { value: "leo", label: "LEO close-up" },
  { value: "ladder", label: "Orbit ladder (LEO vs GEO vs Moon)" },
];

export default function App() {
  const now = useNow();
  const [mode, setMode] = useState<ScaleMode>("true");
  const [tz, setTz] = useState<TimeZoneMode>("local");
  const [copied, setCopied] = useState(false);
  const [tle, setTle] = useState<TleMatch | null>(null);
  const [userLoc, setUserLoc] = useState<LL>(SIDNEY);
  const [locLabel, setLocLabel] = useState("Sidney, BC (fallback)");
  const [usingFallback, setUsingFallback] = useState(true);
  const [manualLat, setManualLat] = useState("");
  const [manualLon, setManualLon] = useState("");
  const [manualError, setManualError] = useState("");
  const [placeQuery, setPlaceQuery] = useState("");
  const [placeResults, setPlaceResults] = useState<PlaceMatch[]>([]);
  const [placeStatus, setPlaceStatus] = useState("");
  const [placeBusy, setPlaceBusy] = useState(false);
  // True once the visitor typed a location, so a late automatic location answer does not replace it.
  const manualChosen = useRef(false);
  const [savedLoc, setSavedLoc] = useState<SavedLocation | null>(() => loadSavedLocation());
  const savedLocRef = useRef<SavedLocation | null>(savedLoc);
  const [locStatus, setLocStatus] = useState("");
  const [lastCheck, setLastCheck] = useState<number>(0);
  const [upcoming, setUpcoming] = useState<UpcomingLaunch[]>([]);
  const [showUpcoming, setShowUpcoming] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const refreshAll = useCallback(async () => {
    setRefreshing(true);
    try {
      const [hit, list] = await Promise.all([
        findRecentStarshipTle(),
        fetchUpcomingStarships(6),
      ]);
      setTle(hit);
      setUpcoming(list);
      setLastCheck(Date.now());
    } catch {
      /* keep previous */
    } finally {
      setRefreshing(false);
    }
  }, []);

  // Check for a recent Starship TLE on load and periodically
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const hit = await findRecentStarshipTle();
        if (!cancelled) {
          setTle(hit);
          setLastCheck(Date.now());
        }
      } catch {
        /* keep previous or modeled */
      }
    };
    check();
    const id = window.setInterval(check, 6 * 60 * 60 * 1000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, []);

  // Upcoming launches from Launch Library 2
  useEffect(() => {
    let cancelled = false;
    fetchUpcomingStarships(6).then((list) => {
      if (!cancelled) setUpcoming(list);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const shipEcef = useMemo(() => makeShipEcefFn(tle ? tle.satrec : null), [tle]);
  // Re-run the Moon transit search once a minute, and whenever the orbit or location changes.
  const transitMinute = Math.floor(now / 60000);
  const transits = useMemo(
    () => findMoonTransits(transitMinute * 60000, userLoc, shipEcef, TRANSIT_WINDOW_DAYS),
    [transitMinute, userLoc, shipEcef],
  );

  const at: PositionFn = useMemo(() => {
    if (tle) return tlePositionFn(tle.satrec, modeledShipAt);
    return modeledShipAt;
  }, [tle]);

  const requestLocation = useCallback((fromButton = false) => {
    if (fromButton) {
      manualChosen.current = false;
      savedLocRef.current = null;
      setSavedLoc(null);
      storeSavedLocation(null);
    }
    const fallback = (why: string) => {
      setUserLoc(SIDNEY);
      setUsingFallback(true);
      setLocLabel("Sidney, BC (fallback — use my location to set yours)");
      setLocStatus(why);
    };
    if (!navigator.geolocation) {
      fallback("Geolocation not available");
      return;
    }
    setLocStatus("Requesting your location…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (manualChosen.current) return;
        const loc = { lat: pos.coords.latitude, lon: pos.coords.longitude };
        setUserLoc(loc);
        setUsingFallback(false);
        setLocLabel(
          `${loc.lat.toFixed(2)}°, ${loc.lon.toFixed(2)}° (±${Math.round(pos.coords.accuracy || 0)} m)`,
        );
        setLocStatus("Using your location");
      },
      (err) => {
        if (manualChosen.current) return;
        fallback(err.message || "Location not shared");
      },
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }, []);

  const applyManualLocation = (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const lat = Number(manualLat.trim());
    const lon = Number(manualLon.trim());
    if (
      manualLat.trim() === "" ||
      manualLon.trim() === "" ||
      !Number.isFinite(lat) ||
      !Number.isFinite(lon) ||
      lat < -90 ||
      lat > 90 ||
      lon < -180 ||
      lon > 180
    ) {
      setManualError("Enter latitude from -90 to 90 and longitude from -180 to 180.");
      return;
    }
    manualChosen.current = true;
    setManualError("");
    setUserLoc({ lat, lon });
    setUsingFallback(false);
    setLocLabel(`${lat.toFixed(2)}°, ${lon.toFixed(2)}° (entered)`);
    setLocStatus("Using the location you entered");
    remember({
      lat,
      lon,
      label: `${lat.toFixed(2)}°, ${lon.toFixed(2)}° (entered)`,
      status: "Using the location you entered",
    });
  };

  const choosePlace = (m: PlaceMatch) => {
    manualChosen.current = true;
    setUserLoc({ lat: m.lat, lon: m.lon });
    setUsingFallback(false);
    setLocLabel(`${m.name} (${m.lat.toFixed(2)}°, ${m.lon.toFixed(2)}°)`);
    setLocStatus("Using the place you chose");
    remember({
      lat: m.lat,
      lon: m.lon,
      label: `${m.name} (${m.lat.toFixed(2)}°, ${m.lon.toFixed(2)}°)`,
      status: "Using the place you chose",
    });
    setPlaceResults([]);
    setPlaceStatus("");
  };

  const findPlace = async (e: { preventDefault: () => void }) => {
    e.preventDefault();
    const q = placeQuery.trim();
    if (!q) {
      setPlaceStatus("Type a city or place name.");
      setPlaceResults([]);
      return;
    }
    setPlaceBusy(true);
    setPlaceStatus("Searching…");
    setPlaceResults([]);
    try {
      const results = await searchPlaces(q);
      if (results.length === 0) {
        setPlaceStatus(`No place found for "${q}". Try adding a region or country, or enter latitude and longitude.`);
      } else if (results.length === 1) {
        choosePlace(results[0]);
      } else {
        setPlaceResults(results);
        setPlaceStatus("Pick the matching place:");
      }
    } catch {
      setPlaceStatus("Place search is unavailable right now. Try again, or enter latitude and longitude.");
    } finally {
      setPlaceBusy(false);
    }
  };

  // On load, restore a location the visitor explicitly chose and saved; otherwise ask for their location.
  useEffect(() => {
    const saved = savedLocRef.current;
    if (saved) {
      manualChosen.current = true;
      setUserLoc({ lat: saved.lat, lon: saved.lon });
      setUsingFallback(false);
      setLocLabel(saved.label);
      setLocStatus("Remembered from your last visit");
      return;
    }
    requestLocation();
  }, [requestLocation]);

  const remember = (v: SavedLocation) => {
    savedLocRef.current = v;
    setSavedLoc(v);
    storeSavedLocation(v);
  };

  const clearSavedLocation = () => {
    savedLocRef.current = null;
    setSavedLoc(null);
    storeSavedLocation(null);
    manualChosen.current = false;
    requestLocation();
  };

  const met = now - T0;
  // Current position from the orbit in use (real TLE, or the modeled Flight 16 orbit).
  const ship = at(now);
  const orbitNo = Math.floor(Math.max(0, ship.rev)) + 1;
  const phase =
    now < T0
      ? "Pre-launch"
      : now < T_DEORBIT
        ? "Coasting in low Earth orbit"
        : now < T_CATCH
          ? "Returning: deorbit and reentry"
          : "Past planned catch time";
  const done = MILESTONES.filter((m) => T0 + m.t <= now).length;
  const estimated = !tle;
  const vehicleName = tle?.name || "Starship Live Tracker";
  // No recent Starship orbit data and the reference Flight 16 is over: nothing is in flight to clock.
  const noActiveFlight = estimated && now > T_CATCH;

  useEffect(() => {
    document.title = tle ? `${tle.name} — Starship Live Tracker` : "Starship Live Tracker";
  }, [tle]);
  const badge = estimated
    ? ESTIMATED_BADGE
    : `CelesTrak TLE · ${tle.name} · NORAD ${tle.noradId}`;

  // Pointing and surface distance use the current time, the same ship state as the Moon transit card.
  const pointing = shipLook(now, userLoc, shipEcef);
  const lookSepKm = pointing ? Math.round(pointing.surfaceKm / 10) * 10 : 0;
  const moonSky = skyNow(now, userLoc, shipEcef);
  const passMinute = Math.floor(now / 60000);
  const passSearch = useMemo(
    () => findHorizonPasses(passMinute * 60000, userLoc, shipEcef, PASS_WINDOW_HOURS, 6),
    [passMinute, userLoc, shipEcef],
  );
  const nextLaunch = upcoming.length > 0 ? upcoming[0] : null;
  const modeledNote = estimated ? (
    <p className="callout modeled-note">
      Modeled reference, not a ship being tracked{" "}
      {noActiveFlight ? "— no Starship is in orbit right now. " : ". "}
      The position shown comes from a modeled orbit based on Flight 16 parameters, because no recent
      Starship orbit data is available.
      {nextLaunch
        ? ` Next listed launch: ${nextLaunch.name} · ${fmtLaunchNet(nextLaunch.net, nextLaunch.precision, tz)}.`
        : ""}
    </p>
  ) : null;

  const upcomingTransits = transits.events
    .filter((e: TransitEvent) => e.time + (e.durationSec * 1000) / 2 >= now)
    .slice(0, 5);

  const copyShare = async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = url;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      ta.remove();
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="page">
      <div className="stars" aria-hidden="true" />
      <header className="topbar">
        <div className="brand">
          <span className="live-dot" />
          <div>
            <p className="kicker">Starship orbital tracker</p>
            <h1>{tle ? `${vehicleName} — Live Tracker` : vehicleName}</h1>
          </div>
        </div>
        <div className="top-actions">
          <button
            type="button"
            className="share-btn"
            onClick={refreshAll}
            disabled={refreshing}
          >
            {refreshing ? "Refreshing…" : "Refresh data"}
          </button>
          <div className="tz-toggle" role="group" aria-label="Time zone">
            {(
              [
                ["local", "Local"],
                ["utc", "UTC"],
                ["mst", "MST"],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                className={tz === value ? "on" : ""}
                onClick={() => setTz(value)}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="button" className="share-btn" onClick={copyShare}>
            {copied ? "Link copied" : "Copy share link"}
          </button>
        </div>
      </header>

      <p className="lede">
        Tracking the most recent Starship on CelesTrak (or a modeled orbit if none is published yet).
        Upcoming launches and pointing direction from your location are included.
      </p>

      {upcoming.length > 0 && (
        <section className="panel">
          <div className="section-head">
            <h2>Upcoming Starship launches</h2>
            <p className="muted">From Launch Library 2. Times are NET (no earlier than).</p>
            <button
              type="button"
              className="share-btn collapse-btn"
              onClick={() => setShowUpcoming((v) => !v)}
              style={{ marginLeft: "auto" }}
            >
              {showUpcoming ? "Hide" : "Show"}
            </button>
          </div>
          {showUpcoming && (
            <ol className="timeline">
              {upcoming.map((l) => {
                return (
                  <li key={l.id} className="todo">
                    <span className="mark" aria-hidden="true" />
                    <div>
                      <p className="ms-label">{l.name}</p>
                      <p className="ms-meta">
                        {fmtLaunchNet(l.net, l.precision, tz)} · {l.status}
                        {l.pad ? " · " + l.pad : ""}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </section>
      )}

      <section className="panel">
        {noActiveFlight ? (
          <>
            <div className="status-row">
              <div>
                <p className="phase">No active Starship flight</p>
                <p className="muted">
                  No recent Starship orbit data was found on CelesTrak, and the Flight 16 reference
                  flight is over. See upcoming launches above. Sky and ground-track views use a
                  modeled orbit based on Flight 16 parameters until a new Starship appears.
                </p>
              </div>
              <span className="pill warning">Modeled orbit</span>
            </div>
            <p className="muted footnote">
              Checks CelesTrak last-30-days on load and every 6 hours.
            </p>
          </>
        ) : (
          <>
          <div className="status-row">
            <div>
              <p className="phase">{phase}</p>
              <p className="muted">
                {estimated
                    ? "No recent Starship TLE found. Showing a modeled orbit based on Flight 16 parameters."
                    : `Tracking ${tle.name} (NORAD ${tle.noradId}).`}
              </p>
            </div>
            <span className={"pill " + (estimated ? "warning" : "success")}>
              {estimated ? "Modeled orbit" : "Live TLE"}
            </span>
          </div>
          <div className="status-row slim">
            <p className="muted">
              {estimated
                ? "Checks CelesTrak last-30-days on load and every 6 hours."
                : `TLE epoch ${tle.epoch}. Last check ${lastCheck ? fmtTime(lastCheck, tz) : "just now"}.`}
            </p>
            <span className={"pill " + (estimated ? "warning" : "success")}>{badge}</span>
          </div>

          <div className="stat-grid">
            <article className="stat">
              <h2>Mission elapsed</h2>
              <p className="clock">T+ {fmtDur(met)}</p>
            </article>
            <article className="stat">
              <h2>Current orbit</h2>
              <p className="clock">{orbitNo}</p>
            </article>
            <article className="stat">
              <h2>To deorbit burn</h2>
              <p className="clock">{now < T_DEORBIT ? fmtDur(T_DEORBIT - now) : "Passed"}</p>
              <p className="sub">{fmtTime(T_DEORBIT, tz, true)}</p>
            </article>
            <article className="stat">
              <h2>To tower catch</h2>
              <p className="clock">{now < T_CATCH ? fmtDur(T_CATCH - now) : "Passed"}</p>
              <p className="sub">{fmtTime(T_CATCH, tz, true)}</p>
            </article>
          </div>
          <p className="muted footnote">
            Flight 16 timeline is shown as a reference when no specific mission data is available.
            Times follow the {zoneLabel(tz)} setting.
          </p>
          </>
        )}
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Your sky</h2>
          <p className="muted">
            Pointing direction and Moon transits from your location.
          </p>
        </div>
        <div className="status-row slim">
          <p className="muted">
            Location: <strong>{locLabel}</strong>
            {locStatus ? ` · ${locStatus}` : ""}
          </p>
          <div className="loc-actions">
            {savedLoc && (
              <button type="button" className="share-btn collapse-btn" onClick={clearSavedLocation}>
                Clear saved location
              </button>
            )}
            <button type="button" className="share-btn" onClick={() => requestLocation(true)}>
              Use my location
            </button>
          </div>
        </div>
        <form className="loc-form" onSubmit={findPlace}>
          <span className="muted">Or enter a city or place:</span>
          <label>
            Place
            <input
              type="text"
              className="place-input"
              value={placeQuery}
              onChange={(e) => setPlaceQuery(e.target.value)}
              placeholder="e.g. Vancouver, BC"
              aria-label="City or place name"
            />
          </label>
          <button type="submit" className="share-btn collapse-btn" disabled={placeBusy}>
            Find
          </button>
          {placeStatus && (
            <span className="muted" role="status">
              {placeStatus}
            </span>
          )}
          {placeResults.length > 0 && (
            <span className="place-results">
              {placeResults.map((m) => (
                <button
                  key={`${m.name}|${m.lat}|${m.lon}`}
                  type="button"
                  className="share-btn collapse-btn"
                  onClick={() => choosePlace(m)}
                >
                  {m.name}
                </button>
              ))}
            </span>
          )}
        </form>
        <form className="loc-form" onSubmit={applyManualLocation}>
          <span className="muted">Or enter coordinates:</span>
          
          <label>
            Latitude
            <input
              type="text"
              inputMode="decimal"
              value={manualLat}
              onChange={(e) => setManualLat(e.target.value)}
              placeholder="e.g. 49.28"
              aria-label="Latitude in degrees, north positive"
            />
          </label>
          <label>
            Longitude
            <input
              type="text"
              inputMode="decimal"
              value={manualLon}
              onChange={(e) => setManualLon(e.target.value)}
              placeholder="e.g. -123.12"
              aria-label="Longitude in degrees, east positive"
            />
          </label>
          <button type="submit" className="share-btn collapse-btn">
            Apply
          </button>
          {manualError && (
            <span className="loc-error" role="alert">
              {manualError}
            </span>
          )}
        </form>
        {modeledNote}
        <div className="readout-grid">
          <article className="stat">
            <h2>Point to ship{estimated ? " (modeled)" : ""}</h2>
            <p className="clock small">
              {pointing
                ? `Alt ${pointing.altDeg.toFixed(1)}° · Az ${pointing.azDeg.toFixed(0)}°`
                : "Ship position unavailable"}
            </p>
            <p className="sub">
              {!pointing
                ? ""
                : pointing.altDeg > 0
                  ? `Above the horizon · ~${lookSepKm.toLocaleString()} km surface distance`
                  : `Below the horizon · ~${lookSepKm.toLocaleString()} km surface distance`}
            </p>
          </article>
          <article className="stat">
            <h2>Moon transit{estimated ? " (estimated)" : ""}</h2>
            <p className="clock small">
              {!moonSky
                ? "Ship position unavailable"
                : moonSky.onDisk
                  ? "Eclipsing the Moon right now"
                  : moonSky.moonAltDeg <= 0
                    ? "Moon below the horizon now"
                    : moonSky.shipAltDeg <= 0
                      ? "Ship below the horizon now"
                      : `${moonSky.sepDeg.toFixed(1)}° from the Moon now`}
            </p>
            {moonSky && !moonSky.onDisk && moonSky.moonAltDeg > 0 && moonSky.shipAltDeg > 0 && (
              <p className="sub">
                Not in front of the Moon right now. The Moon's disk is about{" "}
                {(moonSky.moonRadiusDeg * 2).toFixed(2)}° wide.
              </p>
            )}
            {moonSky?.onDisk && (
              <p className="sub">The ship is crossing the Moon's disk as seen from your location.</p>
            )}
            {upcomingTransits.length > 0 ? (
              <>
                <p className="sub">
                  Next time{upcomingTransits.length > 1 ? "s" : ""} the ship passes in front of the
                  Moon from your location:
                </p>
                <ul className="transit-list">
                  {upcomingTransits.map((e) => (
                    <li key={e.time}>
                      {fmtLaunchTimeSec(e.time, tz)}
                      <span className="muted">
                        {" "}
                        · {e.durationSec < 1 ? "under 1" : "about " + e.durationSec.toFixed(1)} s on the
                        disk · Moon {e.moonAltDeg.toFixed(0)}° up ·{" "}
                        {skyLight(e.time, userLoc).label} at your location
                      </span>
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="sub">
                {transits.shipNeverUp
                  ? `The ship stays below the horizon from your location over the next ${transits.windowDays} days, so it cannot pass in front of the Moon from here.`
                  : transits.moonNeverUp
                    ? `The Moon stays below the horizon from your location over the next ${transits.windowDays} days.`
                    : `No Moon transit from your location in the next ${transits.windowDays} days.`}
              </p>
            )}
            <p className="sub">
              {estimated
                ? "Estimated: based on the modeled Flight 16 orbit, because no recent Starship orbit data is available. "
                : "Based on the latest Starship orbit data from CelesTrak. "}
              A transit lasts only seconds and the ship is a tiny speck. Binoculars or a telescope help.
            </p>
          </article>
          <article className="stat">
            <h2>From your spot</h2>
            <p className="clock small">
              {pointing ? `${pointing.surfaceDeg.toFixed(0)}° of Earth's surface apart` : "—"}
            </p>
            <p className="sub">Surface distance about {lookSepKm.toLocaleString("en-US")} km.</p>
          </article>
        </div>
        <div className="passes">
          <h3>
            Next passes above your horizon{estimated ? " (estimated)" : ""}
          </h3>
          {passSearch.passes.length > 0 ? (
            <ul className="transit-list">
              {passSearch.passes.map((p) => (
                <li key={p.riseMs}>
                  {p.underway
                    ? `Above the horizon now, sets ${fmtLaunchTimeSec(p.setMs, tz)} in the ${compassPoint(p.setAzDeg)}`
                    : `${fmtLaunchTimeSec(p.riseMs, tz)} · rises in the ${compassPoint(p.riseAzDeg)} (${p.riseAzDeg.toFixed(0)}°)`}
                  <span className="muted">
                    {" "}
                    · highest {p.maxAltDeg.toFixed(0)}° · {Math.max(1, Math.round((p.setMs - p.riseMs) / 60000))} min
                    {p.underway ? "" : ` · sets in the ${compassPoint(p.setAzDeg)}`}
                    {" "}
                    · {skyLight(p.maxAltMs, userLoc).label}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="sub">
              {passSearch.maxAltDeg < 0
                ? `This orbit does not rise above the horizon from ${
                    usingFallback ? "the Sidney, BC fallback" : "your location"
                  } in the next ${passSearch.windowHours} hours (highest point ${passSearch.maxAltDeg.toFixed(1)}°).`
                : `No passes above your horizon in the next ${passSearch.windowHours} hours.`}
            </p>
          )}
          <p className="sub">
            Next {passSearch.windowHours} hours, from{" "}
            {usingFallback ? "the Sidney, BC fallback" : "your location"}.{" "}
            {estimated
              ? "Estimated from the modeled Flight 16 orbit, not a ship being tracked."
              : "Based on the latest Starship orbit data from CelesTrak."}
          </p>
        </div>
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Ground track</h2>
          <p className="muted">
            {estimated
              ? "Modeled track. Will switch to real elements when a Starship TLE appears."
              : "Live from CelesTrak TLE."}
          </p>
        </div>
        {modeledNote}
        <GroundTrack
          tNow={now}
          at={at}
          estimated={estimated}
          badge={badge}
          observer={userLoc}
          observerLabel={usingFallback ? "Sidney, BC (fallback)" : "Your location"}
        />
        <TrackLegend estimated={estimated} />
        <div className="readout-grid">
          <article className="stat">
            <h2>Position ({estimated ? "estimated" : "TLE"})</h2>
            <p className="clock small">{fmtLL(ship)}</p>
            <p className="sub">{placeOf(ship)}</p>
          </article>
          <article className="stat">
            <h2>From your location</h2>
            <p className="clock small">
              {pointing ? `${pointing.surfaceDeg.toFixed(0)}° of Earth's surface apart` : "—"}
            </p>
            <p className="sub">
              About {lookSepKm.toLocaleString("en-US")} km along the surface, from{" "}
              {usingFallback ? "the Sidney, BC fallback" : "your location"}.
            </p>
          </article>
          <article className="stat">
            <h2>Orbit</h2>
            <p className="clock small">{noActiveFlight ? "Modeled reference orbit" : `Orbit ${orbitNo}`}</p>
            <p className="sub">
              Speed about {ship.speedKms.toFixed(1)} km/s · {ship.altKm.toFixed(0)} km up · as of{" "}
              {fmtTime(now, tz)}
            </p>
          </article>
        </div>
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Scale views</h2>
        </div>
        <div className="seg" role="tablist" aria-label="Scale view">
          {SCALE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="tab"
              aria-selected={mode === opt.value}
              className={mode === opt.value ? "on" : ""}
              onClick={() => setMode(opt.value)}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <ScaleDiagram mode={mode} shipName={tle ? tle.name : "Starship"} />
        <p className="callout">
          Low Earth orbit is only a few hundred kilometres up. That is a tiny fraction of the distance to the Moon.
        </p>
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Past reference timeline (Flight 16)</h2>
          <p className="muted">
            Past Flight 16 timeline, kept as a reference until per-flight timelines are added. Status as of {fmtTime(now, tz, true)}.
          </p>
        </div>
        <ol className="timeline">
          {MILESTONES.map((m) => {
            const when = T0 + m.t;
            const reached = when <= now;
            return (
              <li key={m.label} className={reached ? "done" : "todo"}>
                <span className="mark" aria-hidden="true">
                  {reached ? "✓" : ""}
                </span>
                <div>
                  <p className="ms-label">{m.label}</p>
                  <p className="ms-meta">
                    T+{fmtDur(m.t)} · {fmtTime(when, tz, true)}
                    {m.note ? " · " + m.note : ""}
                  </p>
                </div>
              </li>
            );
          })}
        </ol>
        <p className="muted">
          {done} of {MILESTONES.length} milestones reached.
        </p>
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Sources</h2>
        </div>
        <div className="source-grid">
          {SOURCES.map((s) => (
            <a key={s.href} className="source-card" href={s.href} target="_blank" rel="noreferrer">
              <strong>{s.title}</strong>
              <span>{s.site}</span>
            </a>
          ))}
        </div>
      </section>

      <footer className="foot">
        Public live tracker. Checks CelesTrak for the newest Starship TLE on load and every 6 hours.
        Upcoming launches from Launch Library 2. Your local zone is {localTimeZone()}.
      </footer>
    </div>
  );
}
