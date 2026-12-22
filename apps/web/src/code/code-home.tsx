import type { Project } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useCardIndex } from "../board/board-queries.ts";
import { cn } from "../lib/cn.ts";
import { NewProjectDialog } from "../projects/new-project-dialog.tsx";
import { useProjects } from "../projects/queries.ts";
import { errorText } from "../settings/errors.ts";
import { ArtifactAsk } from "./artifact-ask.tsx";
import { CodeAsk } from "./code-ask.tsx";
import {
  defaultProject,
  readLastProject,
  writeLastProject,
} from "./default-project.ts";
import { DraftBox } from "./draft-box.tsx";
import { ProjectPicker } from "./project-picker.tsx";
import { resumeCards } from "./session-groups.ts";
import { dotOf } from "./session-row.tsx";
import { useSessionsOf } from "./sessions-queries.ts";
import type { CodeNav, Starter } from "./target.ts";

const kinds = ["code", "design", "app"] as const;
type Kind = (typeof kinds)[number];

const savedDrafts = new Map<string, string>();

/** What was being typed, found again on coming back to the page. */
function useSavedDraft(key: string) {
  const [typed, setTypedState] = useState(() => savedDrafts.get(key));
  const setTyped = (value: string) => {
    if (value.trim() === "") savedDrafts.delete(key);
    else savedDrafts.set(key, value);
    setTypedState(value);
  };
  return { typed, setTyped, clear: () => savedDrafts.delete(key) };
}

/** The three ways to begin, one word each. */
function KindSwitch({
  kind,
  onKind,
}: {
  kind: Kind;
  onKind: (kind: Kind) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <fieldset className="seg self-start" aria-label={t("code.home.kindLabel")}>
      {kinds.map((name) => (
        <button
          key={name}
          type="button"
          aria-pressed={kind === name}
          onClick={() => onKind(name)}
          className={cn("max-md:min-h-[var(--touch)]", kind === name && "on")}
        >
          {t(`code.home.kind.${name}`)}
        </button>
      ))}
    </fieldset>
  );
}

/** The conversations most worth going back to, three at most. */
function Resume({
  workspaceId,
  projects,
  nav,
}: {
  workspaceId: string;
  projects: readonly Project[];
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  const cards = resumeCards(useSessionsOf(workspaceId, projects));
  if (cards.length === 0) return null;
  return (
    <section className="flex flex-col gap-2.5 pt-6">
      <h2 className="label">{t("code.home.resume")}</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {cards.map(({ project, session }) => (
          <button
            key={session.id}
            type="button"
            onClick={() => nav.onOpen(session)}
            className="card flex min-w-0 flex-col gap-1.5 p-3.5 text-left transition-colors hover:border-line-2 hover:bg-raised"
          >
            <span className="truncate font-medium text-sm">
              {session.title}
            </span>
            <span className="t3 flex min-w-0 items-center gap-2 text-xs">
              <span
                aria-hidden="true"
                className={cn(
                  "size-[7px] flex-none rounded-full",
                  dotOf(session),
                )}
              />
              <span className="truncate">
                {t(`code.home.activity.${session.activity}`)} · {project.name}
              </span>
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}

/** The project the request is for: the one picked, the one asked for, the last. */
function useProjectChoice(workspaceId: string, asked: Project | undefined) {
  const query = useProjects(workspaceId);
  const projects = (query.data?.projects ?? []).filter(
    (project) => project.state !== "archived",
  );
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const project =
    projects.find((entry) => entry.id === (picked ?? asked?.id)) ??
    defaultProject(projects, readLastProject(workspaceId));
  return { query, projects, project, setPicked };
}

/**
 * Where the code space opens (slice 33): one sentence is enough to begin,
 * whatever has to be turned on or created for it.
 */
export function CodeHome({
  workspaceId,
  asked,
  cardId,
  starter,
  nav,
  lead,
}: {
  workspaceId: string;
  asked: Project | undefined;
  cardId: string | undefined;
  starter: Starter | undefined;
  nav: CodeNav;
  lead: ReactNode;
}) {
  const { t } = useTranslation("projects");
  const { query, projects, project, setPicked } = useProjectChoice(
    workspaceId,
    asked,
  );
  const card = useCardIndex(workspaceId).data?.cards.find(
    (entry) => entry.id === cardId,
  );
  const { typed, setTyped, clear } = useSavedDraft(
    `${workspaceId}:${cardId ?? starter ?? ""}`,
  );
  const [kind, setKind] = useState<Kind>("code");
  const [files, setFiles] = useState<readonly File[]>([]);
  const [creating, setCreating] = useState(false);
  const prefix = starter ? `${t(`code.starters.${starter}.title`)} — ` : "";
  const text = typed ?? card?.title ?? prefix;
  const shared = { workspaceId, text, onText: setTyped };
  return (
    <main className="relative flex h-full min-h-0 flex-1 flex-col overflow-y-auto bg-bg">
      <header className="relative flex h-12 flex-none items-center px-2">
        {lead}
      </header>
      <div className="relative mx-auto flex w-full max-w-[760px] flex-1 flex-col justify-center gap-3 px-5 pb-16">
        <h1 className="h1 pb-2">{t("code.home.heading")}</h1>
        <KindSwitch kind={kind} onKind={setKind} />
        {query.isError ? (
          <p role="alert" className="text-danger text-sm">
            {errorText(query.error)}
          </p>
        ) : null}
        {kind !== "code" ? (
          <ArtifactAsk key={kind} {...shared} kind={kind} onSent={clear} />
        ) : project === undefined ? (
          <DraftBox
            text={text}
            onText={setTyped}
            onSend={() => setCreating(true)}
            canSend={query.isSuccess && text.trim() !== ""}
            sendLabel={t("code.home.firstProject")}
            examples={[t("code.home.example.first")]}
          />
        ) : (
          <CodeAsk
            key={project.id}
            {...shared}
            project={project}
            cardId={cardId}
            files={files}
            onFiles={setFiles}
            onSent={() => {
              clear();
              writeLastProject(workspaceId, project.id);
            }}
            onCreated={nav.onOpen}
            picker={
              <ProjectPicker
                projects={projects}
                value={project}
                onPick={setPicked}
                onNew={() => setCreating(true)}
              />
            }
          />
        )}
        <Resume workspaceId={workspaceId} projects={projects} nav={nav} />
      </div>
      {creating ? (
        <NewProjectDialog
          workspaceId={workspaceId}
          onClose={() => setCreating(false)}
          onCreated={(created) => setPicked(created.id)}
        />
      ) : null}
    </main>
  );
}
