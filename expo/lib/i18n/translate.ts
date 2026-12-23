// Pure translation helpers (no react-native imports) so they can be tested with `bun test`.
import { en } from "./en";
import { fr, type Key } from "./fr";

export type { Key };
export type Language = "fr" | "en";
export type LanguageChoice = Language | "system";

/** Every language the interface is written in. Add a language by adding its file and one line here. */
export const dictionaries: Record<Language, Record<Key, string>> = { fr, en };
export const languageNames: Record<Language, string> = { fr: "Français", en: "English" };

type PluralKey = Key extends infer K ? (K extends `${infer Base}_other` ? Base : never) : never;
type Vars = Record<string, string | number>;

const fill = (text: string, vars?: Vars) => (vars ? text.replace(/\{(\w+)\}/g, (_, name) => String(vars[name] ?? "")) : text);

/** The interface language for a choice: the phone's language when it is one Lectoria speaks, French otherwise. */
export function resolveLanguage(choice: LanguageChoice, deviceLocale: string | undefined): Language {
  if (choice !== "system") return choice;
  const code = deviceLocale?.slice(0, 2).toLowerCase();
  return code && code in dictionaries ? (code as Language) : "fr";
}

export function translator(language: Language) {
  const dict = dictionaries[language];
  const t = (key: Key, vars?: Vars) => fill(dict[key] ?? fr[key], vars);
  /** Counted text: French treats 0 and 1 as singular, English only 1. */
  const tn = (key: PluralKey, n: number, vars?: Vars) => {
    const one = language === "fr" ? n < 2 : n === 1;
    return t(`${key}_${one ? "one" : "other"}` as Key, { n, ...vars });
  };
  const ago = (since: number, now = Date.now()) => {
    const minutes = Math.max(1, Math.round((now - since) / 60000));
    if (minutes < 60) return t("ago.minutes", { n: minutes });
    const hours = Math.round(minutes / 60);
    if (hours < 24) return t("ago.hours", { n: hours });
    const days = Math.round(hours / 24);
    return days === 1 ? t("ago.yesterday") : t("ago.days", { n: days });
  };
  const duration = (minutes: number) => {
    const h = Math.floor(minutes / 60);
    const m = Math.round(minutes % 60);
    if (h === 0) return `${m} min`;
    return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
  };
  return { t, tn, ago, duration, language, locale: language === "fr" ? "fr-FR" : "en-GB" };
}

export type Translator = ReturnType<typeof translator>;
