import type { GoalDetail, SidebarMember } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Markdown } from "../chat/markdown.tsx";
import { usePinnedScroll } from "../chat/pinned-scroll.ts";
import { currentLocale } from "../i18n/i18n.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { useMe } from "../onboarding/queries.ts";
import type { useGoalAction } from "./goal-queries.ts";
import { isGoing, rootPart } from "./goal-state.ts";
import { TurnsStrip } from "./goal-turns.tsx";

/** The hour for today, the day before it otherwise. */
function when(at: string): string {
  const date = new Date(at);
  const today = date.toDateString() === new Date().toDateString();
  return new Intl.DateTimeFormat(currentLocale(), {
    ...(today ? {} : { day: "numeric", month: "short" }),
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** The foot of a goal: its turns, and a word to its agents. */
export function GoalFoot({
  goal,
  members,
  action,
}: {
  goal: GoalDetail;
  members: readonly SidebarMember[];
  action: ReturnType<typeof useGoalAction>;
}) {
  const { t } = useTranslation("goals");
  const [text, setText] = useState("");
  const root = rootPart(goal);
  const chief = members.find((one) => one.id === root.memberId);
  const team = new Set(goal.parts.map((one) => one.memberId)).size > 1;
  const label = team
    ? t("say")
    : t("sayTo", { name: chief?.displayName ?? "" });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (body && !action.isPending)
      action.mutate({ kind: "say", body }, { onSuccess: () => setText("") });
  };
  return (
    <>
      <TurnsStrip goal={goal} />
      {goal.mayManage && isGoing(root.status) ? (
        <form className="m-askb" onSubmit={submit}>
          <MemberAvatar member={chief} size={30} />
          <input
            aria-label={label}
            placeholder={label}
            value={text}
            maxLength={8000}
            autoComplete="off"
            onChange={(event) => setText(event.target.value)}
          />
          <button
            type="submit"
            className="m-send2"
            aria-label={t("send")}
            disabled={action.isPending}
          >
            <Icon name="up" />
          </button>
        </form>
      ) : null}
    </>
  );
}

/** What the agents say to each other, and what a human told them. */
export function GoalTalk({
  goal,
  members,
}: {
  goal: GoalDetail;
  members: readonly SidebarMember[];
}) {
  const { t } = useTranslation("goals");
  const { scrollRef, contentRef, onScroll } = usePinnedScroll();
  const handle = useMe().data?.user.handle;
  return (
    <section
      ref={scrollRef}
      onScroll={onScroll}
      aria-label={t("talk")}
      className="m-gms"
    >
      <div ref={contentRef} className="grid gap-[13px]">
        {goal.messages.length === 0 ? (
          <p className="m-emp">{t("talkEmpty")}</p>
        ) : null}
        {goal.messages.map((one) => {
          const member = members.find((entry) => entry.id === one.memberId);
          const mine = member?.kind === "human" && member.handle === handle;
          return (
            <article key={one.id} className={cn("m-gm", mine && "m-mine2")}>
              {mine ? null : <MemberAvatar member={member} size={30} />}
              <span>
                <small>
                  {mine ? t("you") : member?.displayName}, {when(one.at)}
                </small>
                {mine ? one.body : <Markdown text={one.body} />}
              </span>
            </article>
          );
        })}
      </div>
    </section>
  );
}
