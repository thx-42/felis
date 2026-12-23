import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { Row } from "../kit/row.tsx";

const releasesUrl = "https://github.com/thx-42/felis/releases";
const sourceUrl = "https://github.com/thx-42/felis";

/** The latest release's disk image for each kind of Mac (D-202). */
const dmgUrl = (arch: "arm64" | "x64") =>
  `https://github.com/thx-42/felis/releases/latest/download/felis-mac-${arch}.dmg`;

/** Felis on another Mac. */
export function InstallRow() {
  const { t } = useTranslation("settings");
  return (
    <Box title={t("about.install.title")}>
      {(["arm64", "x64"] as const).map((arch) => (
        <Row
          key={arch}
          title={t(
            arch === "arm64"
              ? "about.install.appleSilicon"
              : "about.install.intel",
          )}
          aside={
            <a className="btn btn-sm" href={dmgUrl(arch)}>
              {t("about.install.get")}
            </a>
          }
        />
      ))}
      <p className="m-none">{t("about.install.firstOpen")}</p>
    </Box>
  );
}

/** Every version, and the source code. */
export function ReleaseLinks() {
  const { t } = useTranslation("settings");
  return (
    <Box>
      {(["releases", "source"] as const).map((one) => (
        <a
          key={one}
          className="m-row"
          href={one === "releases" ? releasesUrl : sourceUrl}
          target="_blank"
          rel="noreferrer"
        >
          <span className="m-tx">{t(`about.links.${one}`)}</span>
          <Icon name="go" />
        </a>
      ))}
    </Box>
  );
}
