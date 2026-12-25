import type { Project } from "@felis/shared";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { CloseIcon } from "../ui/close-icon.tsx";
import { MenuSelect } from "../ui/menu-select.tsx";
import { useBranches } from "./draft-queries.ts";
import { PlusMenu } from "./plus-menu.tsx";
import { RaceDialog } from "./race-dialog.tsx";
import type { RaceChoice } from "./race-run.ts";
import { type ResponderDraft, ResponderPicker } from "./responder-picker.tsx";

/** Where a conversation works: a new branch, the current one, or one that exists. */
export type BranchChoice =
  | { kind: "new" }
  | { kind: "current" }
  | { kind: "existing"; name: string };

function ForkIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-4 flex-none"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="6" cy="5" r="2.2" />
      <circle cx="6" cy="19" r="2.2" />
      <circle cx="18" cy="8" r="2.2" />
      <path d="M6 7.2v9.6M18 10.2c0 4-6 3.4-12 6.6" />
    </svg>
  );
}

/** The branches offered: a new one, the current one, and those that exist. */
function BranchSelect({
  workspaceId,
  project,
  value,
  onChange,
}: {
  workspaceId: string;
  project: Project;
  value: BranchChoice;
  onChange: (next: BranchChoice) => void;
}) {
  const { t } = useTranslation("projects");
  const branches = useBranches(workspaceId, project).data;
  // The project's own branch is the « current » one; session branches are
  // their conversations' own.
  const existing = (branches?.branches ?? []).filter(
    (entry) =>
      !entry.remote &&
      entry.name !== branches?.current &&
      !entry.name.startsWith("session/"),
  );
  const id = value.kind === "existing" ? `b:${value.name}` : value.kind;
  return (
    <MenuSelect
      label={t("code.branch.label")}
      heading={t("code.branch.label")}
      className="m-code-pick"
      value={id}
      onChange={(next) =>
        onChange(
          next.startsWith("b:")
            ? { kind: "existing", name: next.slice(2) }
            : { kind: next === "new" ? "new" : "current" },
        )
      }
      options={[
        {
          id: "new",
          label: t("code.branch.new"),
          hint: t("code.ownBranchHint"),
          icon: <ForkIcon />,
        },
        {
          id: "current",
          label: t("code.branch.current"),
          hint: t("code.branch.currentHint"),
          icon: <ForkIcon />,
        },
        ...existing.map((entry) => ({
          id: `b:${entry.name}`,
          label: entry.name,
          icon: <ForkIcon />,
        })),
      ]}
    />
  );
}

/** The examples the field shows while it is empty, one after the other. */
function useExample(): string {
  const { t } = useTranslation("projects");
  const list = [
    t("code.draft.example1"),
    t("code.draft.example2"),
    t("code.draft.example3"),
    t("code.draft.example4"),
  ];
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setIndex((now) => now + 1), 4000);
    return () => clearInterval(timer);
  }, []);
  return list[index % list.length] ?? "";
}

function FilePills({
  files,
  onRemove,
}: {
  files: readonly File[];
  onRemove: (file: File) => void;
}) {
  const { t } = useTranslation("projects");
  if (files.length === 0) return null;
  return (
    <div className="m-flx m-chw">
      {files.map((file) => (
        <span
          key={`${file.name}:${file.size}:${file.lastModified}`}
          className="m-pc2 m-a"
        >
          <span className="truncate">{file.name}</span>
          <button
            type="button"
            aria-label={t("code.plus.remove", { name: file.name })}
            onClick={() => onRemove(file)}
          >
            <CloseIcon size={12} />
          </button>
        </span>
      ))}
    </div>
  );
}

