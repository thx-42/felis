import { channelOf, isDevelopment } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

/** The version these pages were built from; none when run from the sources. */
const built = import.meta.env.VITE_FELIS_VERSION as string | undefined;

/** Whether these pages come from a nightly build. */
export const isNightly = (version = built): boolean =>
  version !== undefined && channelOf(version) === "nightly";

/** Says, wherever one is, that this felis is a nightly build (D-251). */
export function NightlyMark({ version = built }: { version?: string }) {
  const { t } = useTranslation("updates");
  if (version === undefined || !isNightly(version)) return null;
  const development = isDevelopment(version);
  return (
    <span
      role="note"
      title={version}
      className={cn(
        "mono rounded-xs px-[5px] py-0.5 text-center font-semibold text-[9px] uppercase",
        development ? "bg-danger/15 text-danger" : "bg-warn/15 text-warn",
      )}
    >
      {t(development ? "development" : "nightly")}
    </span>
  );
}
