import { useEffect, useMemo, useRef, useState, type PointerEvent, type WheelEvent } from "react";
import {
  PERIOD,
  STARBASE,
  T0,
  px,
  py,
  trackPath,
  type LL,
  type PositionFn,
} from "../mission";
import { WORLD } from "../worldPath";

type Props = {
  tNow: number;
  at: PositionFn;
  badge: string;
  estimated: boolean;
  observer: LL;
  observerLabel: string;
};

const VIEW_W = 1000;
const VIEW_H = 500;

export function GroundTrack({ tNow, at, estimated, badge, observer, observerLabel }: Props) {
  const ship = at(tNow);
  const trackMinute = Math.floor(tNow / 60000);
  const trackT = trackMinute * 60000;
  const past = useMemo(
    () => trackPath(Math.max(T0, trackT - PERIOD * 1000), trackT, at),
    [trackT, at],
  );
  const next = useMemo(
    () => trackPath(trackT, trackT + PERIOD * 1000, at),
    [trackT, at],
  );
  const sx = px(ship.lon);
  const sy = py(ship.lat);

  // Keep the observer label clear of the ship marker and its label.
  const ox = px(observer.lon);
  const oy = py(observer.lat);
  const nearShip = Math.hypot(ox - sx, oy - sy) < 110;
  const obsLabel: { x: number; y: number; anchor: "start" | "end" } = nearShip
    ? ox > 500
      ? { x: ox - 9, y: oy + 20, anchor: "end" }
      : { x: ox + 9, y: oy + 20, anchor: "start" }
    : ox < 160
      ? { x: ox + 9, y: oy - 9, anchor: "start" }
      : { x: ox - 9, y: oy - 9, anchor: "end" };

  const [view, setView] = useState({ x: 0, y: 0, w: VIEW_W, h: VIEW_H });
  const drag = useRef<{ x: number; y: number; vx: number; vy: number } | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const clampView = (x: number, y: number, w: number) => {
    const nw = Math.min(VIEW_W, Math.max(220, w));
    const nh = nw * (VIEW_H / VIEW_W);
    const nx = Math.min(VIEW_W - nw, Math.max(0, x));
    const ny = Math.min(VIEW_H - nh, Math.max(0, y));
    return { x: nx, y: ny, w: nw, h: nh };
  };

  const zoomAt = (factor: number, cx = view.x + view.w / 2, cy = view.y + view.h / 2) => {
    const nw = view.w * factor;
    const nh = view.h * factor;
    setView(clampView(cx - (cx - view.x) * (nw / view.w), cy - (cy - view.y) * (nh / view.h), nw));
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    (e.currentTarget as SVGSVGElement).setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, vx: view.x, vy: view.y };
  };
  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    if (!drag.current || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const dx = ((e.clientX - drag.current.x) / rect.width) * view.w;
    const dy = ((e.clientY - drag.current.y) / rect.height) * view.h;
    setView(clampView(drag.current.vx - dx, drag.current.vy - dy, view.w));
  };
  const onPointerUp = () => {
    drag.current = null;
  };
  const onWheel = (e: WheelEvent<SVGSVGElement>) => {
    e.preventDefault();
    if (!svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const cx = view.x + ((e.clientX - rect.left) / rect.width) * view.w;
    const cy = view.y + ((e.clientY - rect.top) / rect.height) * view.h;
    zoomAt(e.deltaY > 0 ? 1.12 : 0.88, cx, cy);
  };

  useEffect(() => {
    const el = svgRef.current;
    if (!el) return;
    const prevent = (ev: Event) => ev.preventDefault();
    el.addEventListener("wheel", prevent, { passive: false });
    return () => el.removeEventListener("wheel", prevent);
  }, []);

  const gridLons = [-150, -120, -90, -60, -30, 0, 30, 60, 90, 120, 150];
  const gridLats = [-60, -30, 0, 30, 60];
  const zoomed = view.w < VIEW_W - 1;

  return (
    <div className="map-shell">
      <div className="map-toolbar">
        <p className={"orbit-badge " + (estimated ? "warn" : "live")}>{badge}</p>
        <div className="map-controls" role="group" aria-label="Map zoom">
          <button type="button" onClick={() => zoomAt(0.8)} aria-label="Zoom in">
            +
          </button>
          <button type="button" onClick={() => zoomAt(1.25)} aria-label="Zoom out">
            −
          </button>
          <button type="button" onClick={() => setView({ x: 0, y: 0, w: VIEW_W, h: VIEW_H })}>
            Reset
          </button>
        </div>
      </div>
      <svg
        ref={svgRef}
        className="ground-map"
        viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
        role="img"
        aria-label="Estimated Starship ground track"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
      >
        <rect x={0} y={0} width={1000} height={500} fill="#071426" />
        {gridLons.map((l) => (
          <line key={"x" + l} x1={px(l)} x2={px(l)} y1={0} y2={500} stroke="#1d3354" strokeWidth={0.7} />
        ))}
        {gridLats.map((l) => (
          <line
            key={"y" + l}
            y1={py(l)}
            y2={py(l)}
            x1={0}
            x2={1000}
            stroke={l === 0 ? "#2f4d78" : "#1d3354"}
            strokeWidth={l === 0 ? 1.1 : 0.7}
          />
        ))}
        <line y1={py(30.5)} y2={py(30.5)} x1={0} x2={1000} stroke="#3b5b8a" strokeWidth={0.8} strokeDasharray="3 5" />
        <line y1={py(-30.5)} y2={py(-30.5)} x1={0} x2={1000} stroke="#3b5b8a" strokeWidth={0.8} strokeDasharray="3 5" />
        <text className="map-label" x={6} y={py(30.5) - 4} fill="#7f9cc4" fontSize={11}>
          30.5°N limit
        </text>
        <text className="map-label" x={6} y={py(-30.5) + 13} fill="#7f9cc4" fontSize={11}>
          30.5°S limit
        </text>
        <path d={WORLD} fill="#23453a" stroke="#6fa287" strokeWidth={0.6} />
        <path d={next} fill="none" stroke="#4fd1e0" strokeWidth={2} strokeDasharray="6 5" opacity={0.9} />
        <path d={past} fill="none" stroke="#f2c14e" strokeWidth={2.6} />
        <rect
          x={px(STARBASE.lon) - 4}
          y={py(STARBASE.lat) - 4}
          width={8}
          height={8}
          fill="#ffffff"
          transform={"rotate(45 " + px(STARBASE.lon) + " " + py(STARBASE.lat) + ")"}
        />
        <text className="map-label" x={px(STARBASE.lon) + 9} y={py(STARBASE.lat) + 14} fill="#ffffff" fontSize={13} fontWeight={600}>
          Starbase Pad 2
        </text>
        <circle cx={px(observer.lon)} cy={py(observer.lat)} r={5} fill="#9be7c4" stroke="#071426" strokeWidth={1.5} />
        <text
          className="map-label"
          x={obsLabel.x}
          y={obsLabel.y}
          fill="#9be7c4"
          fontSize={13}
          fontWeight={600}
          textAnchor={obsLabel.anchor}
        >
          {observerLabel}
        </text>
        <circle cx={sx} cy={sy} r={14} fill="#f2c14e" opacity={0.22}>
          <animate attributeName="r" values="9;18;9" dur="2s" repeatCount="indefinite" />
        </circle>
        <circle cx={sx} cy={sy} r={6.5} fill="#ff7a45" stroke="#ffffff" strokeWidth={2} />
        <text
          className="map-label"
          x={sx + (sx > 820 ? -12 : 12)}
          y={sy - 12}
          fill="#ffffff"
          fontSize={15}
          fontWeight={700}
          textAnchor={sx > 820 ? "end" : "start"}
        >
          {estimated ? "Starship (modeled)" : "Starship"}
        </text>
      </svg>
      <p className="map-hint">
        Drag to pan, scroll or use +/− to zoom{zoomed ? " · Reset returns to the full world" : ""}. Gold is the last
        orbit, cyan dashes are the next orbit.
      </p>
    </div>
  );
}

export function TrackLegend({ estimated }: { estimated: boolean }) {
  return (
    <div className="legend">
      <span>
        <i className="swatch past" /> Last orbit (past track)
      </span>
      <span>
        <i className="swatch next" /> Next orbit (upcoming track)
      </span>
      <span>
        <i className="dot ship" />{" "}
        {estimated ? "Modeled position now (estimated)" : "Ship now"}
      </span>
      <span>
        <i className="pin" /> Starbase Pad 2
      </span>
    </div>
  );
}
