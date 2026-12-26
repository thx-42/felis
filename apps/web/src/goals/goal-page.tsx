import type { GoalDetail, SidebarMember } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { MentionsProvider } from "../chat/mentions.tsx";
import { Dither, IconButton } from "../kit/bits.tsx";
import { Segmented } from "../kit/controls.tsx";
import { useDesktop } from "../kit/device.ts";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { Studio } from "../kit/studio.tsx";
import { useOrg } from "../org/org-queries.ts";
import { errorText } from "../settings/errors.ts";
import { GoalAct, hasAct } from "./goal-act.tsx";
import {
  Criteria,
  GoalStateLabel,
  inChargeName,
  memberHue,
} from "./goal-bits.tsx";
import { GoalDeals } from "./goal-deals.tsx";
import { EditGoal } from "./goal-dialogs.tsx";
import { GoalResult } from "./goal-done.tsx";
import { GoalLinks } from "./goal-follow.tsx";
import { PauseButton } from "./goal-pan.tsx";
import { useGoal, useGoalAction } from "./goal-queries.ts";
import { isGoing, isOver, rootPart, summaryOf } from "./goal-state.ts";
import { StopGoal } from "./goal-stop.tsx";
import { GoalFoot, GoalTalk } from "./goal-talk.tsx";
import { GoalTeam } from "./goal-team.tsx";
import { GoalWork } from "./goal-work.tsx";

type Action = ReturnType<typeof useGoalAction>;
type Props = {
  workspaceId: string;
  goal: GoalDetail;
  members: readonly SidebarMember[];
  action: Action;
};

const parts = ["team", "talk", "work", "criteria"] as const;
type PartName = (typeof parts)[number];

/** What is wanted, who has it, and what it waits for. */
function Top({ workspaceId, goal, members, action }: Props) {
  const { t } = useTranslation("goals");
  const groups = useOrg(workspaceId).data?.groups ?? [];
  const root = rootPart(goal);
  const name = inChargeName(
    { groupId: goal.groupId, memberId: root.memberId },
    members,
    groups,
  );
  const done = root.status === "done";
  return (
    <div className="m-gtop">
      <p className="m-gob">{root.objective}</p>
      <p className="m-gmt">
        {goal.groupId ? t("byTeam", { name }) : t("alone", { name })}
        {goal.effort
          ? ` · ${t("effortLine", {
              effort: t(`form.efforts.${goal.effort}`),
            })}`
          : null}
      </p>
      <GoalLinks workspaceId={workspaceId} goal={goal} />
      {hasAct(goal, members) ? (
        <div className="m-pan m-gcd" style={skin({ h: done ? 140 : 75 })}>
          {done ? <Dither /> : null}
          <GoalAct {...{ workspaceId, goal, members, action }} whole={false} />
        </div>
      ) : action.error ? (
        <p role="alert" className="m-err">
          {errorText(action.error)}
        </p>
      ) : null}
    </div>
  );
}

/** Its team, what they say, and what says it is reached: side by side, or one at a time. */
function useParts({ goal, members, action }: Props) {
  const { t } = useTranslation("goals");
  const root = rootPart(goal);
  const { report } = root;
  const done = root.status === "done" && report !== null;
  const talks = goal.messages.length > 0;
  const heading = (text: string) => <h2 className="m-gh">{text}</h2>;
  const content: Record<PartName, ReactNode> = {
    team: (
      <>
        {heading(t("team"))}
        <GoalTeam {...{ goal, members, action }} />
      </>
    ),
    talk: (
      <>
        {done ? <GoalResult report={report} /> : null}
        {done && !talks ? null : (
          <>
            {done ? heading(t("talk")) : null}
            <GoalTalk goal={goal} members={members} />
          </>
        )}
      </>
    ),
    work: <GoalWork goal={goal} members={members} />,
    criteria: (
      <>
        {heading(t("reachedWhen"))}
        <Criteria list={root.criteria} />
        <p className="m-hint2 text-left!">{t("checkedBy")}</p>
        <h2 className="m-gh mt-[22px]!">{t("deals")}</h2>
        <GoalDeals {...{ goal, members, action }} />
      </>
    ),
  };
  const labels = {
    team: t("team"),
    talk: t(done ? "result" : "talk"),
    work: t("work.title"),
    criteria: t("criteriaTab"),
  };
  // Alone, an agent talks to nobody: what it does is what there is to see.
  const first: PartName =
    done || talks || goal.parts.length > 1 ? "talk" : "work";
  return { content, labels, done, first };
}

