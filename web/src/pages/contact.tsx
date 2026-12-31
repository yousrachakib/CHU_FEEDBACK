import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, ExternalLink, FlaskConical, Lock, Siren, Star } from "lucide-react";
import { type FormEvent, useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { ErrorText } from "@/components/review-bits";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { browserLang, hasSavedLang, LANGS, type Lang, setLang, t, useLang } from "@/lib/i18n";
import { useForcedLight } from "@/lib/theme";
import { cn } from "@/lib/utils";

interface ContactInfo {
  mode: "off" | "test" | "live";
  googleReviewUrl: string | null;
  retentionDays: number;
}

const EMPTY = { message: "", name: "", phone: "", email: "", consent: false, website: "" };

function useArrivalLanguage() {
  const [params, setParams] = useSearchParams();
  useEffect(() => {

    if (arrivalDone) return;
    arrivalDone = true;
    const asked = params.get("lang");
    if (asked === "fr" || asked === "en" || asked === "ar") {
      setLang(asked);

      const rest = new URLSearchParams(params);
      rest.delete("lang");
      setParams(rest, { replace: true });
    } else if (!hasSavedLang()) setLang(browserLang());

  }, []);
}
let arrivalDone = false;

export function LanguageBar() {
  const lang = useLang();
  return (
    <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted p-1" role="radiogroup" aria-label="Langue · Language · اللغة">
      {LANGS.map((l) => (
        <button
          key={l.value}
          type="button"
          role="radio"
          lang={l.value}
          dir={l.dir}
          aria-checked={lang === l.value}
          onClick={() => setLang(l.value as Lang)}
          className={cn(
            "h-10 rounded-lg px-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-primary",
            l.value === "ar" && "contact-ar text-base",
            lang === l.value ? "bg-card font-semibold text-foreground shadow-xs" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {l.label}
        </button>
      ))}
    </div>
  );
}

export function ContactPage() {
  useForcedLight();
  useArrivalLanguage();
  const info = useQuery({ queryKey: ["public-contact"], queryFn: () => api.get<ContactInfo>("/api/public/contact"), staleTime: Infinity });
  const [form, setForm] = useState(EMPTY);
  const send = useMutation({
    mutationFn: () =>
      api.post("/api/public/contact", {
        message: form.message,
        consent: form.consent,
        website: form.website,
        ...(form.name.trim() ? { name: form.name } : {}),
        ...(form.phone.trim() ? { phone: form.phone } : {}),
        ...(form.email.trim() ? { email: form.email } : {}),
      }),
  });

  function submit(e: FormEvent) {
    e.preventDefault();
    send.mutate();
  }

  const mode = info.data?.mode;

  return (
    <div className="contact-page min-h-dvh bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex w-full max-w-2xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-6">
          <img src="/wordmark.png" alt="UM6P Hospitals" className="h-8 w-auto self-start dark:brightness-0 dark:invert sm:self-auto" />
          <LanguageBar />
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl space-y-6 px-4 py-8 sm:px-6">
        {mode === "test" && (
          <p className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-amber-900 text-sm dark:text-amber-200">
            <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
            {t("contact.testBanner")}
          </p>
        )}

        <div className="space-y-2">
          <h1 className="font-serif text-3xl tracking-tight">{t("contact.title")}</h1>
          <p className="text-muted-foreground">{t("contact.intro")}</p>
        </div>

        {mode === "off" && <p className="rounded-xl border bg-card p-6 text-muted-foreground">{t("contact.off")}</p>}

        {(mode === "test" || mode === "live") && (
          <>

            <section className="flex flex-col gap-4 rounded-xl border bg-card p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
              <div className="flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-amber-500/10 text-amber-500">
                  <Star className="size-5 fill-current" aria-hidden />
                </span>
                <div>
                  <h2 className="font-semibold">{t("contact.googleTitle")}</h2>
                  <p className="text-muted-foreground text-sm">{t("contact.googleText")}</p>
                </div>
              </div>
              {info.data?.googleReviewUrl ? (
                <Button variant="outline" className="shrink-0" nativeButton={false} render={<a href={info.data.googleReviewUrl} target="_blank" rel="noopener noreferrer" />}>
                  {t("contact.googleButton")} <ExternalLink />
                </Button>
              ) : (
                <span className="shrink-0 self-start rounded-full border px-3 py-1 text-muted-foreground text-sm sm:self-auto">{t("contact.googleSoon")}</span>
              )}
            </section>

            <section className="space-y-5 rounded-xl border bg-card p-5 shadow-xs">
              <div className="flex gap-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                  <Lock className="size-5" aria-hidden />
                </span>
                <div>
                  <h2 className="font-semibold">{t("contact.privateTitle")}</h2>
                  <p className="text-muted-foreground text-sm">{t("contact.privateText")}</p>
                </div>
              </div>

              {send.isSuccess ? (
                <div className="space-y-3 rounded-lg bg-primary/5 p-4" role="status">
                  <p className="flex items-center gap-2 font-medium text-primary">
                    <CheckCircle2 className="size-5" aria-hidden /> {t("contact.sentTitle")}
                  </p>
                  <p className="text-sm">{t("contact.sentText")}</p>
                  <Button
                    variant="outline"
                    onClick={() => {
                      setForm(EMPTY);
                      send.reset();
                    }}
                  >
                    {t("contact.another")}
                  </Button>
                </div>
              ) : (
                <form onSubmit={submit} className="space-y-4">
                  <p className="flex items-start gap-2 text-sm">
                    <Siren className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden />
                    {t("contact.urgent")}
                  </p>
                  <div className="space-y-1.5">
                    <Label htmlFor="c-message">{t("contact.message")}</Label>
                    <Textarea
                      id="c-message"
                      required
                      rows={5}
                      maxLength={2000}
                      dir="auto"
                      placeholder={t("contact.messagePlaceholder")}
                      value={form.message}
                      onChange={(e) => setForm({ ...form, message: e.target.value })}
                    />
                    <p className="text-muted-foreground text-xs">{t("contact.noMedical")}</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="c-name">{t("contact.name")}</Label>
                      <Input id="c-name" autoComplete="name" maxLength={120} dir="auto" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="c-phone">{t("contact.phone")}</Label>
                      <Input id="c-phone" type="tel" autoComplete="tel" maxLength={40} dir="ltr" pattern="[0-9 +().\-]*" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="c-email">{t("contact.email")}</Label>
                      <Input id="c-email" type="email" autoComplete="email" maxLength={200} dir="ltr" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
                    </div>
                  </div>
                  <p className="-mt-2 text-muted-foreground text-xs">{t("contact.contactHint")}</p>

                  <div className="hidden" aria-hidden="true">
                    <label>
                      Website
                      <input tabIndex={-1} autoComplete="off" value={form.website} onChange={(e) => setForm({ ...form, website: e.target.value })} />
                    </label>
                  </div>

                  <label htmlFor="c-consent" className="flex items-start gap-3 rounded-lg border bg-muted/40 p-3 text-sm">
                    <Checkbox id="c-consent" checked={form.consent} onCheckedChange={(v) => setForm({ ...form, consent: v === true })} className="mt-0.5" />
                    <span>{t("contact.consent", { n: info.data?.retentionDays ?? 90 })}</span>
                  </label>

                  <ErrorText error={send.error} />
                  <Button type="submit" size="lg" className="w-full sm:w-auto" disabled={!form.message.trim() || !form.consent || send.isPending}>
                    {send.isPending ? t("common.wait") : t("contact.send")}
                  </Button>
                </form>
              )}
            </section>
          </>
        )}
      </main>
    </div>
  );
}
