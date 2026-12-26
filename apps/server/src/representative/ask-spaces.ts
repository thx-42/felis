import { randomBytes } from "node:crypto";
import type { Locale, SpacesAnswer } from "@felis/shared";
import { z } from "zod";
import { actsForOwner, ownerOfMember } from "../agents/personal-guard.ts";
import { isOwnPrivateThread, seatOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { AppError } from "../errors.ts";
import { perLocale, translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { authorize } from "../permissions/authorize.ts";
import { askWithoutTools, type ToollessDeps } from "../runs/toolless.ts";
import { placeName } from "./report.ts";
import { followedPlaces, placesOfUser, representativeOf } from "./store.ts";
import { idAt, type Said, saidSince, transcript } from "./talk.ts";

export const askSpacesToolName = "ask_my_spaces";

const lookBackMs = 7 * 24 * 60 * 60_000;
const timeoutMs = 120_000;
const maxSources = 4;

const question = z.string().trim().min(1).max(500);
const answerSchema = z.object({
  answer: z.string().overwrite((text) => text.trim().slice(0, 2_000)),
  messages: z.array(z.string()),
});

const specs = perLocale((locale: Locale) => ({
  [askSpacesToolName]: {
    description: translate(locale, "representative:tool.description"),
    inputSchema: z.object({
      question: question.describe(
        translate(locale, "representative:tool.question"),
      ),
    }),
  },
}));

export const askSpacesToolSpecs = (locale: Locale) => specs[locale];

/**
 * Answers its owner from what was said in the workspaces the agent follows, as
 * far as they may read it themselves. The model has no tool, and the answer
 * goes to them alone.
 */
export async function askSpaces(
  deps: ToollessDeps,
  userId: string,
  asked: string,
): Promise<SpacesAnswer> {
  const { db } = deps;
  const found = representativeOf(db, userId);
  const places = followedPlaces(db).filter((one) => one.userId === userId);
  const home = places.find((one) => one.workspaceId === found?.homeWorkspaceId);
  const first = home ?? places[0];
  if (!first) {
    throw new AppError("NOT_FOUND", "representative:errors.noSpace");
  }
  const names = new Map(
    placesOfUser(db, userId).map((one) => [one.workspaceId, one.name]),
  );
  const locale = workspaceLocale(db, first.workspaceId);
  const after = idAt(new Date(Date.now() - lookBackMs));
  const sources = new Map<string, Said>();
  const nonce = randomBytes(8).toString("hex");
  const parts = places.map((place, index) => {
    const said = saidSince(db, {
      workspaceId: place.workspaceId,
      reader: place.ownerMemberId,
      after,
    });
    const { text, shown } = transcript(db, place.workspaceId, said, nonce);
    shown.forEach((one, at) => {
      sources.set(`${index + 1}.${at + 1}`, one);
    });
    return `## ${index + 1}. ${names.get(place.workspaceId) ?? ""}\n${text}`;
  });
  const reading = answerSchema.parse(
    await askWithoutTools(deps, {
      workspaceId: first.workspaceId,
      agentMemberId: first.agentMemberId,
      userId,
      instructions: [
        translate(locale, "representative:model.outside", { nonce }),
        translate(locale, "representative:model.ask", { question: asked }),
      ].join("\n\n"),
      message: deps.vault.mask(parts.join("\n\n")),
      schema: answerSchema,
      locale,
      signal: () => AbortSignal.timeout(timeoutMs),
    }),
  );
  const seen = new Set<string>();
  const cited = reading.messages.flatMap((number) => {
    const one = sources.get(number.replace(/[[\]\s]/g, ""));
    if (!one || seen.has(one.threadId)) return [];
    seen.add(one.threadId);
    return [
      {
        workspaceId: one.place.channel.workspaceId,
        threadId: one.threadId,
        place: placeName(one.place),
      },
    ];
  });
  return { answer: reading.answer, sources: cited.slice(0, maxSources) };
}

type Where = ToollessDeps & {
  runId: string;
  workspaceId: string;
  agentMemberId: string;
  threadId: string;
};

/**
 * The owner whose workspaces the agent may tell about: only in its private
 * conversation with them, and only if they chose it to represent them.
 */
export function representedIn(
  db: Database,
  job: Pick<Where, "runId" | "agentMemberId" | "threadId">,
): string | null {
  const owner = ownerOfMember(db, job.agentMemberId);
  if (owner === null || !isOwnPrivateThread(db, job.threadId)) return null;
  if (!actsForOwner(db, job)) return null;
  const found = representativeOf(db, owner);
  const followed = followedPlaces(db).some((one) => one.userId === owner);
  const itself = seatOf(db, job.agentMemberId)?.agentId === found?.agentId;
  return found && followed && itself ? owner : null;
}

export async function askSpacesTool(
  where: Where,
  input: unknown,
): Promise<{ text: string; failed: boolean }> {
  const { db } = where;
  const locale = workspaceLocale(db, where.workspaceId);
  const owner = representedIn(db, where);
  const verdict = authorize({
    action: "owner.report",
    actorMemberId: where.agentMemberId,
    targetMemberId: where.agentMemberId,
  });
  if (owner === null || verdict !== "allow") {
    return {
      text: translate(locale, "runs:model.refusedByRule"),
      failed: true,
    };
  }
  const { question: asked } = z.object({ question }).parse(input);
  const { answer, sources } = await askSpaces(where, owner, asked);
  const cited = sources.map((one) => one.place).join(", ");
  return { text: cited ? `${answer}\n(${cited})` : answer, failed: false };
}
