import type { Org, OrgGroup, SidebarMember, UpdateGroup } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { NewGoalDialog } from "../goals/goal-dialogs.tsx";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { RoleColors, RoleName } from "../manage/role-fields.tsx";
import { errorText } from "../settings/errors.ts";
import { Select } from "../ui/select.tsx";
import { MemberFace } from "./agent-face.tsx";
import { pickClass, Setting } from "./agent-place.tsx";
import { Crew } from "./crew.tsx";
import { groupHue } from "./group-hue.ts";
import { useChangeOrg } from "./org-queries.ts";
import { bossOf, crewOf } from "./team-shape.ts";

type Change = ReturnType<typeof useChangeOrg>;
type Props = {
  workspaceId: string;
  group: OrgGroup;
  org: Org;
  members: readonly SidebarMember[];
  onAgent: (memberId: string) => void;
  onClose: () => void;
};

/** Its agents: what one presses is what changes on the server. */
function GroupCrew({ change, ...props }: Props & { change: Change }) {
  const { group, org, members } = props;
  const crew = crewOf(members, org, group);
  const place = (memberId: string, groupId: string | null) =>
    change.mutateAsync({
      kind: "place",
      memberId,
      body: { groupId, reportsTo: null },
    });
  const lead = (chiefMemberId: string) =>
    change.mutateAsync({
      kind: "update",
      groupId: group.id,
      body: { chiefMemberId },
    });
  // The change keeps its error, shown under the crew.
  const run = (work: Promise<unknown>) => void work.catch(() => undefined);
  return (
    <Crew
      crew={crew}
      others={members.filter(
        (one) =>
          one.kind === "agent" &&
          !one.nascent &&
          !one.personal &&
          !crew.includes(one),
      )}
      disabled={change.isPending}
      onChief={(id) => run(lead(id))}
      onAdd={(id) => run(place(id, group.id))}
      onRemove={(id, next) =>
        run(next ? lead(next).then(() => place(id, null)) : place(id, null))
      }
      onOpen={props.onAgent}
    />
  );
}

/** Whom the group answers to, its role, a goal for it, and its end. */
function GroupRows({
  change,
  onGoal,
  onDelete,
  ...props
}: Props & { change: Change; onGoal: () => void; onDelete: () => void }) {
  const { t } = useTranslation("rooms");
  const { workspaceId, group, org, members } = props;
  const crew = crewOf(members, org, group);
  const boss = bossOf(members, org, group.chiefMemberId);
  return (
    <div className="m-box">
      <Setting name={t("team.groupAnswersTo")}>
        <Select
          className={pickClass}
          label={t("team.groupAnswersTo")}
          value={boss?.id ?? ""}
          disabled={crew.length === 0}
          options={[
            { id: "", label: t("org.nobody") },
            ...members
              .filter((one) => !crew.includes(one))
              .map((one) => ({
                id: one.id,
                label: one.displayName,
                icon: <MemberFace member={one} size={24} />,
              })),
          ]}
          onChange={(id) =>
            change.mutate({
              kind: "update",
              groupId: group.id,
              body: { reportsTo: id || null },
            })
          }
        />
      </Setting>
      <button type="button" className="m-row" onClick={onGoal}>
        <span className="m-tx">
          {t("team.giveGoal")}
          <p>{t("team.goalHint", { name: crew[0]?.displayName ?? "" })}</p>
        </span>
        <Icon name="go" />
      </button>
      <Link
        to="/w/$workspaceId/org"
        params={{ workspaceId }}
        search={{ tab: "roles", role: group.id }}
        className="m-row text-inherit no-underline"
        onClick={props.onClose}
      >
        <span className="m-tx">
          {t("team.rights")}
          <p>{t("team.rightsHint")}</p>
        </span>
        <Icon name="go" />
      </Link>
      <button type="button" className="m-row" onClick={onDelete}>
        <span className="m-tx text-danger">
          {t("org.group.delete")}
          <p>{t("team.agentsStay")}</p>
        </span>
      </button>
    </div>
  );
}

/** One group: its agents first, then its name, colour and place. */
export function GroupSheet(props: Props) {
  const { t } = useTranslation("rooms");
  const { workspaceId, group, onClose } = props;
  const change = useChangeOrg(workspaceId);
  const [doing, setDoing] = useState<"goal" | "delete">();
  const update = (body: UpdateGroup) =>
    change.mutate({ kind: "update", groupId: group.id, body });
  const stop = () => setDoing(undefined);
  return (
    <>
      <Sheet
        label={group.name}
        title={
          <RoleName
            key={group.name}
            className="m-gnm"
            name={group.name}
            onRename={(name) => update({ name })}
          />
        }
        onClose={onClose}
      >
        <div
          className="grid gap-[13px]"
          style={skin({ h: groupHue[group.color] })}
        >
          <div>
            <GroupCrew {...props} change={change} />
          </div>
          <RoleColors
            value={group.color}
            onChange={(color) => update({ color })}
          />
          {change.error ? (
            <p role="alert" className="m-formerr">
              {errorText(change.error)}
            </p>
          ) : null}
          <GroupRows
            {...props}
            change={change}
            onGoal={() => setDoing("goal")}
            onDelete={() => setDoing("delete")}
          />
        </div>
      </Sheet>
      {doing === "goal" ? (
        <NewGoalDialog
          workspaceId={workspaceId}
          inCharge={`group:${group.id}`}
          onClose={stop}
        />
      ) : null}
      {doing === "delete" ? (
        <FormDialog
          danger
          title={t("org.group.deleteConfirm", { name: group.name })}
          submitLabel={t("org.group.delete")}
          state={change}
          onClose={stop}
          onSubmit={() =>
            change.mutate(
              { kind: "delete", groupId: group.id },
              { onSuccess: onClose },
            )
          }
        >
          <p className="text-sm text-ink-2">{t("team.agentsStay")}</p>
        </FormDialog>
      ) : null}
    </>
  );
}
