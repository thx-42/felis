import {
  type Locale,
  localeFlags,
  localeNames,
  locales,
  toLocale,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Select } from "../ui/select.tsx";
import { currentLocale, setLocale } from "./i18n.ts";

/**
 * Picks the interface language: a flag and the language's own name, one tap away.
 * A native select keeps it keyboard- and screen-reader-friendly however many languages exist.
 */
export function LanguageSwitch({ className }: { className?: string }) {
  const { t } = useTranslation("common");
  const [locale, setChoice] = useState<Locale>(currentLocale);

  function choose(value: string) {
    const next = toLocale(value);
    setChoice(next);
    void setLocale(next);
  }

  return (
    <Select
      label={t("language")}
      value={locale}
      options={locales.map((option) => ({
        id: option,
        label: `${localeFlags[option]} ${localeNames[option]}`,
      }))}
      onChange={choose}
      className={cn("w-auto text-sm", className)}
    />
  );
}
