import { useEffect, useMemo, useState } from "react";
import { findShip43Tle, tlePositionFn, type TleMatch } from "./celestrak";
import { GroundTrack, TrackLegend } from "./components/GroundTrack";
import { ScaleDiagram, type ScaleMode } from "./components/ScaleDiagram";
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
  localTimeZone,
  modeledShipAt,
  placeOf,
  sepDeg,
  zoneLabel,
  type PositionFn,
  type TimeZoneMode,
} from "./mission";

function useNow(): number {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(id);
  }, []);
  return now;
}

const SCALE_OPTIONS: { value: ScaleMode; label: string }[] = [
  { value: "true", label: "True Earth–Moon scale" },
  { value: "leo", label: "LEO close-up (Ship 43 vs ISS)" },
  { value: "ladder", label: "Orbit ladder (LEO vs GEO vs Moon)" },
];

export default function App() {
  const now = useNow();
  const [mode, setMode] = useState<ScaleMode>("true");
  const [tz, setTz] = useState<TimeZoneMode>("local");
  const [copied, setCopied] = useState(false);
  const [tle, setTle] = useState<TleMatch | null>(null);

  useEffect(() => {
    let cancelled = false;
    findShip43Tle()
      .then((hit) => {
        if (!cancelled) setTle(hit);
      })
      .catch(() => {
        /* modeled orbit stays live */
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const at: PositionFn = useMemo(() => {
    if (tle) return tlePositionFn(tle.satrec, modeledShipAt);
    return modeledShipAt;
  }, [tle]);

  const met = now - T0;
  const tEst = Math.min(Math.max(now, T0), T_DEORBIT);
  const ship = at(tEst);
  const orbitNo = Math.floor(Math.max(0, ship.rev)) + 1;
  const sep = sepDeg(ship, SIDNEY);
  const sepKm = Math.round((sep * 111.2) / 10) * 10;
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
  const badge = estimated
    ? ESTIMATED_BADGE
    : `CelesTrak TLE · ${tle.name} · NORAD ${tle.noradId}`;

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
            <p className="kicker">Flight 16 · Starbase Pad 2</p>
            <h1>Starship 43 (Flight 16) — Live Orbital Tracker</h1>
          </div>
        </div>
        <div className="top-actions">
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
        Where Ship 43 is right now on its {estimated ? "estimated" : "tracked"} orbit, how close that is
        compared with the Moon, and what's left before Tuesday's tower catch attempt.
      </p>

      <section className="panel">
        <div className="status-row">
          <div>
            <p className="phase">{phase}</p>
            <p className="muted">
              Ship 43 (S43) with 24 Starlink V3 satellites deployed; Booster 23 (B23) caught and back on
              the Pad 2 mount.
            </p>
          </div>
          <span className="pill success">Flight 16 in progress</span>
        </div>
        <div className="status-row slim">
          <p className="muted">
            {estimated
              ? "No NORAD catalog ID or TLE for Ship 43 on CelesTrak yet. Track is estimated from the Starbase launch, 275 km altitude and the planned 30.5° inclination."
              : `Using CelesTrak elements for ${tle?.name} (epoch ${tle?.epoch}).`}
          </p>
          <span className={"pill " + (estimated ? "warning" : "success")}>
            {estimated ? "Estimated orbit (awaiting Space-Track TLE)" : "CelesTrak TLE"}
          </span>
        </div>

        <div className="stat-grid">
          <article className="stat">
            <h2>Mission elapsed</h2>
            <p className="clock">T+ {fmtDur(met)}</p>
          </article>
          <article className="stat">
            <h2>Current orbit</h2>
            <p className="clock">{orbitNo} of ~14–15</p>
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
          Liftoff was Mon Dec 21 at {fmtTime(T0, tz)} ({fmtTime(T0, "utc")} / {fmtTime(T0, "mst")}) from
          Starbase Pad 2, Texas. Ship 43 is spending about 21 hours coasting, roughly 14 to 15 orbits.
          Times above follow the {zoneLabel(tz)} setting; MST is Starbase mission time.
        </p>
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Estimated ground track</h2>
          <p className="muted">
            Live-ticking estimate. It will be replaced by the real orbit once Space-Track publishes Ship
            43's elements.
          </p>
        </div>
        <GroundTrack tEst={tEst} at={at} estimated={estimated} badge={badge} />
        <TrackLegend />
        <div className="readout-grid">
          <article className="stat">
            <h2>Ship 43 position ({estimated ? "estimated" : "TLE"})</h2>
            <p className="clock small">{fmtLL(ship)}</p>
            <p className="sub">{placeOf(ship)}</p>
          </article>
          <article className="stat">
            <h2>From Sidney, BC</h2>
            <p className="clock small">{sep.toFixed(0)}° of Earth's surface apart</p>
            <p className="sub">
              About {sepKm.toLocaleString("en-US")} km along the surface. The far side would be 180°.
            </p>
          </article>
          <article className="stat">
            <h2>Orbit</h2>
            <p className="clock small">Orbit {orbitNo} · about 90 min per lap</p>
            <p className="sub">
              Speed about {ship.speedKms.toFixed(1)} km/s · {ship.altKm.toFixed(0)} km up · as of{" "}
              {fmtTime(now, tz)}
            </p>
          </article>
        </div>
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Ship 43 and the Moon, to scale</h2>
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
        <ScaleDiagram mode={mode} />
        <p className="callout">
          Ship 43 is only 275 km up. That is about 0.07% of the 384,400 km to the Moon, and only about
          4.3% of Earth's 6,371 km radius above the surface. It is circling Earth, nowhere near the Moon.
        </p>
      </section>

      <section className="panel">
        <div className="section-head">
          <h2>Flight 16 timeline</h2>
          <p className="muted">
            Milestone status as of {fmtTime(now, tz, true)}. Planned times come from SpaceX's Flight 16
            timeline.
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
        Public live tracker for sharing. Orbit shown is {estimated ? "modeled" : "from CelesTrak"} until
        Space-Track publishes Ship 43. Your local zone is {localTimeZone()}.
      </footer>
    </div>
  );
}
