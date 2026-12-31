import { useEffect, useRef, useState } from "react";
import { isRtl, type Key, locale, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export interface MonthPoint {
  month: string;
  received: number;
  published: number;
}

const SERIES = [
  { key: "received" as const, label: "reports.received" as Key, fill: "fill-[#257de0] dark:fill-[#338ced] print:fill-[#257de0]", swatch: "bg-[#257de0] dark:bg-[#338ced]" },
  { key: "published" as const, label: "reports.published" as Key, fill: "fill-[#00b894] dark:fill-[#00a888] print:fill-[#00b894]", swatch: "bg-[#00b894] dark:bg-[#00a888]" },
];

export const monthLabel = (m: string, long = false) =>
  new Intl.DateTimeFormat(locale(), long ? { month: "long", year: "numeric" } : { month: "short", year: "2-digit" }).format(new Date(`${m}-01T12:00:00`));

function niceMax(v: number): number {
  if (v <= 4) return 4;
  const step = Math.ceil(v / 4);
  return step * 4;
}

function columnPath(x: number, y: number, w: number, h: number): string {
  if (h <= 0) return "";
  const r = Math.min(4, h, w / 2);
  return `M${x},${y + h} V${y + r} Q${x},${y} ${x + r},${y} H${x + w - r} Q${x + w},${y} ${x + w},${y + r} V${y + h} Z`;
}

export function MonthlyChart({ data }: { data: MonthPoint[] }) {
  const [hover, setHover] = useState<number | null>(null);

  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(720);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, Math.round(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = 240;
  const pad = { top: 12, right: 8, bottom: 28, left: 32 };
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;
  const max = niceMax(Math.max(1, ...data.map((d) => Math.max(d.received, d.published))));
  const ticks = [0, 1, 2, 3, 4].map((i) => (max / 4) * i);
  const band = plotW / Math.max(1, data.length);
  const barW = Math.min(24, (band - 16) / 2);
  const y = (v: number) => pad.top + plotH - (v / max) * plotH;

  const labelEvery = Math.max(1, Math.ceil(44 / band));

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-4 text-sm">
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-2">
            <span className={cn("size-2.5 rounded-sm", s.swatch)} />
            {t(s.label)}
          </span>
        ))}
      </div>
      <div ref={box} className="relative" dir="ltr">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={t("reports.chartAria")}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.left} x2={W - pad.right} y1={y(t)} y2={y(t)} className={t === 0 ? "stroke-border" : "stroke-border/60"} strokeDasharray={t === 0 ? undefined : "2 4"} />
              <text x={pad.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                {Number.isInteger(t) ? t : ""}
              </text>
            </g>
          ))}
          {data.map((d, i) => {
            const cx = pad.left + band * i + band / 2;
            return (
              <g key={d.month}>
                {hover === i && <rect x={cx - band / 2 + 2} y={pad.top} width={band - 4} height={plotH} rx={6} className="fill-muted/70" />}
                {SERIES.map((s, j) => {
                  const v = d[s.key];
                  const x = cx - barW - 1 + j * (barW + 2);
                  return <path key={s.key} d={columnPath(x, y(v), barW, y(0) - y(v))} className={s.fill} />;
                })}
                {i % labelEvery === 0 && (
                  <text x={cx} y={H - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                    {monthLabel(d.month)}
                  </text>
                )}

                <rect
                  x={cx - band / 2}
                  y={pad.top}
                  width={band}
                  height={plotH}
                  fill="transparent"
                  tabIndex={0}
                  aria-label={t("reports.monthAria", { month: monthLabel(d.month, true), received: d.received, published: d.published })}
                  onMouseEnter={() => setHover(i)}
                  onMouseLeave={() => setHover(null)}
                  onFocus={() => setHover(i)}
                  onBlur={() => setHover(null)}
                  className="outline-none print:hidden"
                />
              </g>
            );
          })}
        </svg>
        {hover !== null && data[hover] && (
          <div
            dir={isRtl() ? "rtl" : "ltr"}
            className="pointer-events-none absolute top-0 z-10 min-w-44 -translate-x-1/2 rounded-lg border bg-popover px-3 py-2 text-sm shadow-lg"
            style={{ left: `${Math.min(Math.max(((pad.left + band * hover + band / 2) / W) * 100, 25), 75)}%` }}
          >
            <p className="mb-1 font-medium capitalize">{monthLabel(data[hover].month, true)}</p>
            {SERIES.map((s) => (
              <p key={s.key} className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <span className={cn("size-2 rounded-sm", s.swatch)} />
                  {t(s.label)}
                </span>
                <span className="font-medium tabular-nums">{data[hover][s.key]}</span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
