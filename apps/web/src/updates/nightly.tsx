import { channelOf } from "@felis/shared";
import { useTranslation } from "react-i18next";

/** The version these pages were built from; none when run from the sources. */
const built = import.meta.env.VITE_FELIS_VERSION as string | undefined;

/** Whether these pages come from a nightly build. */
export const isNightly = (version = built): boolean =>
  version !== undefined && channelOf(version) === "nightly";

/** Whether these pages offer the devtools: a nightly, or run from the sources (D-278). */
export const hasDevtools = (version = built): boolean =>
  version === undefined || isNightly(version);

/** Says, wherever one is, that this felis is a nightly build (D-251). */
export function NightlyMark({ version = built }: { version?: string }) {
  const { t } = useTranslation("updates");
  if (version === undefined || !isNightly(version)) return null;
  return (
    <span
      role="note"
      title={version}
      className="mono rounded-xs bg-warn/15 px-1 py-0.5 text-center font-semibold text-[9px] text-warn uppercase"
    >
      {t("nightly")}
    </span>
  );
}
