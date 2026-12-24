import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type WheelEvent,
} from "react";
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

type Anchor = "start" | "middle" | "end";
type LabelSize = { w: number; asc: number; desc: number };
type LabelBox = {
  key: string;
  x: number;
  y: number;
  anchor: Anchor;
  left: number;
  right: number;
  top: number;
  bottom: number;
};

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
  const shipLabelRef = useRef<SVGTextElement | null>(null);
  const obsLabelRef = useRef<SVGTextElement | null>(null);
  const starbaseLabelRef = useRef<SVGTextElement | null>(null);
  // Bumped after layout so labels are re-placed once their rendered size is known.
  const [measureTick, setMeasureTick] = useState(0);
  const [mapPx, setMapPx] = useState(0);
  // Label sizes in unzoomed map units (their normal size on the full world map).
  const [labelSizes, setLabelSizes] = useState<Record<string, LabelSize>>({});
  useLayoutEffect(() => {
    setMeasureTick((n) => n + 1);
    const el = svgRef.current;
    if (!el) return;
    const update = () => setMapPx(el.getBoundingClientRect().width);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Map units per unzoomed map unit: 1 on the full world map, smaller when zoomed in.
  // Multiplying label font sizes and offsets by it keeps labels at their normal on-screen
  // size, and at their normal on-screen distance from their marker, at any zoom.
  const k = view.w / VIEW_W;
  const phone = mapPx > 0 && window.matchMedia("(max-width: 640px)").matches;

  useLayoutEffect(() => {
    const next: Record<string, LabelSize> = {};
    for (const [key, el] of [
      ["ship", shipLabelRef.current],
      ["obs", obsLabelRef.current],
      ["base", starbaseLabelRef.current],
    ] as const) {
      if (!el) continue;
      try {
        const len = el.getComputedTextLength();
        const bb = el.getBBox();
        if (len > 0 && bb.height > 0) {
          // Normalise to the unzoomed size; asc/desc are fractions of the box height.
          next[key] = { w: len / k, asc: (bb.height * 0.8) / k, desc: (bb.height * 0.25) / k };
        }
      } catch {
        // Not rendered yet.
      }
    }
    const keys = new Set([...Object.keys(next), ...Object.keys(labelSizes)]);
    let changed = false;
    for (const key of keys) {
      const a = next[key];
      const b = labelSizes[key];
      if (!a || !b || Math.abs(a.w - b.w) > 0.05 || Math.abs(a.asc - b.asc) > 0.05) changed = true;
    }
    if (changed) setLabelSizes(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [k, mapPx, measureTick, phone, estimated, observerLabel, labelSizes]);

  // Normal font size in map units (phones enlarge all map text through CSS), scaled by the zoom.
  const baseFont = (key: string) => (phone ? 28 : key === "ship" ? 15 : 13);
  const labelStyle = (key: string) => ({ fontSize: baseFont(key) * k + "px" });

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

  const shipLabelText = estimated ? "Starship (modeled)" : "Starship";
  const shipAnchor: "start" | "end" = sx > 820 ? "end" : "start";

  // Lay out the three labels at their normal on-screen size, fully inside the visible map.
  // When zoomed or panned, a label that would overlap an earlier one is moved so both stay readable.
  const layoutLabels = (): Record<string, { x: number; y: number }> => {
    const m = view.w * 0.008;
    const gap = 3 * k;
    const vx0 = view.x + m;
    const vx1 = view.x + view.w - m;
    const vy0 = view.y + m;
    const vy1 = view.y + view.h - m;
    const bx = px(STARBASE.lon);
    const by = py(STARBASE.lat);
    const specs: { key: string; text: string; x: number; y: number; anchor: Anchor }[] = [
      {
        key: "ship",
        text: shipLabelText,
        x: sx + (shipAnchor === "end" ? -12 : 12) * k,
        y: sy - 12 * k,
        anchor: shipAnchor,
      },
      { key: "base", text: "Starbase Pad 2", x: bx + 9 * k, y: by + 14 * k, anchor: "start" },
      {
        key: "obs",
        text: observerLabel,
        x: ox + (obsLabel.x - ox) * k,
        y: oy + (obsLabel.y - oy) * k,
        anchor: obsLabel.anchor,
      },
    ];
    const make = (s: (typeof specs)[number], x: number, y: number): LabelBox => {
      const size = labelSizes[s.key] ?? {
        w: s.text.length * baseFont(s.key) * 0.6,
        asc: baseFont(s.key) * 0.95,
        desc: baseFont(s.key) * 0.3,
      };
      const w = size.w * k;
      const left = s.anchor === "start" ? x : s.anchor === "end" ? x - w : x - w / 2;
      return {
        key: s.key,
        x,
        y,
        anchor: s.anchor,
        left,
        right: left + w,
        top: y - size.asc * k,
        bottom: y + size.desc * k,
      };
    };
    const clampBox = (b: LabelBox): LabelBox => {
      const w = b.right - b.left;
      const maxLeft = Math.max(vx0, vx1 - w);
      const nl = Math.min(Math.max(b.left, vx0), maxLeft);
      const h = b.bottom - b.top;
      const maxTop = Math.max(vy0, vy1 - h);
      const nt = Math.min(Math.max(b.top, vy0), maxTop);
      const dx = nl - b.left;
      const dy = nt - b.top;
      return { ...b, x: b.x + dx, y: b.y + dy, left: b.left + dx, right: b.right + dx, top: b.top + dy, bottom: b.bottom + dy };
    };
    const hits = (a: LabelBox, b: LabelBox) =>
      a.left < b.right + gap && a.right + gap > b.left && a.top < b.bottom + gap && a.bottom + gap > b.top;
    const placed: LabelBox[] = [];
    for (const s of specs) {
      let b = clampBox(make(s, s.x, s.y));
      if (zoomed && placed.some((p) => hits(b, p))) {
        const cands: LabelBox[] = [];
        for (const p of placed) {
          // Below or above the other label, keeping this label's horizontal position.
          cands.push(make(s, b.x, p.bottom + gap + (b.y - b.top)));
          cands.push(make(s, b.x, p.top - gap - (b.bottom - b.y)));
          // To the right or left of the other label, keeping this label's baseline.
          const w = b.right - b.left;
          const anchorShift = b.x - b.left;
          cands.push(make(s, p.right + gap + anchorShift, b.y));
          cands.push(make(s, p.left - gap - w + anchorShift, b.y));
        }
        let best: LabelBox | null = null;
        let bestScore = Infinity;
        for (const c of cands) {
          const cc = clampBox(c);
          // Only accept a candidate that was not pushed back by the map edge.
          const moved = Math.abs(cc.left - c.left) > 0.01 || Math.abs(cc.top - c.top) > 0.01;
          if (moved) continue;
          if (placed.some((p) => hits(cc, p))) continue;
          const score = Math.hypot(cc.left - b.left, cc.top - b.top);
          if (score < bestScore) {
            bestScore = score;
            best = cc;
          }
        }
        if (best) b = best;
      }
      placed.push(b);
    }
    // Markers are drawn in map units, so they grow on screen as the map zooms, while the labels
    // keep their normal on-screen size and offset. When zoomed, move the ship label so it sits
    // just outside the drawn edge of its own marker and clear of the other markers.
    if (zoomed) {
      const si = placed.findIndex((p) => p.key === "ship");
      const shipBox = placed[si];
      // Drawn edges in map units: ship halo pulses out to r=18; observer dot r=5 plus half its
      // 1.5 stroke; Starbase diamond reaches 4*sqrt(2) from its centre.
      const markers = [
        { x: sx, y: sy, r: 18 },
        { x: ox, y: oy, r: 5.75 },
        { x: bx, y: by, r: 4 * Math.SQRT2 },
      ];
      // Candidates are placed exactly gap outside a marker; allow for floating-point rounding.
      const eps = 1e-6;
      const hitsMarker = (b: LabelBox) =>
        markers.some((mk) => {
          const nx = Math.min(Math.max(mk.x, b.left), b.right);
          const ny = Math.min(Math.max(mk.y, b.top), b.bottom);
          return Math.hypot(nx - mk.x, ny - mk.y) < mk.r + gap - eps;
        });
      const others = placed.filter((_, i) => i !== si);
      if (hitsMarker(shipBox)) {
        const s = specs[si];
        const w = shipBox.right - shipBox.left;
        const h = shipBox.bottom - shipBox.top;
        const baseOff = shipBox.y - shipBox.top;
        const anchorShift = shipBox.x - shipBox.left;
        const put = (left: number, top: number) => make(s, left + anchorShift, top + baseOff);
        const R = 18 + gap;
        const cands: LabelBox[] = [];
        // Beside the marker on the right or left, level with the marker's centre or kept at the
        // label's current height; above or below it, centred or kept at its current position.
        for (const left of [sx + R, sx - R - w]) {
          cands.push(put(left, sy - h / 2));
          cands.push(put(left, shipBox.top));
        }
        for (const top of [sy - R - h, sy + R]) {
          cands.push(put(sx - w / 2, top));
          cands.push(put(shipBox.left, top));
        }
        // Diagonally off the marker's corners.
        const dg = R / Math.SQRT2;
        for (const sxn of [1, -1]) {
          for (const syn of [1, -1]) {
            const left = sxn > 0 ? sx + dg : sx - dg - w;
            const top = syn > 0 ? sy + dg : sy - dg - h;
            cands.push(put(left, top));
          }
        }
        // Just outside any other marker the label runs into.
        for (const mk of markers.slice(1)) {
          const rm = mk.r + gap;
          cands.push(put(mk.x + rm, shipBox.top));
          cands.push(put(mk.x - rm - w, shipBox.top));
          cands.push(put(shipBox.left, mk.y - rm - h));
          cands.push(put(shipBox.left, mk.y + rm));
        }
        let best: LabelBox | null = null;
        let bestScore = Infinity;
        for (const cnd of cands) {
          const cc = clampBox(cnd);
          // Only accept a candidate that fits inside the map without being pushed back.
          if (Math.abs(cc.left - cnd.left) > 0.01 || Math.abs(cc.top - cnd.top) > 0.01) continue;
          if (hitsMarker(cc)) continue;
          if (others.some((p) => hits(cc, p))) continue;
          // Prefer the spot nearest to where the label would normally sit beside the ship.
          const score = Math.hypot(cc.left - shipBox.left, cc.top - shipBox.top);
          if (score < bestScore) {
            bestScore = score;
            best = cc;
          }
        }
        if (best) placed[si] = best;
      }
    }
    const out: Record<string, { x: number; y: number }> = {};
    for (const p of placed) out[p.key] = { x: p.x, y: p.y };
    return out;
  };
  const labelPos = layoutLabels();
  const shipPos = labelPos.ship;
  const obsPos = labelPos.obs;
  const sbPos = labelPos.base;
  // The ship label is clamped to the map edge, so when the ship itself is off the visible
  // (zoomed or panned) map the label would sit at the edge with no marker beside it. Hide it
  // until any part of the ship marker (its halo, which pulses out to r=18) is back in view.
  const shipHaloR = 18;
  const shipOnMap =
    sx + shipHaloR >= view.x &&
    sx - shipHaloR <= view.x + view.w &&
    sy + shipHaloR >= view.y &&
    sy - shipHaloR <= view.y + view.h;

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
        <text ref={starbaseLabelRef} className="map-label" style={labelStyle("base")} x={sbPos.x} y={sbPos.y} fill="#ffffff" fontSize={13} fontWeight={600}>
          Starbase Pad 2
        </text>
        <circle cx={px(observer.lon)} cy={py(observer.lat)} r={5} fill="#9be7c4" stroke="#071426" strokeWidth={1.5} />
        <text
          ref={obsLabelRef}
          className="map-label"
          style={labelStyle("obs")}
          x={obsPos.x}
          y={obsPos.y}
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
          ref={shipLabelRef}
          className="map-label"
          style={labelStyle("ship")}
          visibility={shipOnMap ? undefined : "hidden"}
          aria-hidden={shipOnMap ? undefined : true}
          x={shipPos.x}
          y={shipPos.y}
          fill="#ffffff"
          fontSize={15}
          fontWeight={700}
          textAnchor={shipAnchor}
        >
          {shipLabelText}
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
