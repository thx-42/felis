import type { SafeItemKind, SafeView } from "@felis/shared";
import { useTranslation } from "react-i18next";
import type { IconName } from "../kit/icon.tsx";

/** What each kind looks like in a list. */
export const kindIcons: Record<SafeItemKind, IconName> = {
  login: "lock",
  passkey: "lock",
  secret: "code",
  card: "rect",
};

/** Personal, the workspace's own shared vault, or a named shared one. */
export function useSafeName() {
  const { t } = useTranslation("safe");
  return (safe: Pick<SafeView, "kind" | "name">) =>
    safe.kind === "personal"
      ? t("safes.personal")
      : (safe.name ?? t("safes.workspace"));
}
