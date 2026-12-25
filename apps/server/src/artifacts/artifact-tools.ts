import type {
  ArtifactShown,
  ArtifactSummary,
  ArtifactVisibility,
  Locale,
} from "@felis/shared";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { homeOf } from "../agents/seat.ts";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import { member, message } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { refusalText } from "../permissions/requester.ts";
import { aiSettingsOf } from "../providers/ai-settings.ts";
import { runText } from "../runs/journal.ts";
import { planningIn } from "../runs/plan.ts";
import { artifactModeIn } from "../runs/step-cap.ts";
import { agentReaches, bornVisible } from "./access.ts";
import { setAgentPage } from "./agent-page.ts";
import { checkedBuild, saveBuild } from "./app/app-builds.ts";
import { artifactSpecs } from "./artifact-specs.ts";
import {
  createArtifact,
  getArtifact,
  getArtifactBySlug,
  listArtifacts,
  readFiles,
} from "./artifact-store.ts";
import { dealDesign, dealText } from "./design-deal.ts";
import { checkPages } from "./page-check.ts";
import { changedFiles, publishVersion } from "./publish.ts";

export const artifactToolNames = [
  "begin_artifact",
  "create_artifact",
  "edit_artifact",
  "read_artifact",
  "list_artifacts",
];

type Where = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  threadId: string;
  runId: string;
  dataDir?: string | undefined;
};
type Ready = Where & { locale: Locale };
/** `display`: what the conversation shows instead of the text. */
type Answer = { text: string; failed: boolean; display?: string };

const ok = (text: string): Answer => ({ text, failed: false });

/** Who sees a conversation's artifact, and the human it is made for. */
function birthplace(
  db: Database,
  threadId: string,
): { visibility: ArtifactVisibility; ownerUserId: string | null } {
  const human = db
    .select({ userId: member.userId })
    .from(message)
    .innerJoin(member, eq(member.id, message.authorMemberId))
    .where(and(eq(message.threadId, threadId), isNotNull(member.userId)))
    .orderBy(desc(message.id))
    .get()?.userId;
  return {
    visibility: bornVisible(db, threadId),
    ownerUserId: human ?? null,
  };
}

function line(found: ArtifactSummary): string {
  return `- ${found.slug} · ${found.title} · ${found.kind} · v${found.version} · ${found.visibility}`;
}

/** The artifact an agent names, by slug or id, if it may reach it. */
function reached(where: Ready, name: string): ArtifactSummary {
  const found =
    getArtifactBySlug(where.db, name) ?? getArtifact(where.db, name);
  if (!found || !agentReaches(where.db, found, where)) {
    throw new AppError("NOT_FOUND", "artifacts:errors.notFound");
  }
  return found;
}

function published(where: Ready, found: ArtifactSummary): Answer {
  const shown: ArtifactShown = {
    artifactId: found.id,
    slug: found.slug,
    title: found.title,
    kind: found.kind,
    version: found.version,
  };
  return {
    text: translate(where.locale, "artifacts:model.published", {
      title: found.title,
      slug: found.slug,
      version: found.version,
      visibility: found.visibility,
    }),
    failed: false,
    display: JSON.stringify(shown),
  };
}

/** What a design follows: the house style, the project's own look, or a dealt set. */
function designLook(where: Ready): string {
  const home = homeOf(where.db, where.agentMemberId);
  const { designFollows, houseStyle } = aiSettingsOf(where.db, home);
  if (designFollows === "house" && houseStyle !== "")
    return translate(where.locale, "artifacts:model.houseStyle", {
      style: houseStyle,
    });
  return designFollows === "project"
    ? translate(where.locale, "artifacts:model.projectStyle")
    : dealText(where.locale, dealDesign());
}

/**
 * Creation mode (D-125, D-130, D-281): the human hears what the agent will
 * make (its own words, or the announcement it gives here) and the agent gets
 * the rules of a good page; the call itself stays out of the conversation.
 * Never refused: a refusal ends many turns.
 */
function begin(where: Ready, raw: unknown): Answer {
  const input =
    artifactSpecs[where.locale].begin_artifact.inputSchema.parse(raw);
  const silent = runText(where.db, where.runId).trim() === "";
  if (silent && input.announce !== undefined) {
    postMessage(where.db, {
      threadId: where.threadId,
      authorMemberId: where.agentMemberId,
      bodyMd: input.announce,
      runId: where.runId,
    });
  }
  const guides = [
    translate(where.locale, "artifacts:model.guide"),
    translate(
      where.locale,
      input.kind === "design"
        ? "artifacts:model.designGuide"
        : "artifacts:model.appGuide",
    ),
    ...(input.kind === "design" ? [designLook(where)] : []),
  ];
  return ok(guides.join("\n\n"));
}

