import { cn } from "@/lib/utils";
import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";

const inputVariants = cva(
  `
    flex w-full bg-field border border-input transition-[color,box-shadow] text-foreground placeholder:text-muted-foreground/80 outline-none
    focus-visible:border-primary  focus-visible:bg-primary/5
    disabled:cursor-not-allowed disabled:opacity-60
    [&[readonly]]:bg-muted/80 [&[readonly]]:cursor-not-allowed
    aria-invalid:border-destructive/60 aria-invalid:ring-destructive/10 dark:aria-invalid:border-destructive dark:aria-invalid:ring-destructive/20 aria-invalid:bg-destructive/5
  `,
  {
    variants: {
      variant: {
        lg: "h-10 px-3.5 text-sm rounded-lg",
        md: "h-10 px-3 text-sm rounded-lg",
        sm: "h-8 px-2.5 text-xs rounded-md",
      },
    },
    defaultVariants: { variant: "lg" },
  },
);

function Input({ className, type, variant, ...props }: React.ComponentProps<"input"> & VariantProps<typeof inputVariants>) {
  return <input data-slot="input" type={type} className={cn(inputVariants({ variant }), className)} {...props} />;
}

export { Input, inputVariants };
