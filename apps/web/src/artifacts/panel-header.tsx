import { artifactFileSchema, z } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { currentLocale } from "../i18n/i18n.ts";
import { api } from "../lib/api.ts";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { Select } from "../ui/select.tsx";
import { downloadFiles } from "./artifact-dialogs.tsx";
import type { ArtifactView } from "./queries.ts";

export type Dialog = "rename" | "delete" | null;

/** The conversation beside the artifact, folded away or not. */
export type ChatToggle = { open: boolean; onToggle: () => void };

function Icon({ path, size = 17 }: { path: string; size?: number }) {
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
  // The conversation's column, on the left: as the editor's own panel icon.
  sideLeft: "M4 5h16v14H4zM9.5 5v14",
  // The window grows to the whole screen: arrows out, unlike full screen's corners.
  maximize: "M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7",
  restore: "M4 14h6v6M10 14l-7 7M20 10h-6V4M14 10l7-7",
} as const;

function VersionSelect({
  view,
  onChoose,
}: {
  view: ArtifactView;
  onChoose: (version: number | undefined) => void;
}) {
  const { t } = useTranslation("artifacts");
  const date = new Intl.DateTimeFormat(currentLocale(), {
    dateStyle: "short",
    timeStyle: "short",
  });
  return (
    <Select
      label={t("panel.versions")}
      value={String(view.version)}
      options={view.versions.map((entry) => ({
        id: String(entry.number),
        // The date only in the list: the field says which one, nothing more.
        label: t("panel.versionOf", { version: entry.number }),
        hint: date.format(entry.createdAt),
      }))}
      onChange={(id) => {
        const chosen = Number(id);
        onChoose(chosen === view.artifact.version ? undefined : chosen);
      }}
      className="num h-7 w-auto min-w-0 px-2 text-[13px] max-md:min-h-7"
    />
  );
}

function Tabs({
  tab,
  onTab,
}: {
  tab: "preview" | "code";
  onTab: (tab: "preview" | "code") => void;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <span className="seg ml-1">
      {(["preview", "code"] as const).map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={tab === name}
          onClick={() => onTab(name)}
          className={cn(tab === name && "on")}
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

export function Header(props: {
  view: ArtifactView;
  tab: "preview" | "code";
  onTab: (tab: "preview" | "code") => void;
  onVersion: (version: number | undefined) => void;
  onShare: () => void;
  onDialog: (dialog: Dialog) => void;
  full: boolean;
  onFull: () => void;
  onClose: (() => void) | undefined;
  /** Where what the artifact shows puts its own tools (see `HeaderSlot`). */
  onSlot: (slot: HTMLElement | null) => void;
  /** Beside the conversation's toggle, before « Share »: a design's panel toggle. */
  onSlotEnd: (slot: HTMLElement | null) => void;
  chat?: ChatToggle | undefined;
}) {
  const { t } = useTranslation("artifacts");
  const { view } = props;
  const { error: downloadError, download } = useDownload(view);
  return (
    <header className="flex min-h-14 flex-none items-center gap-2.5 border-b border-line pr-3 pl-5 max-md:flex-wrap max-md:gap-y-1 max-md:py-2 max-md:pl-4">
      <h2 className="min-w-0 truncate text-[15px] font-semibold max-md:flex-1">
        {view.artifact.title}
      </h2>
      {/* On a phone, under the title and the buttons: those must stay in reach. */}
      <div className="flex min-w-0 items-center gap-2.5 max-md:order-last max-md:w-full">
        <VersionSelect view={view} onChoose={props.onVersion} />
        {/* A design is looked at, never read as code. */}
        {view.artifact.kind === "design" ? null : (
          <Tabs tab={props.tab} onTab={props.onTab} />
        )}
      </div>
      <div
        ref={props.onSlot}
        className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto [scrollbar-width:none] max-md:order-last max-md:w-full max-md:flex-none max-md:[&>*]:flex-none"
      />
      {props.chat ? (
        <button
          type="button"
          // The conversation only stands beside it on a wide screen.
          className={cn(
            "icon-btn max-lg:hidden",
            props.chat.open && "bg-hover",
          )}
          aria-pressed={props.chat.open}
          aria-label={
            props.chat.open ? t("window.hideChat") : t("window.showChat")
          }
          title={props.chat.open ? t("window.hideChat") : t("window.showChat")}
          onClick={props.chat.onToggle}
        >
          <Icon path={icons.sideLeft} />
        </button>
      ) : null}
      <div ref={props.onSlotEnd} className="flex flex-none items-center" />
      <Button size="sm" onClick={props.onShare}>
        {t("panel.share")}
      </Button>
      {downloadError ? (
        <span role="alert" className="min-w-0 truncate text-xs text-danger">
          {downloadError}
        </span>
      ) : null}
      {props.onClose === undefined ? null : (
        <button
          type="button"
          className="icon-btn max-md:hidden"
          aria-label={props.full ? t("window.leaveFull") : t("window.full")}
          title={props.full ? t("window.leaveFull") : t("window.full")}
          onClick={props.onFull}
        >
          <Icon path={props.full ? icons.restore : icons.maximize} />
        </button>
      )}
      <ButtonMenu
        label={t("panel.more")}
        className="icon-btn"
        entries={[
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
        <Icon path={icons.more} size={18} />
      </ButtonMenu>
      {props.onClose === undefined ? null : (
        <button
          type="button"
          className="icon-btn"
          aria-label={t("panel.closeLabel")}
          title={t("panel.closeLabel")}
          onClick={props.onClose}
        >
          <CloseIcon />
        </button>
      )}
    </header>
  );
}
