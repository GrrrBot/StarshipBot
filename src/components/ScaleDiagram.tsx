export type ScaleMode = "true" | "leo" | "ladder";

export function ScaleDiagram({ mode, shipName = "Starship" }: { mode: ScaleMode; shipName?: string }) {
  const ink = "#e6eefb";
  const muted = "#9fb4d1";
  const ocean = "#1f4f8f";
  const moonC = "#b9bcc4";
  const shipC = "#ff7a45";
  const issC = "#4fd1e0";
  const geoC = "#f2c14e";
  const bg = "#071426";

  if (mode === "true") {
    // 1 px = 500 km. Earth radius 12.7 px, LEO orbit 13.3 px, Moon radius 3.5 px, gap 768.8 px.
    const k = 1 / 500;
    const pk = 0.00083247;
    const ex = 40,
      cy = 150;
    const mx = ex + 384400 * k;
    return (
      <div>
      <div className="diagram-scroll">
        <svg viewBox="0 0 900 250" className="diagram diagram-wide" role="img" aria-label="Earth and Moon at true scale">
          <rect width={900} height={250} fill={bg} />
          <circle cx={ex} cy={cy} r={6371 * k} fill={ocean} />
          <circle cx={ex} cy={cy} r={(6371 + 275) * k} fill="none" stroke={shipC} strokeWidth={0.8} />
          <circle cx={ex + (6371 + 275) * k} cy={cy} r={2.2} fill={shipC} />
          <circle cx={mx} cy={cy} r={1737 * k} fill={moonC} />
          <line x1={ex + 20} y1={cy} x2={mx - 8} y2={cy} stroke={muted} strokeWidth={0.7} strokeDasharray="4 4" />
          <text x={(ex + mx) / 2} y={cy - 8} fill={muted} fontSize={13} textAnchor="middle">
            384,400 km average distance
          </text>
          <line x1={ex} y1={cy - 16} x2={ex + 150} y2={50} stroke={shipC} strokeWidth={0.8} />
          <text x={ex + 154} y={46} fill={ink} fontSize={14} fontWeight={700}>
            Earth, 12,742 km wide
          </text>
          <text x={ex + 154} y={64} fill={shipC} fontSize={13}>
            {shipName} orbit, just 275 km up: the thin orange ring
          </text>
          <text x={mx} y={cy + 28} fill={ink} fontSize={13} textAnchor="middle">
            Moon
          </text>
          <text x={mx} y={cy + 44} fill={muted} fontSize={12} textAnchor="middle">
            3,474 km wide
          </text>
          <text x={450} y={228} fill={ink} fontSize={14} textAnchor="middle">
            At true scale, {shipName}'s orbit is indistinguishable from Earth's edge.
          </text>
        </svg>
        <svg viewBox="0 0 360 190" className="diagram diagram-phone" role="img" aria-label="Earth and Moon at true scale">
          <rect width={360} height={190} fill={bg} />
          <circle cx={18} cy={108} r={6371 * pk} fill={ocean} />
          <circle cx={18} cy={108} r={(6371 + 275) * pk} fill="none" stroke={shipC} strokeWidth={0.8} />
          <circle cx={18 + (6371 + 275) * pk} cy={108} r={2} fill={shipC} />
          <circle cx={18 + 384400 * pk} cy={108} r={1737 * pk} fill={moonC} />
          <line x1={32} y1={108} x2={18 + 384400 * pk - 5} y2={108} stroke={muted} strokeWidth={0.7} strokeDasharray="4 4" />
          <text x={180} y={100} fill={muted} fontSize={13} textAnchor="middle">
            384,400 km average distance
          </text>
          <line x1={20} y1={98} x2={62} y2={52} stroke={shipC} strokeWidth={0.8} />
          <text x={66} y={44} fill={ink} fontSize={14} fontWeight={700}>
            Earth, 12,742 km wide
          </text>
          <text x={66} y={62} fill={shipC} fontSize={13}>
            {shipName} orbit, 275 km up: thin orange ring
          </text>
          <text x={18 + 384400 * pk} y={136} fill={ink} fontSize={13} textAnchor="middle">
            Moon
          </text>
          <text x={348} y={152} fill={muted} fontSize={12} textAnchor="end">
            3,474 km wide
          </text>
          <text x={180} y={178} fill={ink} fontSize={12.5} textAnchor="middle">
            At true scale, {shipName}'s orbit blends into Earth's edge.
          </text>
        </svg>
      </div>
      <ul className="diagram-notes">
        <li>Earth, 12,742 km wide. {shipName}'s 275 km orbit is the thin orange ring.</li>
        <li>Moon, 3,474 km wide, 384,400 km away on average.</li>
        <li>At true scale, {shipName}'s orbit is indistinguishable from Earth's edge.</li>
      </ul>
      </div>
    );
  }

  if (mode === "leo") {
    const surf = 330;
    const alt = (km: number, dx: number) => {
      const R = (6371 + km) * 0.5;
      return surf + 6371 * 0.5 - Math.sqrt(R * R - dx * dx);
    };
    const shipY = alt(275, 110);
    const issY = alt(420, -110);
    const pAlt = (km: number, dx: number) => {
      const R = (6371 + km) * 0.5;
      return 250 + 6371 * 0.5 - Math.sqrt(R * R - dx * dx);
    };
    return (
      <div>
      <div className="diagram-scroll">
        <svg viewBox="0 0 900 380" className="diagram diagram-wide" role="img" aria-label="Low Earth orbit close-up">
          <rect width={900} height={380} fill={bg} />
          <circle cx={450} cy={surf + 6371 * 0.5} r={6371 * 0.5} fill={ocean} />
          <text x={450} y={362} fill="#dbe7f7" fontSize={14} textAnchor="middle">
            Earth's surface (curve drawn to scale)
          </text>
          <circle
            cx={450}
            cy={surf + 6371 * 0.5}
            r={(6371 + 275) * 0.5}
            fill="none"
            stroke={shipC}
            strokeWidth={1.5}
            strokeDasharray="8 6"
          />
          <rect x={547} y={shipY - 5} width={26} height={10} rx={3} fill={shipC} stroke="#fff" strokeWidth={1} />
          <text x={584} y={shipY - 12} fill={shipC} fontSize={14} fontWeight={700}>
            {shipName} · 275 km
          </text>
          <circle
            cx={450}
            cy={surf + 6371 * 0.5}
            r={(6371 + 420) * 0.5}
            fill="none"
            stroke={issC}
            strokeWidth={1.5}
            strokeDasharray="8 6"
          />
          <rect x={335} y={issY - 4} width={10} height={8} fill={issC} />
          <line x1={325} x2={355} y1={issY} y2={issY} stroke={issC} strokeWidth={2} />
          <text x={362} y={issY - 9} fill={issC} fontSize={14} fontWeight={700}>
            ISS · about 420 km
          </text>
          <circle
            cx={450}
            cy={surf + 6371 * 0.5}
            r={(6371 + 100) * 0.5}
            fill="none"
            stroke={muted}
            strokeWidth={0.8}
            strokeDasharray="2 5"
          />
          <text x={12} y={268} fill={muted} fontSize={12}>
            Kármán line, 100 km (edge of space)
          </text>
          <text x={18} y={326} fill="#dbe7f7" fontSize={12}>
            Airliners cruise near 11 km
          </text>
        </svg>
        <svg viewBox="0 0 360 290" className="diagram diagram-phone" role="img" aria-label="Low Earth orbit close-up">
          <rect width={360} height={290} fill={bg} />
          <circle cx={180} cy={250 + 6371 * 0.5} r={6371 * 0.5} fill={ocean} />
          <text x={180} y={280} fill="#dbe7f7" fontSize={13} textAnchor="middle">
            Earth's surface (curve drawn to scale)
          </text>
          <circle cx={180} cy={250 + 6371 * 0.5} r={(6371 + 275) * 0.5} fill="none" stroke={shipC} strokeWidth={1.5} strokeDasharray="8 6" />
          <rect x={236} y={pAlt(275, 60) - 5} width={24} height={10} rx={3} fill={shipC} stroke="#fff" strokeWidth={1} />
          <text x={230} y={pAlt(275, 60) + 5} fill={shipC} fontSize={14} fontWeight={700} textAnchor="end">
            {shipName} · 275 km
          </text>
          <circle cx={180} cy={250 + 6371 * 0.5} r={(6371 + 420) * 0.5} fill="none" stroke={issC} strokeWidth={1.5} strokeDasharray="8 6" />
          <rect x={104} y={pAlt(420, -72) - 4} width={10} height={8} fill={issC} />
          <line x1={94} x2={124} y1={pAlt(420, -72)} y2={pAlt(420, -72)} stroke={issC} strokeWidth={2} />
          <text x={92} y={pAlt(420, -72) - 10} fill={issC} fontSize={14} fontWeight={700} textAnchor="start">
            ISS · about 420 km
          </text>
          <circle cx={180} cy={250 + 6371 * 0.5} r={(6371 + 100) * 0.5} fill="none" stroke={muted} strokeWidth={0.8} strokeDasharray="2 5" />
          <text x={10} y={pAlt(100, -170) - 6} fill={muted} fontSize={12.5}>
            Kármán line, 100 km
          </text>
          <text x={10} y={243} fill="#dbe7f7" fontSize={12.5}>
            Airliners cruise near 11 km
          </text>
        </svg>
      </div>
      <ul className="diagram-notes">
        <li>{shipName} flies about 145 km below the ISS, roughly 25 times higher than an airliner.</li>
        <li>{shipName} · 275 km. ISS · about 420 km. Kármán line · 100 km. Airliners · about 11 km.</li>
      </ul>
      </div>
    );
  }

  const rows = [
    { name: shipName, km: 275, color: shipC },
    { name: "ISS", km: 420, color: issC },
    { name: "Geostationary orbit", km: 35786, color: geoC },
    { name: "Moon", km: 384400, color: moonC },
  ];
  const x0 = 190,
    x1 = 820;
  const lx = (km: number) => x0 + ((Math.log10(km) - 2) / (Math.log10(400000) - 2)) * (x1 - x0);
  return (
    <div>
    <div className="diagram-scroll">
      <svg viewBox="0 0 900 270" className="diagram diagram-wide" role="img" aria-label="Orbit ladder on a logarithmic scale">
        <rect width={900} height={270} fill={bg} />
        <line x1={x0} x2={x0} y1={30} y2={225} stroke={ocean} strokeWidth={6} />
        <text x={x0} y={20} fill={muted} fontSize={12} textAnchor="middle">
          Earth's surface
        </text>
        {[100, 1000, 10000, 100000].map((v) => (
          <g key={v}>
            <line x1={lx(v)} x2={lx(v)} y1={30} y2={225} stroke="#1d3354" strokeWidth={0.8} />
            <text x={lx(v)} y={242} fill={muted} fontSize={11} textAnchor="middle">
              {v.toLocaleString("en-US")} km
            </text>
          </g>
        ))}
        {rows.map((r, i) => {
          const y = 55 + i * 45;
          return (
            <g key={r.name}>
              <text x={x0 - 14} y={y + 5} fill={ink} fontSize={13} textAnchor="end">
                {r.name}
              </text>
              <line x1={x0} x2={lx(r.km)} y1={y} y2={y} stroke={r.color} strokeWidth={2} opacity={0.7} />
              <circle cx={lx(r.km)} cy={y} r={6} fill={r.color} />
              <text x={lx(r.km) + 11} y={y + 5} fill={r.color} fontSize={12} fontWeight={600}>
                {r.km.toLocaleString("en-US")} km
              </text>
            </g>
          );
        })}
        <text x={450} y={262} fill={muted} fontSize={12} textAnchor="middle">
          Log scale: each gridline is 10× farther out. Moon shown by its distance from Earth's surface.
        </text>
      </svg>
      <svg viewBox="0 0 360 236" className="diagram diagram-phone" role="img" aria-label="Orbit ladder on a logarithmic scale">
        <rect width={360} height={236} fill={bg} />
        <line x1={112} x2={112} y1={26} y2={196} stroke={ocean} strokeWidth={5} />
        <text x={112} y={17} fill={muted} fontSize={12} textAnchor="middle">
          Earth's surface
        </text>
        {[100, 1000, 10000, 100000].map((v) => {
          const x = 112 + ((Math.log10(v) - 2) / (Math.log10(400000) - 2)) * 200;
          return (
            <g key={v}>
              <line x1={x} x2={x} y1={26} y2={196} stroke="#1d3354" strokeWidth={0.8} />
              <text x={x} y={212} fill={muted} fontSize={11} textAnchor="middle">
                {v >= 1000 ? v / 1000 + "k" : v} km
              </text>
            </g>
          );
        })}
        {rows.map((r, i) => {
          const y = 48 + i * 40;
          const x = 112 + ((Math.log10(r.km) - 2) / (Math.log10(400000) - 2)) * 200;
          const short = r.name === "Geostationary orbit" ? "Geostationary" : r.name;
          return (
            <g key={r.name}>
              <text x={104} y={y - 6} fill={ink} fontSize={12.5} textAnchor="end">
                {short}
              </text>
              <line x1={112} x2={x} y1={y} y2={y} stroke={r.color} strokeWidth={2} opacity={0.7} />
              <circle cx={x} cy={y} r={5} fill={r.color} />
              <text
                x={r.km > 100000 ? x + 4 : x + 9}
                y={r.km > 100000 ? y - 10 : y + 4}
                fill={r.color}
                fontSize={12}
                fontWeight={600}
                textAnchor={r.km > 100000 ? "end" : "start"}
              >
                {r.km.toLocaleString("en-US")} km
              </text>
            </g>
          );
        })}
        <text x={180} y={230} fill={muted} fontSize={11.5} textAnchor="middle">
          Log scale: each gridline is 10× farther out
        </text>
      </svg>
    </div>
    <ul className="diagram-notes">
      <li>{shipName} · 275 km. ISS · 420 km.</li>
      <li>Geostationary orbit · 35,786 km. Moon · 384,400 km from Earth's surface.</li>
      <li>Log scale: each gridline is 10× farther out.</li>
    </ul>
    </div>
  );
}
