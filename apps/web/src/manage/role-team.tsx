import {
  hasRight,
  type Role,
  roleRights,
  teamOf,
  type UpdateRole,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Icon } from "../kit/icon.tsx";
import { Setting } from "../org/agent-place.tsx";
import { Select } from "../ui/select.tsx";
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
    <section>
      <Box title={t("rights.title")}>
        {roleRights
          .filter((right) => !(role.team && right === "agents"))
          .map((right) => (
            <Setting
              key={right}
              name={t(`rights.${right}.name`)}
              hint={t(`rights.${right}.hint`)}
            >
              {hasRight(book, self, right) ? (
                <Switch
                  label={t(`rights.${right}.name`)}
                  checked={role.rights[right]}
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
                  <Icon name="lock" />
                </span>
              )}
            </Setting>
          ))}
      </Box>
    </section>
  );
}

/** Whether the role is a team, and who leads it. */
export function RoleTeam({ people, role, disabled, onChange }: Props) {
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
    <section>
      <Box title={t("team.title")}>
        <Setting
          name={t("team.is")}
          hint={
            busy
              ? t("team.busy", {
                  name: people.nameOf(busy.id),
                  team: busy.team?.name ?? "",
                })
              : t(agents.length === 0 ? "team.none" : "team.hint")
          }
        >
          {busy ? null : (
            <Switch
              label={t("team.is")}
              checked={role.team}
              disabled={disabled || (!role.team && agents.length === 0)}
              onChange={(team) => onChange({ team })}
            />
          )}
        </Setting>
        {role.team ? (
          <Setting name={t("chief.label")}>
            <Select
              label={t("chief.label")}
              placeholder={t("chief.none")}
              value={role.chiefMemberId ?? ""}
              disabled={disabled || agents.length === 0}
              options={agents.map((id) => ({ id, label: people.nameOf(id) }))}
              onChange={(chiefMemberId) => onChange({ chiefMemberId })}
              className="w-44 flex-none"
            />
          </Setting>
        ) : null}
      </Box>
    </section>
  );
}
