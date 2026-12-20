import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

/** The first letters of a name, for the round avatar. */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  return words
    .slice(0, 2)
    .map((word) => word.charAt(0).toLocaleUpperCase())
    .join("");
}

/** A round avatar with the card's initials. */
export function Avatar({
  name,
  size = "md",
}: {
  name: string;
  size?: "md" | "lg";
}) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-flex flex-none items-center justify-center rounded-full bg-raised font-semibold text-ink-2",
        size === "lg" ? "size-16 text-2xl" : "size-9 text-sm",
      )}
    >
      {initials(name)}
    </span>
  );
}

/** The orange « À vérifier » chip of provisional cards. */
export function VerifyChip() {
  const { t } = useTranslation("people");
  return <span className="chip text-warn">{t("verify")}</span>;
}