export type DraftBoxProps = {
  workspaceId: string;
  project: Project;
  text: string;
  onText: (text: string) => void;
  onSend: () => void;
  canSend: boolean;
  /** Who may lead: the agent menu shows only where there is a choice. */
  editors: readonly { id: string; displayName: string }[];
  agentMemberId: string | undefined;
  onAgent: (id: string) => void;
  who: ResponderDraft;
  onWho: (next: ResponderDraft) => void;
  branch: BranchChoice;
  onBranch: (next: BranchChoice) => void;
  files: readonly File[];
  onFiles: (files: File[]) => void;
  onRemoveFile: (file: File) => void;
  /** The <form> is outside, on the page or in the panel. */
  className?: string;
  /** Runs the same request on several responders at once, when offered. */
  onRace?: ((choices: readonly RaceChoice[]) => Promise<void>) | undefined;
};

/** Under the field: attach, who works and answers, where, send. */
function DraftBar(props: DraftBoxProps & { onOpenRace: () => void }) {
  const { t } = useTranslation("projects");
  const { text, onText, editors, agentMemberId } = props;
  const raceReady =
    props.onRace !== undefined &&
    text.trim() !== "" &&
    agentMemberId !== undefined;
  return (
    <div className="m-flx m-cbr2">
      <PlusMenu
        workspaceId={props.workspaceId}
        project={props.project}
        onFiles={props.onFiles}
        onRecent={(path) =>
          onText(
            `${text}${text === "" || text.endsWith(" ") ? "" : " "}\`${path}\` `,
          )
        }
      />
      {editors.length > 1 ? (
        <span className="m-pkr">
          <MenuSelect
            label={t("code.agentLabel")}
            className="m-code-pick"
            side="bottom"
            value={agentMemberId ?? ""}
            onChange={props.onAgent}
            options={editors.map((member) => ({
              id: member.id,
              label: member.displayName,
            }))}
          />
        </span>
      ) : null}
      <ResponderPicker
        workspaceId={props.workspaceId}
        agentName={
          editors.find((member) => member.id === agentMemberId)?.displayName ??
          ""
        }
        value={props.who}
        onChange={props.onWho}
      />
      <span className="m-gr" />
      <BranchSelect
        workspaceId={props.workspaceId}
        project={props.project}
        value={props.branch}
        onChange={props.onBranch}
      />
      {props.onRace === undefined ? null : (
        <button
          type="button"
          className="m-ig"
          aria-label={t("code.race.start")}
          title={t("code.race.start")}
          disabled={!raceReady}
          onClick={props.onOpenRace}
        >
          <Icon name="race" />
        </button>
      )}
      <button
        type="submit"
        className="m-send2 m-on2"
        aria-label={t("code.draft.send")}
        title={t("code.draft.send")}
        disabled={!props.canSend}
      >
        <Icon name="up" />
      </button>
    </div>
  );
}

/** The field and, under it, what to attach, who works, who answers and where. */
export function DraftBox(props: DraftBoxProps) {
  const { t } = useTranslation("projects");
  const example = useExample();
  const { text, onText, onSend } = props;
  const [raceOpen, setRaceOpen] = useState(false);
  const onRace = props.onRace;
  const agentName =
    props.editors.find((member) => member.id === props.agentMemberId)
      ?.displayName ?? "";
  return (
    <div className={cn("m-ccp m-code-ccp", props.className)}>
      <FilePills files={props.files} onRemove={props.onRemoveFile} />
      <textarea
        id="cin"
        aria-label={t("code.draft.label")}
        placeholder={example}
        // The page exists to be typed in.
        // biome-ignore lint/a11y/noAutofocus: asked for by opening a new session
        autoFocus
        rows={2}
        maxLength={10_000}
        value={text}
        onChange={(event) => onText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || event.shiftKey) return;
          if (event.nativeEvent.isComposing) return;
          event.preventDefault();
          onSend();
        }}
      />
      <DraftBar {...props} onOpenRace={() => setRaceOpen(true)} />
      {raceOpen && onRace !== undefined ? (
        <RaceDialog
          workspaceId={props.workspaceId}
          agentMemberId={props.agentMemberId}
          agentName={agentName}
          onSubmit={onRace}
          onClose={() => setRaceOpen(false)}
        />
      ) : null}
    </div>
  );
}
