import { Languages } from "lucide-react";
import { NativeSelect } from "@/components/ui/native-select";
import { LANGS, type Lang, setLang, t, useLang } from "@/lib/i18n";
import { cn } from "@/lib/utils";

export function LanguageSwitch({ className }: { className?: string }) {
  const lang = useLang();
  return (
    <div className={cn("flex items-center gap-1.5", className)}>
      <Languages className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <div className="grid flex-1 grid-cols-3 gap-0.5 rounded-lg bg-muted p-0.5" role="radiogroup" aria-label={t("lang.label")}>
        {LANGS.map((l) => (
          <button
            key={l.value}
            type="button"
            role="radio"
            lang={l.value}
            dir={l.dir}
            aria-checked={lang === l.value}
            onClick={() => setLang(l.value)}
            className={cn(
              "h-7 rounded-md px-1.5 text-xs transition-colors",
              lang === l.value ? "bg-card font-medium text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {l.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function LanguageSelect({ className }: { className?: string }) {
  const lang = useLang();
  return (
    <label className={cn("relative flex min-w-0 items-center", className)}>
      <Languages className="pointer-events-none absolute start-2.5 size-3.5 text-muted-foreground" aria-hidden />
      <NativeSelect
        aria-label={t("lang.label")}
        value={lang}
        onChange={(e) => setLang(e.target.value as Lang)}
        className="h-8 w-full border-transparent bg-muted ps-8 text-xs hover:bg-accent dark:bg-muted"
      >
        {LANGS.map((l) => (
          <option key={l.value} value={l.value} lang={l.value}>
            {l.label}
          </option>
        ))}
      </NativeSelect>
    </label>
  );
}
