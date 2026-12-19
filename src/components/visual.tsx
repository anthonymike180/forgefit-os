/**
 * Small chart + identity primitives for the framed-sheet UI.
 * Charts are hand-drawn SVG from real query results (no chart library):
 * pale bars, the strongest period in lime with a dark value pill —
 * the device from the reference dashboards, kept honest with a scale.
 */

export type BarDatum = {
  label: string;
  value: number;
  display: string;
};

function compactAxis(value: number, kind: "money" | "count"): string {
  if (value === 0) return "0";
  if (kind === "money") {
    if (value >= 1_000_000) return `₦${(value / 1_000_000).toFixed(value % 1_000_000 === 0 ? 0 : 1)}m`;
    if (value >= 1000) return `₦${Math.round(value / 1000)}k`;
    return `₦${Math.round(value)}`;
  }
  return String(value);
}

export function BarChart({
  data,
  kind = "money",
  height = 220,
}: {
  data: BarDatum[];
  kind?: "money" | "count";
  height?: number;
}) {
  const width = 720;
  const padL = 52;
  const padR = 12;
  const padT = 34;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;
  const max = Math.max(...data.map((d) => d.value), 0);
  // Round axis steps (0 / step / 2*step / ...) so tick labels stay honest.
  const rawStep = max === 0 ? 1 : max / 4;
  const mag = 10 ** Math.floor(Math.log10(rawStep));
  const norm = rawStep / mag;
  const mult = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  const step = mult * mag;
  const niceMax = max === 0 ? step * 4 : step * 4;
  const ticks = [0, 1, 2, 3, 4].map((i) => step * i);
  const slot = plotW / Math.max(data.length, 1);
  const barW = Math.min(44, slot * 0.55);
  const maxIndex = data.reduce((best, d, i) => (d.value > data[best].value ? i : best), 0);

  return (
    <div className="relative">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        aria-label={`Bar chart. Highest value ${data[maxIndex]?.display ?? "0"} in ${data[maxIndex]?.label ?? ""}.`}
      >
        {ticks.map((t, i) => {
          const y = padT + plotH - (t / niceMax) * plotH;
          return (
            <g key={i}>
              <line x1={padL} x2={width - padR} y1={y} y2={y} stroke="#E9F0E8" strokeWidth="1" />
              <text x={padL - 8} y={y + 4} textAnchor="end" fontSize="12" fill="#68766A" style={{ fontFamily: "var(--font-geist-mono), monospace" }}>
                {compactAxis(Math.round(t), kind)}
              </text>
            </g>
          );
        })}
        <line
          x1={padL}
          x2={width - padR}
          y1={padT + plotH}
          y2={padT + plotH}
          stroke="#C9D6C8"
          strokeWidth="2"
        />
        {data.map((d, i) => {
          const barH = max === 0 ? 0 : (d.value / niceMax) * plotH;
          const x = padL + slot * i + (slot - barW) / 2;
          const y = padT + plotH - barH;
          const isMax = i === maxIndex && d.value > 0;
          return (
            <g key={`${d.label}-${i}`}>
              <title>{`${d.label}: ${d.display}`}</title>
              <rect
                x={x}
                y={y}
                width={barW}
                height={Math.max(barH, d.value > 0 ? 3 : 0)}
                rx="3"
                ry="3"
                className="chart-bar"
                style={{
                  animationDelay: `${i * 60}ms`,
                  fill: isMax ? "var(--lime-accent)" : "#DCE8DA",
                }}
              />
              <text
                x={x + barW / 2}
                y={padT + plotH + 20}
                textAnchor="middle"
                fontSize="12"
                fill={isMax ? "#14532D" : "#68766A"}
                style={{ fontFamily: "var(--font-geist-mono), monospace" }}
                fontWeight={isMax ? 600 : 400}
              >
                {d.label}
              </text>
            </g>
          );
        })}
      </svg>
      {data[maxIndex] && data[maxIndex].value > 0 ? (
        <div
          className="pointer-events-none absolute -translate-x-1/2 rounded-full bg-neutral-900 px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap text-white"
          style={{
            left: `${Math.min(
              Math.max(((padL + slot * maxIndex + slot / 2) / width) * 100, 12),
              86,
            )}%`,
            top: `${((padT + plotH - (data[maxIndex].value / niceMax) * plotH) / height) * 100 - 14}%`,
          }}
        >
          {data[maxIndex].display}
        </div>
      ) : null}
    </div>
  );
}

export function Sparkline({
  values,
  width = 100,
  height = 28,
}: {
  values: number[];
  width?: number;
  height?: number;
}) {
  if (values.length < 2) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }
  const max = Math.max(...values);
  const min = Math.min(...values);
  const range = max - min || 1;
  const stepX = width / (values.length - 1);
  const pts = values.map((v, i) => {
    const x = i * stepX;
    const y = height - 3 - ((v - min) / range) * (height - 6);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `0,${height} ${pts.join(" ")} ${width},${height}`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="inline-block" aria-hidden="true">
      <polygon points={area} fill="#16A34A" opacity="0.12" />
      <polyline points={pts.join(" ")} fill="none" style={{ stroke: "var(--chart-1)" }} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

const TINTS = [
  { bg: "#DFF3E3", fg: "#14532D" },
  { bg: "#DCEAFE", fg: "#1E3A5F" },
  { bg: "#FFE8D6", fg: "#6B3A14" },
  { bg: "#D7F0EE", fg: "#0F4C4C" },
  { bg: "#FFDFE8", fg: "#6B1F38" },
  { bg: "#FFF3C4", fg: "#66500A" },
];

export function AvatarInitials({
  name,
  size = "md",
}: {
  name: string;
  size?: "sm" | "md" | "lg";
}) {
  const initials = name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join("");
  const seed = [...name].reduce((s, ch) => s + ch.charCodeAt(0), 0);
  const tint = TINTS[seed % TINTS.length];
  const cls = size === "lg" ? "size-12 text-base" : size === "sm" ? "size-7 text-[11px]" : "size-9 text-xs";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold ${cls}`}
      style={{ backgroundColor: tint.bg, color: tint.fg }}
    >
      {initials || "?"}
    </span>
  );
}
