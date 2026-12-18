import { useTranslation } from "react-i18next";
import { GroupHead } from "./kit.tsx";

const releasesUrl = "https://github.com/thx-42/felis/releases";
const sourceUrl = "https://github.com/thx-42/felis";

/** The latest release's disk image for each kind of Mac (D-202). */
const dmgUrl = (arch: "arm64" | "x64") =>
  `https://github.com/thx-42/felis/releases/latest/download/felis-mac-${arch}.dmg`;

/** Felis on another Mac. */
export function InstallRow() {
  const { t } = useTranslation("settings");
  return (
    <section className="flex flex-col">
      <GroupHead title={t("about.install.title")} />
      <div className="card flex flex-col gap-3 p-4">
        <div className="flex flex-wrap gap-2">
          <a className="btn btn-sm" href={dmgUrl("arm64")}>
            {t("about.install.appleSilicon")}
          </a>
          <a className="btn btn-sm" href={dmgUrl("x64")}>
            {t("about.install.intel")}
          </a>
        </div>
        <p className="t3 text-sm">{t("about.install.firstOpen")}</p>
      </div>
    </section>
  );
}

function ExternalIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-3.5 flex-none"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5" />
    </svg>
  );
}

/** Every version, and the source code. */
export function ReleaseLinks() {
  const { t } = useTranslation("settings");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <a
        className="btn btn-sm btn-ghost"
        href={releasesUrl}
        target="_blank"
        rel="noreferrer"
      >
        {t("about.links.releases")}
        <ExternalIcon />
      </a>
      <a
        className="btn btn-sm btn-ghost"
        href={sourceUrl}
        target="_blank"
        rel="noreferrer"
      >
        {t("about.links.source")}
        <ExternalIcon />
      </a>
    </div>
  );
}
