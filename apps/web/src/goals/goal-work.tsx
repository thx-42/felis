import type {
  GoalDetail,
  GoalPart,
  Message,
  Run,
  SidebarMember,
  ThreadState,
  ToolCall,
} from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Markdown } from "../chat/markdown.tsx";
import { threadQuery } from "../chat/thread-query.ts";
import { ToolLine } from "../chat/tool-line.tsx";
import { currentLocale } from "../i18n/i18n.ts";
import { errorText } from "../settings/errors.ts";

type Entry = { at: string } & (
  | { kind: "tool"; call: ToolCall; steps: ToolCall[] }
  | { kind: "said"; message: Message }
);

export type Turn = { run: Run; entries: Entry[] };

/** An agent's turns, oldest first: its tools and its words, in the order they came. */
export function turnsOf(state: ThreadState): Turn[] {
  return [...state.runs]
    .sort((a, b) => (a.startedAt ?? "").localeCompare(b.startedAt ?? ""))
    .map((run) => {
      const calls = state.toolCalls.filter((call) => call.runId === run.id);
      const entries: Entry[] = [
        ...calls
          .filter((call) => call.parentId === undefined)
          .map((call) => ({
            kind: "tool" as const,
            at: call.startedAt,
            call,
            steps: calls.filter((step) => step.parentId === call.id),
          })),
        ...state.messages
          .filter((message) => message.runId === run.id && message.bodyMd)
          .map((message) => ({
            kind: "said" as const,
            at: message.createdAt,
            message,
          })),
      ];
      return { run, entries: entries.sort((a, b) => a.at.localeCompare(b.at)) };
    });
}

const hour = (at: string) =>
  new Date(at).toLocaleTimeString(currentLocale(), {
    hour: "2-digit",
    minute: "2-digit",
  });

function TurnView({ turn, number }: { turn: Turn; number: number }) {
  const { t } = useTranslation("goals");
  const { run, entries } = turn;
  return (
    <li className="m-gwt">
      <small>
        {t("work.turn", { number })}
        {run.startedAt ? ` · ${hour(run.startedAt)}` : null}
      </small>
      {entries.map((entry) =>
        entry.kind === "tool" ? (
          <ToolLine
            key={entry.call.id}
            call={entry.call}
            steps={entry.steps}
            from={run.agentMemberId}
          />
        ) : (
          <Markdown key={entry.message.id} text={entry.message.bodyMd} />
        ),
      )}
      {run.status === "running" ? (
        run.text ? (
          <Markdown text={run.text} streaming />
        ) : (
          <p className="m-hint2 text-left!">{t("work.thinking")}</p>
        )
      ) : null}
    </li>
  );
}

function AgentWork({
  threadId,
  part,
  member,
  named,
}: {
  threadId: string;
  part: GoalPart;
  member: SidebarMember | undefined;
  named: boolean;
}) {
  const { t } = useTranslation(["goals", "common"]);
  const { data, error } = useQuery({
    ...threadQuery(threadId),
    refetchInterval: part.working ? 2_000 : 15_000,
  });
  return (
    <section>
      {named ? (
        <h3 className="m-flx m-gwn">
          <MemberAvatar member={member} size={26} writing={part.working} />
          {member?.displayName}
        </h3>
      ) : null}
      {data ? (
        <ol className="m-gwk">
          {turnsOf(data).map((turn, index) => (
            <TurnView key={turn.run.id} turn={turn} number={index + 1} />
          ))}
        </ol>
      ) : (
        <p role={error ? "alert" : undefined} className="m-emp">
          {error ? errorText(error) : t("common:loading")}
        </p>
      )}
    </section>
  );
}

/** What each agent did, turn by turn: the tools it used, opened to see what came back. */
export function GoalWork({
  goal,
  members,
}: {
  goal: GoalDetail;
  members: readonly SidebarMember[];
}) {
  const { t } = useTranslation("goals");
  const shown = goal.parts.flatMap((part) =>
    part.workThreadId === null ? [] : [{ part, threadId: part.workThreadId }],
  );
  if (shown.length === 0) {
    const started = goal.turnsUsed > 0;
    return (
      <p className="m-emp">{t(started ? "work.private" : "work.empty")}</p>
    );
  }
  return (
    <div className="grid gap-[21px]">
      {shown.map(({ part, threadId }) => (
        <AgentWork
          key={part.id}
          part={part}
          threadId={threadId}
          member={members.find((one) => one.id === part.memberId)}
          named={goal.parts.length > 1}
        />
      ))}
    </div>
  );
}
