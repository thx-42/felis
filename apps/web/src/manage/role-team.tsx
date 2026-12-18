import {
  type ChiefMay,
  chiefPowers,
  hasRight,
  type Role,
  roleRights,
  teamOf,
  type UpdateRole,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { GroupHead, SetCard } from "../settings/kit.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { Select } from "../ui/select.tsx";
import { icons } from "./icons.ts";
import { Line, Switch } from "./parts.tsx";
import type { People } from "./queries.ts";

type Props = {
  people: People;
  role: Role;
  disabled: boolean;
  onChange: (change: UpdateRole) => void;
};

/** What the role lets its members do in the workspace; one gives only what one has. */
export function RoleRights({ people, role, disabled, onChange }: Props) {
  const { t } = useTranslation("manage");
  const { book, self } = people;
  return (
    <section className="flex flex-col">
      <GroupHead title={t("rights.title")} />
      <SetCard className="min-h-0 gap-0 divide-y divide-line p-1.5">
        {roleRights
          .filter((right) => !(role.team && right === "agents"))
          .map((right) => (
            <Line
              key={right}
              name={t(`rights.${right}.name`)}
              hint={t(`rights.${right}.hint`)}
            >
              {hasRight(book, self, right) ? (
                <Switch
                  label={t(`rights.${right}.name`)}
                  on={role.rights[right]}
                  disabled={disabled}
                  onChange={(on) => onChange({ rights: { [right]: on } })}
                />
              ) : (
                <span
                  role="img"
                  title={t("rights.notHeld")}
                  aria-label={t("rights.notHeld")}
                  className="text-ink-3"
                >
                  <LineIcon d={icons.lock} className="size-4" />
                </span>
              )}
            </Line>
          ))}
      </SetCard>
    </section>
  );
}

const powers = ["create", "update", "delete"] as const;

/** What the chief does to its team's agents: alone, with a yes, or not at all. */
function ChiefPowers({ people, role, disabled, onChange }: Props) {
  const { t } = useTranslation("manage");
  return (
    <section className="flex flex-col">
      <GroupHead
        title={t("chief.may", { name: people.nameOf(role.chiefMemberId) })}
      />
      <SetCard className="min-h-0 gap-0 divide-y divide-line p-1.5">
        {powers.map((power) => (
          <Line key={power} name={t(`chief.${power}`)}>
            <Select
              label={t(`chief.${power}`)}
              value={role.chiefMay[power]}
              disabled={disabled}
              options={chiefPowers.map((id) => ({
                id,
                label: t(`chief.power.${id}`),
              }))}
              onChange={(value) =>
                onChange({
                  chiefMay: { [power]: value } as Partial<ChiefMay>,
                })
              }
              className="w-44 flex-none"
            />
          </Line>
        ))}
      </SetCard>
      <p className="mt-2 text-[13px] text-ink-3">{t("chief.others")}</p>
    </section>
  );
}

/** Whether the role is a team, who leads it, and what that one may do. */
export function RoleTeam(props: Props) {
  const { people, role, disabled, onChange } = props;
  const { t } = useTranslation("manage");
  const { book } = people;
  const agents = role.memberIds.filter((id) =>
    book.members.some((one) => one.agent && one.id === id),
  );
  // An agent has one team: it would have to leave the other first.
  const busy = role.team
    ? undefined
    : agents.map((id) => ({ id, team: teamOf(book, id) })).find((x) => x.team);
  return (
    <>
      <section className="flex flex-col">
        <GroupHead title={t("team.title")} />
        <SetCard className="min-h-0 gap-0 divide-y divide-line p-1.5">
          <Line
            name={t("team.is")}
            hint={
              busy
                ? t("team.busy", {
                    name: people.nameOf(busy.id),
                    team: busy.team?.name ?? "",
                  })
                : t("team.hint")
            }
          >
            {busy ? null : (
              <Switch
                label={t("team.is")}
                on={role.team}
                disabled={disabled}
                onChange={(team) => onChange({ team })}
              />
            )}
          </Line>
          {role.team ? (
            <Line name={t("chief.label")}>
              <Select
                label={t("chief.label")}
                placeholder={t("chief.none")}
                value={role.chiefMemberId ?? ""}
                disabled={disabled || agents.length === 0}
                options={agents.map((id) => ({ id, label: people.nameOf(id) }))}
                onChange={(chiefMemberId) => onChange({ chiefMemberId })}
                className="w-44 flex-none"
              />
            </Line>
          ) : null}
        </SetCard>
      </section>
      {role.team && role.chiefMemberId ? <ChiefPowers {...props} /> : null}
    </>
  );
}
