import { entersRoom, type RoomSettings, rightsInRoom } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { LineText, Part, RoleBadge, Rows } from "./parts.tsx";
import { answererOf, type RoomPageProps } from "./room-draft.ts";

type Principal = NonNullable<RoomSettings["principal"]>;

/** The round mark of a single choice. */
export function Dot({ on }: { on: boolean }) {
  return <span aria-hidden="true" className={cn("m-dotpick", on && "m-on")} />;
}

/** Who answers when a message names nobody: an agent, or a team by its chief. */
export function RoomPrincipal({ people, room, set }: RoomPageProps) {
  const { t } = useTranslation("manage");
  const { book, members } = people;
  const row = (
    principal: Principal,
    look: { face: ReactNode; name: string; hint: string },
  ) => {
    const answers = answererOf(people, principal);
    const can =
      answers !== undefined && rightsInRoom(book, room, answers).write;
    const on =
      room.principal?.kind === principal.kind &&
      room.principal.id === principal.id;
    const why =
      answers === undefined
        ? t("principal.noChief")
        : entersRoom(book, room.entry, answers)
          ? t("principal.mute")
          : t("principal.outside");
    return (
      <label
        key={principal.id}
        className={cn("m-row m-pick", on && "m-on", !can && "m-dim")}
      >
        <input
          type="radio"
          name="room-principal"
          className="sr-only"
          checked={on}
          disabled={!can}
          onChange={() => set({ principal })}
        />
        {look.face}
        <LineText name={look.name} hint={can ? look.hint : why} />
        <Dot on={on} />
      </label>
    );
  };
  const teams = book.roles.filter((role) => role.team);
  return (
    <>
      <p className="m-shp">{t("principal.help")}</p>
      <Part title={t("principal.agents")}>
        <Rows>
          {members
            .filter((member) => member.kind === "agent")
            .map((member) =>
              row(
                { kind: "agent", id: member.id },
                {
                  face: <MemberAvatar member={member} size={32} />,
                  name: member.displayName,
                  hint: member.title || member.description || "",
                },
              ),
            )}
        </Rows>
      </Part>
      <Part title={t("principal.teams")}>
        {teams.length === 0 ? (
          <p className="m-none">{t("principal.noTeam")}</p>
        ) : (
          <Rows>
            {teams.map((team) =>
              row(
                { kind: "team", id: team.id },
                {
                  face: <RoleBadge role={team} />,
                  name: team.name,
                  hint: t("principal.chiefAnswers", {
                    name: people.nameOf(team.chiefMemberId),
                  }),
                },
              ),
            )}
          </Rows>
        )}
      </Part>
    </>
  );
}
