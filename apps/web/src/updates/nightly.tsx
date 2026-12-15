import { channelOf } from "@felis/shared";
import { useTranslation } from "react-i18next";

/** The version these pages were built from; none when run from the sources. */
const built = import.meta.env.VITE_FELIS_VERSION as string | undefined;

/** Says, wherever one is, that this felis is a nightly build (D-251). */
export function NightlyMark({ version = built }: { version?: string }) {
  const { t } = useTranslation("updates");
  if (version === undefined || channelOf(version) !== "nightly") return null;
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
