import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import type { ArtifactView } from "./queries.ts";

/** The design's or app's versions along the foot: opening one shows it. */
export function VersionFrise({
  view,
  onVersion,
  children,
}: {
  view: ArtifactView;
  onVersion: (version: number | undefined) => void;
  /** Under the versions. */
  children?: ReactNode;
}) {
  const { t } = useTranslation("artifacts");
  const format = new Intl.DateTimeFormat(currentLocale(), {
    dateStyle: "medium",
    timeStyle: "short",
  });
  const versions = [...view.versions].sort((a, b) => a.number - b.number);
  const current = format.format(
    versions.find((entry) => entry.number === view.version)?.createdAt ??
      Date.now(),
  );
  return (
    <footer className="m-ftb m-mkfr">
      <div className="m-tm">
        <div className="m-tml">
          <b>
            {t("panel.versionOf", { version: view.version })}
            {view.version === view.artifact.version ? "" : ` · ${current}`}
          </b>
          {view.version === view.artifact.version ? (
            <span>{current}</span>
          ) : (
            <button type="button" onClick={() => onVersion(undefined)}>
              {t("versions.latest")}
            </button>
          )}
        </div>
        <fieldset className="m-set0 m-grn" aria-label={t("versions.label")}>
          {versions.map((entry) => (
            <button
              key={entry.number}
              type="button"
              aria-label={`${t("panel.versionOf", { version: entry.number })}, ${format.format(entry.createdAt)}`}
              title={`${t("panel.versionOf", { version: entry.number })}, ${format.format(entry.createdAt)}`}
              aria-current={entry.number === view.version ? "true" : undefined}
              onClick={() =>
                onVersion(
                  entry.number === view.artifact.version
                    ? undefined
                    : entry.number,
                )
              }
              className={cn(
                entry.number === view.version
                  ? "m-on"
                  : entry.number < view.version && "m-f",
              )}
            >
              {Array.from(
                { length: Math.min(5, 1 + (entry.number % 4)) },
                (_, grain) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: stacked grain bars have no identity.
                  <s key={grain} />
                ),
              )}
            </button>
          ))}
        </fieldset>
      </div>
      {children}
    </footer>
  );
}
