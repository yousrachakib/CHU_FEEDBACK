import { Star } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { Status } from "@/lib/api";
import { t } from "@/lib/i18n";
import { STATUS_VARIANT, statusLabel } from "@/lib/labels";
import { cn } from "@/lib/utils";

export function Stars({ rating, className }: { rating: number | null; className?: string }) {
  if (!rating) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <span className={cn("inline-flex items-center gap-0.5", className)} aria-label={t("common.stars", { n: rating })} title={`${rating}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} className={cn("size-3.5", i <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground/30")} />
      ))}
    </span>
  );
}

export function StatusBadge({ status }: { status: Status }) {
  return (
    <Badge variant={STATUS_VARIANT[status]} size="sm">
      {statusLabel(status)}
    </Badge>
  );
}

export function ErrorText({ error }: { error: unknown }) {
  if (!error) return null;
  return <p className="text-destructive text-sm">{error instanceof Error ? error.message : t("common.error")}</p>;
}
