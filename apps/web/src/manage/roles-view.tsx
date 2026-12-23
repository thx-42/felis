import { hasRight, type SidebarMember } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { skin } from "../kit/hue.ts";
import { groupHue } from "../org/group-hue.ts";
import { errorText } from "../settings/errors.ts";
import { MemberRights } from "./member-rights.tsx";
import { NewRoleDialog } from "./new-role.tsx";
import { type People, useChangeRoles } from "./queries.ts";
import { RolePane } from "./role-pane.tsx";
import { type Picked, RoleStairs } from "./role-stairs.tsx";

/** The two steps that are no role: the owner, and those who hold none. */
function FixedStep({ step }: { step: "owner" | "everyone" }) {
  const { t } = useTranslation("manage");
  return (
    <div className="m-rph">
      <h2 className="m-rnm m-0">{t(`roles.${step}`)}</h2>
      <p className="m-phr m-rp">{t(`phrase.${step}`)}</p>
    </div>
  );
}

/** A face pressed: what it may do, and the roles to give or take. */
function Seen({
  people,
  member,
  change,
  onClose,
}: {
  people: People;
  member: SidebarMember;
  change: ReturnType<typeof useChangeRoles>;
  onClose: () => void;
}) {
  return (
    <>
      <MemberRights
        people={people}
        member={member}
        disabled={change.isPending}
        onGive={(roleId, held) =>
          change.mutate({
            kind: held ? "give" : "take",
            roleId,
            memberId: member.id,
          })
        }
        onClose={onClose}
      />
      {change.error ? (
        <p role="alert" className="m-formerr">
          {errorText(change.error)}
        </p>
      ) : null}
    </>
  );
}

/** Every role as stairs, and below them the one chosen, or a face's rights. */
export function RolesView({
  workspaceId,
  people,
  roleId,
  onChoose,
}: {
  workspaceId: string;
  people: People;
  /** From the address; the highest role without one. */
  roleId: string | undefined;
  onChoose: (roleId: string | undefined) => void;
}) {
  const { t } = useTranslation("manage");
  const change = useChangeRoles(workspaceId);
  const [creating, setCreating] = useState(false);
  const [seen, setSeen] = useState<string>();
  const [step, setStep] = useState<"owner" | "everyone">();
  const { roles } = people.book;
  const role = roles.find((one) => one.id === roleId) ?? roles[0];
  const member = people.members.find((one) => one.id === seen);
  const canManage = hasRight(people.book, people.self, "roles");
  const picked: Picked | undefined = step
    ? { step }
    : role && { role: role.id };
  const pick = (next: Picked) => {
    setSeen(undefined);
    setStep("step" in next ? next.step : undefined);
    if ("role" in next) onChoose(next.role);
  };
  return (
    <div
      className="m-rls"
      style={skin({ h: role && !step ? groupHue[role.color] : 275 })}
    >
      <RoleStairs
        people={people}
        picked={member ? undefined : picked}
        seen={seen}
        onPick={pick}
        onSee={(id) => setSeen(id === seen ? undefined : id)}
        onMove={(id, beforeId) =>
          change.mutate({ kind: "move", roleId: id, beforeId })
        }
        onNew={canManage ? () => setCreating(true) : undefined}
      />
      {member ? (
        <Seen
          people={people}
          member={member}
          change={change}
          onClose={() => setSeen(undefined)}
        />
      ) : step ? (
        <FixedStep step={step} />
      ) : role ? (
        <RolePane key={role.id} people={people} role={role} change={change} />
      ) : (
        <p className="m-hint2">{t("roles.empty")}</p>
      )}
      {canManage ? (
        <button
          type="button"
          className="m-bt w-full"
          data-glow="roles"
          onClick={() => setCreating(true)}
        >
          {t("newRole.from")}
        </button>
      ) : null}
      {creating ? (
        <NewRoleDialog
          workspaceId={workspaceId}
          onCreated={(id) => id && pick({ role: id })}
          onClose={() => setCreating(false)}
        />
      ) : null}
    </div>
  );
}