async function create(where: Ready, raw: unknown): Promise<Answer> {
  if (!artifactModeIn(where.db, where.threadId)) {
    throw new AppError("ARTIFACT_BEGIN_FIRST", "artifacts:errors.beginFirst");
  }
  const input =
    artifactSpecs[where.locale].create_artifact.inputSchema.parse(raw);
  checkPages(input.files);
  const build =
    input.kind === "app"
      ? await checkedBuild(input.files, { dataDir: where.dataDir })
      : undefined;
  const found = createArtifact(where.db, {
    workspaceId: where.workspaceId,
    kind: input.kind,
    title: input.title,
    authorMemberId: where.agentMemberId,
    threadId: where.threadId,
    files: input.files,
    ...birthplace(where.db, where.threadId),
  });
  if (build) saveBuild(where.db, found.id, found.version, build);
  if (input.my_page) setAgentPage(where.db, where.agentMemberId, found.id);
  return published(where, found);
}

async function edit(where: Ready, raw: unknown): Promise<Answer> {
  const input =
    artifactSpecs[where.locale].edit_artifact.inputSchema.parse(raw);
  const found = reached(where, input.artifact);
  const change = {
    baseVersion: input.base_version,
    authorMemberId: where.agentMemberId,
    files: input.files,
    remove: input.remove,
    edits: input.edits?.map((change) => ({
      path: change.path,
      oldText: change.old_text,
      newText: change.new_text,
    })),
    title: input.title,
    check: checkPages,
  };
  // Stale, it is refused as such below, before any talk of what it breaks.
  const build =
    found.kind === "app" && input.base_version === found.version
      ? await checkedBuild(changedFiles(where.db, found.id, change), {
          dataDir: where.dataDir,
          artifactId: found.id,
        })
      : undefined;
  const next = publishVersion(where.db, found.id, change);
  if (build) saveBuild(where.db, next.id, next.version, build);
  return published(where, next);
}

/** Everything a model needs to change it next: version, files, contents. */
function read(where: Ready, raw: unknown): Answer {
  const input =
    artifactSpecs[where.locale].read_artifact.inputSchema.parse(raw);
  const found = reached(where, input.artifact);
  const files = readFiles(where.db, found.id, found.version).filter(
    (file) => input.path === undefined || file.path === input.path,
  );
  const body = files.map(
    (file) => `=== ${file.path} ===\n${file.content.slice(0, 200_000)}`,
  );
  return ok([line(found), ...body].join("\n\n"));
}

function list(where: Ready): Answer {
  const found = listArtifacts(where.db, where.workspaceId).filter((each) =>
    agentReaches(where.db, each, where),
  );
  return ok(
    found.length > 0
      ? found.map(line).join("\n")
      : translate(where.locale, "artifacts:model.none"),
  );
}

const handlers: Record<
  string,
  (where: Ready, raw: unknown) => Answer | Promise<Answer>
> = {
  begin_artifact: begin,
  create_artifact: create,
  edit_artifact: edit,
  read_artifact: read,
  list_artifacts: (where) => list(where),
};

const writing = ["create_artifact", "edit_artifact"];

/** The artifact tools; each call shows in the conversation (D-121, D-125). */
export async function artifactTool(
  where: Where,
  name: string,
  input: unknown,
): Promise<Answer> {
  const locale = workspaceLocale(where.db, where.workspaceId);
  const handler = handlers[name];
  const action = writing.includes(name) ? "artifact.write" : "artifact.read";
  const verdict = authorize({
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
    action,
    planning: planningIn(where.db, where.threadId),
  });
  if (verdict !== "allow" || !handler) {
    return {
      text: refusalText(locale, { action }),
      failed: true,
    };
  }
  try {
    return await handler({ ...where, locale }, input);
  } catch (error) {
    // A malformed call or a refused change goes back to the model to fix.
    if (error instanceof z.ZodError) {
      return { text: z.prettifyError(error).slice(0, 2000), failed: true };
    }
    if (!(error instanceof AppError)) throw error;
    return { text: error.messageIn(locale), failed: true };
  }
}
