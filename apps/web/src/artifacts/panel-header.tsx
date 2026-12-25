import { artifactFileSchema, z } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { useDesktop } from "../kit/device.ts";
import { api } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { MainAgentFace } from "../shell/main-agent-face.tsx";
import { downloadFiles } from "./artifact-dialogs.tsx";
import type { ArtifactView } from "./queries.ts";

export type Dialog = "rename" | "delete" | null;
export type PanelTab = "preview" | "code" | "data" | "access";

/** The conversation beside the artifact, folded away or not. */
export type ChatToggle = { open: boolean; onToggle: () => void };

function Glyph({ path, size = 18 }: { path: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  );
}

const icons = {
  more: "M6 12a1 1 0 1 0 .01 0M12 12a1 1 0 1 0 .01 0M18 12a1 1 0 1 0 .01 0",
  sideLeft: "M4 5h16v14H4zM9.5 5v14",
  history: "M4 12a8 8 0 1 0 2.6-5.9L4 8.500M4 4v4.500h4.500M12 8v4.500l3 1.800",
  back: "M15 5l-7 7 7 7",
  x: "M6 6l12 12M18 6L6 18",
} as const;

function Tabs({
  tab,
  onTab,
}: {
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
}) {
  const { t } = useTranslation("artifacts");
  const names: PanelTab[] = ["preview", "code", "data", "access"];
  return (
    <span className="m-sgm" role="tablist" aria-label={t("panel.tabs")}>
      {names.map((name) => (
        <button
          key={name}
          type="button"
          role="tab"
          aria-selected={tab === name}
          onClick={() => onTab(name)}
          className={tab === name ? "m-on" : undefined}
        >
          {t(`panel.${name}`)}
        </button>
      ))}
    </span>
  );
}

function useDownload(view: ArtifactView) {
  const [error, setError] = useState<string>();
  const download = async () => {
    setError(undefined);
    try {
      const { files } = await api(
        `/api/artifacts/${encodeURIComponent(view.artifact.id)}/files?version=${view.version}`,
        z.object({ files: z.array(artifactFileSchema) }),
      );
      downloadFiles(files);
    } catch (failure) {
      setError(errorText(failure));
    }
  };
  return { error, download };
}

function StartButton({
  onBack,
  onClose,
}: {
  onBack: (() => void) | undefined;
  onClose: (() => void) | undefined;
}) {
  const { t } = useTranslation("artifacts");
  if (onBack) {
    return (
      <button
        type="button"
        className="m-round"
        aria-label={t("making.back")}
        title={t("making.back")}
        onClick={onBack}
      >
        <Glyph path={icons.back} />
      </button>
    );
  }
  if (!onClose) return null;
  return (
    <button
      type="button"
      className="m-round"
      aria-label={t("panel.closeLabel")}
      title={t("panel.closeLabel")}
      onClick={onClose}
    >
      <Glyph path={icons.x} />
    </button>
  );
}

export function Header(props: {
  view: ArtifactView;
  tab: PanelTab;
  onTab: (tab: PanelTab) => void;
  onShare: () => void;
  onDialog: (dialog: Dialog) => void;
  full: boolean;
  onFull: () => void;
  onBack?: (() => void) | undefined;
  onClose: (() => void) | undefined;
  /** Where what the artifact shows puts its own tools (see `HeaderSlot`). */
  onSlot: (slot: HTMLElement | null) => void;
  /** Beside the conversation's toggle, before « Share »: a design's panel toggle. */
  onSlotEnd: (slot: HTMLElement | null) => void;
  chat?: ChatToggle | undefined;
  /** The strip of versions, once there are several. */
  versions: { shown: boolean; onToggle: () => void } | undefined;
}) {
  const { t } = useTranslation("artifacts");
  const desktop = useDesktop();
  const { view } = props;
  const { error: downloadError, download } = useDownload(view);
  const isApp = view.artifact.kind !== "design";
  return (
    <>
      <header className="m-sth">
        <StartButton onBack={props.onBack} onClose={props.onClose} />
        <span className="m-gr">
          <b>{view.artifact.title}</b>
        </span>
        {isApp && desktop ? <Tabs tab={props.tab} onTab={props.onTab} /> : null}
        <div ref={props.onSlot} className="m-mkslot" />
        {props.chat ? (
          <button
            type="button"
            // The conversation only stands beside it on a wide screen.
            className={cn("m-ig max-lg:hidden", props.chat.open && "m-on")}
            aria-pressed={props.chat.open}
            aria-label={
              props.chat.open ? t("window.hideChat") : t("window.showChat")
            }
            title={
              props.chat.open ? t("window.hideChat") : t("window.showChat")
            }
            onClick={props.chat.onToggle}
          >
            <Glyph path={icons.sideLeft} />
          </button>
        ) : null}
        {props.versions ? (
          <button
            type="button"
            className={cn("m-ig", props.versions.shown && "m-on")}
            aria-pressed={props.versions.shown}
            aria-label={t(
              props.versions.shown ? "versions.hide" : "versions.show",
            )}
            title={t(props.versions.shown ? "versions.hide" : "versions.show")}
            onClick={props.versions.onToggle}
          >
            <Glyph path={icons.history} />
          </button>
        ) : null}
        <div ref={props.onSlotEnd} className="m-mkend" />
        <button type="button" className="m-bt m-go" onClick={props.onShare}>
          {t("panel.share")}
        </button>
        {downloadError ? (
          <span role="alert" className="m-err-text">
            {downloadError}
          </span>
        ) : null}
        <ButtonMenu
          label={t("panel.more")}
          className="m-ig"
          entries={[
            // A window over the app; the page where one makes it has no edges.
            ...(props.onClose && desktop
              ? [
                  {
                    label: t(props.full ? "window.leaveFull" : "window.full"),
                    onSelect: props.onFull,
                  },
                ]
              : []),
            {
              label: t("panel.rename"),
              onSelect: () => props.onDialog("rename"),
            },
            { label: t("panel.download"), onSelect: () => void download() },
            {
              label: t("panel.fullscreen"),
              onSelect: () => window.open(`/a/${view.artifact.slug}`, "_blank"),
            },
            {
              label: t("panel.delete"),
              danger: true,
              onSelect: () => props.onDialog("delete"),
            },
          ]}
        >
          <Glyph path={icons.more} size={18} />
        </ButtonMenu>
        {desktop ? null : <MainAgentFace />}
      </header>
      {isApp && !desktop ? (
        <div className="m-dps">
          <Tabs tab={props.tab} onTab={props.onTab} />
        </div>
      ) : null}
    </>
  );
}
