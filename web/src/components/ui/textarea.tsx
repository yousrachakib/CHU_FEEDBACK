import { cn } from "@/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

const textareaVariants = cva(
  `
    w-full bg-field border border-input text-foreground shadow-xs shadow-black/5 transition-[color,box-shadow]
    placeholder:text-muted-foreground/80 outline-none
    focus-visible:border-primary focus-visible:bg-primary/5 focus-visible:ring-[3px] focus-visible:ring-ring/30
    disabled:cursor-not-allowed disabled:opacity-60 [&[readonly]]:bg-muted/80 [&[readonly]]:cursor-not-allowed
    aria-invalid:border-destructive aria-invalid:border-destructive/60 aria-invalid:ring-destructive/10 aria-invalid:bg-destructive/5 dark:aria-invalid:border-destructive dark:aria-invalid:ring-destructive/20
  `,
  {
    variants: {
      surface: {
        default: "",
        clinical: "bg-primary/[0.025] shadow-none",
      },
      variant: {
        sm: "px-2.5 py-2.5 text-xs rounded-md",
        md: "px-3 py-3 text-sm rounded-lg",
        lg: "px-4 py-4 text-sm rounded-lg",
      },
    },
    defaultVariants: {
      variant: "md",
      surface: "default",
    },
  },
);

function Textarea({
  className,
  variant,
  surface,
  ...props
}: React.ComponentProps<"textarea"> & VariantProps<typeof textareaVariants>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(textareaVariants({ variant, surface }), className)}
      {...props}
    />
  );
}

export { Textarea, textareaVariants };
