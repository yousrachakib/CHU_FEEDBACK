import { Toaster as Sonner } from "sonner";
import { isRtl } from "@/lib/i18n";
import { useTheme } from "@/lib/theme";

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const theme = useTheme();
  return (
    <Sonner
      theme={theme}
      position={isRtl() ? "bottom-left" : "bottom-right"}
      dir={isRtl() ? "rtl" : "ltr"}
      className="group toaster [&_[data-type=error]>[data-icon]]:text-destructive [&_[data-type=error]_[data-title]]:text-destructive [&_[data-type=info]_[data-title]]:text-info [&_[data-type=success]>[data-icon]]:text-success [&_[data-type=success]_[data-title]]:text-success"
      toastOptions={{
        classNames: {
          toast:
            "group toast pointer-events-none group-[.toaster]:bg-background group-[.toaster]:text-foreground! group-[.toaster]:border-border group-[.toaster]:shadow-lg",
          description: "group-[.toast]:text-muted-foreground",
          actionButton: "pointer-events-auto group-[.toast]:rounded-md! group-[.toast]:bg-primary group-[.toast]:text-primary-foreground",
          cancelButton: "pointer-events-auto group-[.toast]:rounded-md! group-[.toast]:bg-secondary group-[.toast]:text-secondary-foreground!",
          closeButton: "pointer-events-auto",
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
