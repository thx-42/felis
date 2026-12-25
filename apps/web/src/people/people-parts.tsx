import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";

/** The first letters of a name, for the round avatar. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return words
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase())
    .join("");
}

/** The orange « À vérifier » chip of provisional cards. */
export function VerifyChip() {
  const { t } = useTranslation("people");
  return <Pill tone="ask">{t("verify")}</Pill>;
}
