import { cn } from "@/lib/utils";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { Skeleton } from "./ui/skeleton";

export const KPI_TONES = {
  primary: "bg-primary/10 text-primary",
  emerald: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  sky: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  violet: "bg-violet-500/10 text-violet-600 dark:text-violet-400",
  amber: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  rose: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  neutral: "bg-muted text-muted-foreground",
} as const;

export type KpiTone = keyof typeof KPI_TONES;

const KPI_ACCENTS: Record<KpiTone, { bar: string }> = {
  primary: { bar: "bg-primary" },
  emerald: { bar: "bg-emerald-500" },
  sky: { bar: "bg-sky-500" },
  violet: { bar: "bg-violet-500" },
  amber: { bar: "bg-amber-500" },
  rose: { bar: "bg-rose-500" },
  neutral: { bar: "bg-muted-foreground/40" },
};

const STATUS_ACCENT: Record<KpiStatus, KpiTone> = {
  danger: "rose",
  warning: "amber",
  success: "emerald",
};
export type KpiStatus = "danger" | "warning" | "success";

const STATUS = {
  danger: {
    card: "border-destructive/30",
    value: "text-destructive",
    icon: KPI_TONES.rose,
  },
  warning: {
    card: "border-amber-400/50 dark:border-amber-700/60",
    value: "text-amber-600 dark:text-amber-400",
    icon: KPI_TONES.amber,
  },
  success: {
    card: "",
    value: "text-emerald-600 dark:text-emerald-400",
    icon: KPI_TONES.emerald,
  },
} as const;

export function KpiCard({
  label,
  value,
  icon: Icon,
  tone = "primary",
  status,
  unit,
  badge,
  footer,
  loading = false,
  size = "default",
  render,
  testId,
  iconClassName,
  accent = false,
  className,
  children,
}: {
  label: ReactNode;
  value: ReactNode;
  icon?: React.ElementType;
  tone?: KpiTone;
  status?: KpiStatus | null;

  unit?: ReactNode;

  badge?: ReactNode;

  footer?: ReactNode;
  loading?: boolean;

  size?: "default" | "sm";

  render?: ReactElement<{ className?: string; children?: ReactNode }>;
  testId?: string;

  iconClassName?: string;

  accent?: boolean;
  className?: string;

  children?: ReactNode;
}) {
  const sm = size === "sm";
  const s = status ? STATUS[status] : null;
  const hue = KPI_ACCENTS[status ? STATUS_ACCENT[status] : tone];

  const body = loading ? (
    <>
      <div className="flex items-start justify-between gap-3">
        <Skeleton className="h-4 w-24" />
        {Icon && (
          <Skeleton className={cn("rounded-lg", sm ? "size-8" : "size-10")} />
        )}
      </div>
      <Skeleton className={cn(sm ? "h-6 w-16" : "h-8 w-28")} />
      {!sm && <Skeleton className="h-3 w-32" />}
    </>
  ) : (
    <>
      {accent && (
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-x-0 top-0 h-0.5",
            hue.bar,
          )}
        />
      )}
      <div className="relative flex items-start justify-between gap-3">
        <span
          className={cn(
            "line-clamp-2 min-w-0 font-medium text-muted-foreground leading-snug",
            sm ? "text-xs" : "text-sm",
          )}
        >
          {label}
        </span>
        {Icon && (
          <span
            aria-hidden
            className={cn(
              "grid shrink-0 place-items-center rounded-lg transition-transform duration-300 ease-out group-hover/kpi:-rotate-6 group-hover/kpi:scale-105 motion-reduce:transition-none",
              sm ? "size-8" : "size-10",
              iconClassName ?? s?.icon ?? KPI_TONES[tone],
            )}
          >
            <Icon className={sm ? "size-4" : "size-5"} />
          </span>
        )}
      </div>
      <div className="relative flex min-w-0 flex-wrap items-baseline gap-x-1.5 gap-y-1">
        <span
          data-slot="kpi-value"
          className={cn(
            "min-w-0 truncate font-semibold tabular-nums leading-none tracking-tight",
            sm ? "text-xl" : "text-2xl sm:text-[1.75rem]",
            s?.value,
          )}
        >
          {value}
        </span>
        {unit && <span className="text-muted-foreground text-sm">{unit}</span>}
        {badge && <span className="self-center">{badge}</span>}
      </div>
      {footer && (
        <div className="relative flex min-w-0 flex-wrap items-center gap-1.5 text-muted-foreground text-xs leading-snug">
          {footer}
        </div>
      )}
      {children}
    </>
  );

  const classes = cn(
    "group/kpi relative isolate flex min-w-0 flex-col overflow-hidden rounded-2xl border bg-card",
    sm ? "gap-2 p-3.5" : "gap-3 p-5",
    s?.card,
    render &&
      "transition-[border-color,box-shadow] hover:border-primary/40 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-primary motion-reduce:transition-none",
    className,
  );

  if (render) {
    return cloneElement(render, {
      className: cn(classes, render.props.className),
      children: body,
      ...(testId ? { "data-testid": testId } : {}),
    } as Record<string, unknown>);
  }

  return (
    <div data-slot="kpi-card" data-testid={testId} className={classes}>
      {body}
    </div>
  );
}
