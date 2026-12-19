import type { GoalDetail, SidebarMember } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Markdown } from "../chat/markdown.tsx";
import { Byline } from "../chat/message-frame.tsx";
import { usePinnedScroll } from "../chat/pinned-scroll.ts";
import { Button } from "../ui/button.tsx";
import { GoalAsk } from "./goal-ask.tsx";
import type { useGoalAction } from "./goal-queries.ts";
import { isGoing, rootPart } from "./goal-state.ts";

type Action = ReturnType<typeof useGoalAction>;

/** The human's word to the team. */
function Say({ action }: { action: Action }) {
  const { t } = useTranslation("goals");
  const [text, setText] = useState("");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (body) {
      action.mutate({ kind: "say", body }, { onSuccess: () => setText("") });
    }
  };
  return (
    <form
      className="flex flex-none gap-2 border-t border-line p-4"
      onSubmit={submit}
    >
      <input
        className="input min-w-0 flex-1 max-md:min-h-[var(--touch)]"
        aria-label={t("say")}
        placeholder={t("say")}
        value={text}
        maxLength={8000}
        onChange={(event) => setText(event.target.value)}
      />
      <Button type="submit" disabled={!text.trim() || action.isPending}>
        {t("send")}
      </Button>
    </form>
  );
}

/** The discussion of the agents, what they ask, and a place to step in. */
export function GoalTalk({
  workspaceId,
  goal,
  members,
  action,
  embedded = false,
}: {
  workspaceId: string;
  goal: GoalDetail;
  members: readonly SidebarMember[];
  action: Action;
  /** Inside a column that scrolls as a whole, after the result. */
  embedded?: boolean;
}) {
  const { t } = useTranslation("goals");
  const { scrollRef, contentRef, onScroll } = usePinnedScroll();
  const asking = goal.parts.filter((part) => part.asks);
  return (
    <>
      {embedded ? null : (
        <h2 className="h2 flex-none px-5 pt-5 pb-2 max-md:hidden">
          {t("talk")}
        </h2>
      )}
      <section
        ref={scrollRef}
        onScroll={onScroll}
        aria-label={t("talk")}
        className={
          embedded
            ? "flex flex-col gap-4"
            : "min-h-0 flex-1 overflow-y-auto px-5 py-3"
        }
      >
        <div ref={contentRef} className="flex flex-col gap-4">
          {goal.messages.length === 0 ? (
            <p className="t3 text-[13px]">{t("talkEmpty")}</p>
          ) : null}
          {goal.messages.map((one) => {
            const member = members.find((entry) => entry.id === one.memberId);
            return (
              <article
                key={one.id}
                className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3"
              >
                <MemberAvatar member={member} size={30} />
                <div className="min-w-0">
                  <Byline member={member} at={one.at} />
                  <Markdown text={one.body} />
                </div>
              </article>
            );
          })}
        </div>
      </section>
      {asking.map((part) => {
        const member = members.find((one) => one.id === part.memberId);
        if (!part.asks) return null;
        return part.asks.mine ? (
          <GoalAsk
            key={part.id}
            workspaceId={workspaceId}
            threadId={part.asks.threadId}
            member={member}
          />
        ) : (
          <p key={part.id} className="t2 flex-none px-5 pb-3 text-[13px]">
            {t("ask.others", { name: member?.displayName ?? "" })}
          </p>
        );
      })}
      {goal.mayManage && isGoing(rootPart(goal).status) ? (
        <Say action={action} />
      ) : null}
    </>
  );
}
