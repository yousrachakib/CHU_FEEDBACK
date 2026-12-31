import { cn } from "@/lib/utils";
import type * as React from "react";

const CHEVRON =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2371717a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")";

function NativeSelect({
  className,
  style,
  ...props
}: React.ComponentProps<"select">) {
  return (
    <select
      data-slot="native-select"
      className={cn(
        "h-10 min-w-0 cursor-pointer appearance-none truncate rounded-lg border border-input bg-field py-0 pe-9 ps-3 text-foreground text-sm outline-none transition-colors",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20",
        "dark:bg-input/30 dark:hover:bg-input/50",

        "bg-[position:right_0.75rem_center] rtl:bg-[position:left_0.75rem_center]",
        className,
      )}
      style={{
        backgroundImage: CHEVRON,
        backgroundRepeat: "no-repeat",
        backgroundSize: "1rem",
        ...style,
      }}
      {...props}
    />
  );
}

export { NativeSelect };
