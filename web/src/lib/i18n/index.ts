import { useSyncExternalStore } from "react";
import { ar } from "./ar";
import { en } from "./en";
import { fr } from "./fr";

export type Lang = "fr" | "en" | "ar";
export type Key = keyof typeof fr;

export const LANGS: { value: Lang; label: string; locale: string; dir: "ltr" | "rtl" }[] = [
  { value: "fr", label: "Français", locale: "fr-FR", dir: "ltr" },
  { value: "en", label: "English", locale: "en-GB", dir: "ltr" },

  { value: "ar", label: "العربية", locale: "ar-MA", dir: "rtl" },
];

const DICTS: Record<Lang, Record<Key, string>> = { fr, en, ar };
const STORAGE_KEY = "avis-lang";
const listeners = new Set<() => void>();

export function getLang(): Lang {
  const v = typeof localStorage === "undefined" ? null : localStorage.getItem(STORAGE_KEY);
  return v === "en" || v === "ar" ? v : "fr";
}

const meta = (lang: Lang) => LANGS.find((l) => l.value === lang)!;
export const locale = () => meta(getLang()).locale;
export const isRtl = () => meta(getLang()).dir === "rtl";

export function applyLang(lang: Lang) {
  const root = document.documentElement;
  root.lang = lang;
  root.dir = meta(lang).dir;
  document.title = DICTS[lang]["app.title"];
}

export function hasSavedLang(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return false;
  }
}

export function browserLang(): Lang {
  for (const tag of navigator.languages ?? [navigator.language]) {
    const two = tag.slice(0, 2).toLowerCase();
    if (two === "ar" || two === "en" || two === "fr") return two;
  }
  return "fr";
}

export function setLang(lang: Lang) {
  localStorage.setItem(STORAGE_KEY, lang);
  applyLang(lang);
  for (const l of listeners) l();
}

export function useLang(): Lang {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    getLang,
  );
}

export function t(key: Key, vars?: Record<string, string | number>): string {
  let s = DICTS[getLang()][key] ?? fr[key] ?? key;
  if (vars) {

    const wrap = getLang() === "ar" ? (v: string) => `\u2068${v}\u2069` : (v: string) => v;
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, wrap(String(v)));
  }
  return s;
}

export function tDynamic(key: string, fallback: string): string {
  return key in fr ? t(key as Key) : fallback;
}