function Body(props: Props) {
  const { t } = useTranslation("goals");
  const desktop = useDesktop();
  const { content, labels, done, first } = useParts(props);
  const [chosen, setChosen] = useState<PartName>();
  const shown = chosen ?? (done ? "talk" : "team");
  const middle = chosen === "talk" || chosen === "work" ? chosen : first;
  if (desktop)
    return (
      <>
        <Top {...props} />
        <div className="m-g3c">
          <section>{content.team}</section>
          <section className={done || middle === "work" ? undefined : "m-gdi"}>
            <Segmented
              className="m-gmd"
              label={t("middle")}
              value={middle}
              options={(["talk", "work"] as const).map((id) => ({
                id,
                label: labels[id],
              }))}
              onChange={setChosen}
            />
            {content[middle]}
          </section>
          <section>{content.criteria}</section>
        </div>
      </>
    );
  return (
    <div className="m-gph2">
      <Top {...props} />
      <Segmented
        className="mb-4! flex!"
        label={t("goal")}
        value={shown}
        options={parts.map((id) => ({ id, label: labels[id] }))}
        onChange={setChosen}
      />
      {content[shown]}
    </div>
  );
}

/** What is done to a goal more rarely, out of the way. */
function More({
  workspaceId,
  goal,
  action,
}: {
  workspaceId: string;
  goal: GoalDetail;
  action: Action;
}) {
  const { t } = useTranslation("goals");
  const [open, setOpen] = useState(false);
  return (
    <>
      <IconButton name="gear" label={t("more")} onClick={() => setOpen(true)} />
      {open ? (
        <Sheet title={rootPart(goal).title} onClose={() => setOpen(false)}>
          <p className="mb-4 text-ink-2">{t("stopText")}</p>
          <EditGoal workspaceId={workspaceId} goal={goal} />
          <StopGoal action={action} className="m-bt w-full" />
        </Sheet>
      ) : null}
    </>
  );
}

function Actions({ workspaceId, goal, action }: Props) {
  const desktop = useDesktop();
  const root = rootPart(goal);
  const held = goal.paused === "turns" || goal.paused === "error";
  // Over, its own card says how it ended and how to ask for more.
  if (isOver(root.status)) return null;
  const steered = goal.mayManage && isGoing(root.status);
  return (
    <>
      {desktop ? (
        <GoalStateLabel goal={summaryOf(goal)} mine={goal.mayManage} />
      ) : null}
      {steered && !held ? (
        <PauseButton
          title={root.title}
          paused={goal.paused !== null}
          action={action}
          className="m-bt"
        />
      ) : null}
      {steered ? (
        <More workspaceId={workspaceId} goal={goal} action={action} />
      ) : null}
    </>
  );
}

function OpenGoal(props: Omit<Props, "action">) {
  const { workspaceId, goal, members } = props;
  const { t } = useTranslation("goals");
  const action = useGoalAction(workspaceId, goal.id);
  const root = rootPart(goal);
  const all = { ...props, action };
  return (
    <Studio
      hue={memberHue(members.find((one) => one.id === root.memberId))}
      back={
        <Link
          to="/w/$workspaceId/tasks"
          params={{ workspaceId }}
          aria-label={t("back")}
          className="m-round"
        >
          <Icon name="back" />
        </Link>
      }
      title={root.title}
      actions={<Actions {...all} />}
      foot={<GoalFoot {...{ goal, members, action }} />}
    >
      <Body {...all} />
    </Studio>
  );
}

/** A goal: its team, what they say and what they agreed on (D-232). */
export function GoalPage({
  workspaceId,
  goalId,
}: {
  workspaceId: string;
  goalId: string;
}) {
  const { t } = useTranslation("common");
  const { data: goal, error } = useGoal(workspaceId, goalId);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const groups = useOrg(workspaceId).data?.groups;
  if (!goal) {
    return (
      <p role={error ? "alert" : undefined} className="m-emp p-7">
        {error ? errorText(error) : t("loading")}
      </p>
    );
  }
  return (
    <MentionsProvider value={{ members, workspaceId, groups }}>
      <OpenGoal workspaceId={workspaceId} goal={goal} members={members} />
    </MentionsProvider>
  );
}
