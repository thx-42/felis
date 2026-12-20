import { readFile } from "node:fs/promises";
import type { Mentions } from "@felis/shared";
import { artifactsText } from "../artifacts/artifact-mention.ts";
import { cardsText } from "../board/card-mention.ts";
import { modelHistory } from "../chat/lineage.ts";
import { readMentions } from "../chat/mentions.ts";
import { projectsText } from "../chat/project-thread.ts";
import { uploadPath, uploadRows } from "../chat/uploads.ts";
import type { Database } from "../db/database.ts";
import { extractText, readableMediaType } from "../documents/extract.ts";
import { AppError } from "../errors.ts";
import { noteOutside } from "../guard/outside-notes.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { libraryTargetOf } from "../library/library-tools.ts";
import { readNoteBody } from "../library/note-file.ts";
import { isBuiltinSkill, readBuiltinSkill } from "../skills/builtin-skills.ts";
import { recordUse } from "../skills/skill-history.ts";
import { readSkill } from "../skills/skill-store.ts";
import { isModelImage } from "./images.ts";

/** Beyond this, a text file is cut before the agent reads it. */
const textMax = 100_000;

const textual = /^(text\/|application\/(json|xml|yaml))/;

type Where = {
  db: Database;
  dataDir?: string | undefined;
  workspaceId: string;
  /** The agent the message is for; an imposed skill counts as its use. */
  agentMemberId: string;
  /** The run whose prompt gets these extras: the guard learns them. */
  runId: string;
};

function size(
  bytes: number,
  locale: ReturnType<typeof workspaceLocale>,
): string {
  return bytes < 1024
    ? translate(locale, "runs:model.sizeBytes", { bytes })
    : translate(locale, "runs:model.sizeKilobytes", {
        kilobytes: Math.round(bytes / 1024),
      });
}

/** A PDF or Word file's text, so the agent can tell what it is (D-304). */
async function documentText(
  dataDir: string,
  row: ReturnType<typeof uploadRows>[number],
  head: string,
  locale: ReturnType<typeof workspaceLocale>,
): Promise<string> {
  const extracted = readableMediaType(row.mediaType, row.name)
    ? await extractText({
        bytes: new Uint8Array(await readFile(uploadPath(dataDir, row))),
        mediaType: row.mediaType,
        name: row.name,
      })
    : null;
  if (extracted === null || extracted.text.trim() === "") {
    return translate(locale, "runs:model.fileNotReadable", { head });
  }
  return translate(locale, "runs:model.fileReadText", {
    head,
    text: extracted.text.slice(0, textMax),
  });
}

async function filesText(where: Where & { dataDir: string }, ids: string[]) {
  const parts: string[] = [];
  const locale = workspaceLocale(where.db, where.workspaceId);
  for (const row of uploadRows(where.db, ids)) {
    const head = translate(locale, "runs:model.fileHeader", {
      name: row.name,
      mediaType: row.mediaType,
      size: size(row.size, locale),
    });
    if (isModelImage(row)) {
      parts.push(translate(locale, "runs:model.fileImage", { head }));
      continue;
    }
    if (!textual.test(row.mediaType)) {
      parts.push(await documentText(where.dataDir, row, head, locale));
      continue;
    }
    const text = (await readFile(uploadPath(where.dataDir, row), "utf8")).slice(
      0,
      textMax,
    );
    const cut =
      row.size > textMax ? translate(locale, "runs:model.fileStartOnly") : "";
    parts.push(`${head}${cut} :\n\`\`\`\n${text}\n\`\`\``);
  }
  return parts;
}

async function imposedSkill(
  where: Where,
  name: string,
  locale: ReturnType<typeof workspaceLocale>,
) {
  if (isBuiltinSkill(name)) {
    const skill = await readBuiltinSkill(name, locale);
    if (skill !== null) return skill;
  }
  if (where.dataDir === undefined) {
    throw new AppError("SKILL_NOT_FOUND", "skills:errors.notFound", {
      params: { name },
    });
  }
  return readSkill(where.dataDir, where.workspaceId, name);
}

async function skillsText(
  where: Where,
  names: string[],
  /** Set for the thread's last message only: a use is counted once. */
  threadId: string | undefined,
) {
  const parts: string[] = [];
  const locale = workspaceLocale(where.db, where.workspaceId);
  for (const name of names) {
    try {
      const skill = await imposedSkill(where, name, locale);
      if (threadId !== undefined) {
        recordUse(where.db, {
          workspaceId: where.workspaceId,
          name: skill.name,
          agentMemberId: where.agentMemberId,
          threadId,
        });
      }
      parts.push(
        translate(locale, "runs:model.skillImposed", {
          name,
          body: skill.body,
        }),
      );
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      parts.push(
        translate(locale, "runs:model.skillMissing", {
          name,
          error: error.messageIn(locale),
        }),
      );
    }
  }
  return parts;
}

/** A note's text is cut here: it is a reference for the turn, not the whole library. */
const noteMax = 20_000;

async function notesText(
  where: Where & { dataDir: string },
  paths: string[],
  threadId: string,
) {
  const parts: string[] = [];
  const locale = workspaceLocale(where.db, where.workspaceId);
  const target = libraryTargetOf({ ...where, threadId });
  for (const path of paths) {
    try {
      const body = await readNoteBody(where.dataDir, target, path);
      parts.push(
        translate(locale, "runs:model.noteGiven", {
          path,
          body: body.slice(0, noteMax),
        }),
      );
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      parts.push(
        translate(locale, "runs:model.noteMissing", {
          path,
          error: error.messageIn(locale),
        }),
      );
    }
  }
  return parts;
}

/** What a message's # files, artifacts and cards and $ skills give the agent to read. */
async function extraFor(
  where: Where,
  mentions: Mentions,
  threadId: string,
  recordSkill: boolean,
) {
  const { dataDir } = where;
  const parts = [
    ...(dataDir === undefined
      ? []
      : await filesText({ ...where, dataDir }, mentions.files)),
    ...artifactsText(where, mentions.artifacts),
    ...cardsText(where, mentions.cards),
    ...projectsText(where, mentions.projects ?? []),
    ...(dataDir === undefined
      ? []
      : await notesText({ ...where, dataDir }, mentions.notes ?? [], threadId)),
    ...(await skillsText(
      where,
      mentions.skills,
      recordSkill ? threadId : undefined,
    )),
  ];
  return parts.join("\n\n");
}

/**
 * The text each message of the thread brings besides its body: contents of
 * the files, artifacts and skills it names (T11, D-049), by message id.
 */
export async function mentionedExtras(
  where: Where,
  threadId: string,
): Promise<Map<string, string>> {
  const extras = new Map<string, string>();
  const rows = modelHistory(where.db, threadId).rows;
  for (const row of rows) {
    const mentions = readMentions(row.mentions);
    const named =
      mentions.files.length +
      mentions.artifacts.length +
      mentions.cards.length +
      (mentions.projects?.length ?? 0) +
      (mentions.notes?.length ?? 0) +
      mentions.skills.length;
    if (named === 0) continue;
    extras.set(
      row.id,
      await extraFor(where, mentions, threadId, row === rows.at(-1)),
    );
  }
  noteOutside(
    where.runId,
    [...extras.values()].filter((text) => text !== ""),
    true,
  );
  return extras;
}
