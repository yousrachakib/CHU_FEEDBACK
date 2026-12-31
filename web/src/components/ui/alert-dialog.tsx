import { t } from "@/lib/i18n";
import { AlertDialog as AlertDialogPrimitive } from "@base-ui/react/alert-dialog";
import { X } from "lucide-react";
import type * as React from "react";
import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { buttonVariants } from "./button";

function AlertDialog({
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Root>) {
  return <AlertDialogPrimitive.Root data-slot="alert-dialog" {...props} />;
}

function AlertDialogTrigger(
  props: React.ComponentProps<typeof AlertDialogPrimitive.Trigger>,
) {
  const [isHydrated, setIsHydrated] = useState(false);
  useEffect(() => setIsHydrated(true), []);
  return (
    <AlertDialogPrimitive.Trigger
      data-slot="alert-dialog-trigger"
      {...props}
      disabled={props.disabled || !isHydrated}
      aria-busy={!isHydrated || undefined}
    />
  );
}

function AlertDialogBackdrop({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Backdrop>) {
  return (
    <AlertDialogPrimitive.Backdrop
      data-slot="alert-dialog-backdrop"
      className={cn(
        "fixed inset-0 z-50 bg-black/30 transition-all duration-150 [backdrop-filter:blur(4px)] data-[ending-style]:opacity-0 data-[starting-style]:opacity-0",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogPortal(
  props: React.ComponentProps<typeof AlertDialogPrimitive.Portal>,
) {
  return (
    <AlertDialogPrimitive.Portal data-slot="alert-dialog-portal" {...props} />
  );
}

function AlertDialogPopup({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Popup>) {
  return (
    <AlertDialogPrimitive.Popup
      data-slot="alert-dialog-popup"
      className={cn(
        "fixed top-[50%] left-[50%] z-50 flex max-h-[90dvh] w-[calc(100%-2rem)] max-w-lg translate-x-[-50%] translate-y-[-50%] flex-col overflow-hidden rounded-xl bg-card text-card-foreground shadow-xl transition-all duration-150 data-[ending-style]:scale-95 data-[starting-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:opacity-0",

        "[&>form]:flex [&>form]:min-h-0 [&>form]:flex-col",

        "[&>form>div:first-child:not([data-slot]):has(p)]:px-6 [&>form>div:first-child:not([data-slot]):has(p)]:pt-4",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogContent({
  className,
  children,
  showDismissButton = true,
  showBackdrop = true,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Popup> & {

  showDismissButton?: boolean;
  showBackdrop?: boolean;
}) {
  return (
    <AlertDialogPortal>
      {showBackdrop && <AlertDialogBackdrop />}
      <AlertDialogPopup className={className} {...props}>
        {children}
        {showDismissButton && (
          <AlertDialogPrimitive.Close
            data-slot="alert-dialog-dismiss"
            className="absolute end-3.5 top-3.5 flex size-8 items-center justify-center rounded-md text-primary-foreground/85 transition-colors hover:bg-primary-foreground/15 hover:text-primary-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-primary-foreground/60"
          >
            <X className="size-4" aria-hidden="true" />
            <span className="sr-only">{t("common.close")}</span>
          </AlertDialogPrimitive.Close>
        )}
      </AlertDialogPopup>
    </AlertDialogPortal>
  );
}

const AlertDialogHeader = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot="alert-dialog-header"
    className={cn(

      "flex shrink-0 flex-col space-y-1.5 bg-primary py-5 pe-14 ps-6 text-start text-primary-foreground",
      "[&_.text-foreground]:text-primary-foreground [&_.text-muted-foreground]:text-primary-foreground/75 [&_[data-slot=alert-dialog-description]]:text-primary-foreground/80 [&_[data-slot=alert-dialog-title]]:text-primary-foreground",
      className,
    )}
    {...props}
  />
);

const AlertDialogBody = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot="alert-dialog-body"
    className={cn(
      "flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5 empty:hidden",

      "[&_:is(input,textarea):not([aria-invalid=true])]:focus-visible:bg-field",
      className,
    )}
    {...props}
  />
);

const AlertDialogFooter = ({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) => (
  <div
    data-slot="alert-dialog-footer"
    className={cn(
      "flex shrink-0 flex-col-reverse gap-2 border-t px-6 py-4 sm:flex-row sm:justify-end",
      className,
    )}
    {...props}
  />
);

function AlertDialogTitle({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
  return (
    <AlertDialogPrimitive.Title
      data-slot="alert-dialog-title"
      className={cn(
        "flex items-center gap-2.5 font-semibold text-lg leading-snug",
        className,
      )}
      {...props}
    />
  );
}

function AlertDialogDescription({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
  return (
    <AlertDialogPrimitive.Description
      data-slot="alert-dialog-description"
      className={cn("text-muted-foreground text-sm", className)}
      {...props}
    />
  );
}

function AlertDialogAction({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Close>) {
  return (
    <AlertDialogPrimitive.Close
      data-slot="alert-dialog-action"
      className={cn(!props.render && buttonVariants(), className)}
      {...props}
    />
  );
}

function AlertDialogClose({
  className,
  ...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Close>) {
  return (
    <AlertDialogPrimitive.Close
      data-slot="alert-dialog-close"
      className={cn(
        !props.render && buttonVariants({ variant: "outline" }),
        className,
      )}
      {...props}
    />
  );
}

export {
  AlertDialog,
  AlertDialogTrigger,
  AlertDialogPortal,
  AlertDialogBackdrop,
  AlertDialogBody,
  AlertDialogContent,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogAction,
  AlertDialogClose,
  AlertDialogHeader,
  AlertDialogFooter,
};
