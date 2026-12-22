import { type Locale, toLocale } from "@felis/shared";
import de from "../i18n/locales/de/showcase.json" with { type: "json" };
import en from "../i18n/locales/en/showcase.json" with { type: "json" };
import es from "../i18n/locales/es/showcase.json" with { type: "json" };
import fr from "../i18n/locales/fr/showcase.json" with { type: "json" };
import ja from "../i18n/locales/ja/showcase.json" with { type: "json" };
import zh from "../i18n/locales/zh/showcase.json" with { type: "json" };

export type ShowcaseCopy = typeof fr;

const copies: Record<Locale, ShowcaseCopy> = { fr, en, es, de, ja, zh };

/** The language the framing site asked for, passed in the address and stored before startup. */
export function showcaseLocale(): Locale {
  const asked = new URLSearchParams(location.search).get("lang");
  return toLocale(asked ?? localStorage.getItem("felis.locale"));
}

/** The demo content in the language the framing site asked for. */
export function showcaseCopy(): ShowcaseCopy {
  return copies[showcaseLocale()];
}
