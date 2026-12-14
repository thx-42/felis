import { entersRoom, hasRight, isOwner, rolesOf } from "@felis/shared";
import { useRef } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { columnsClass } from "./frame.tsx";
import { icons } from "./icons.ts";
import { IconBadge, Line, LineText, Part, Preview, Rows } from "./parts.tsx";
import { closedEntry, type RoomPageProps } from "./room-draft.ts";
import { Dot } from "./room-principal.tsx";
import { AddSubject, type Subject, useSubjectFace } from "./subject.tsx";

function Openness({ people, room, set }: RoomPageProps) {
  const { t } = useTranslation("manage");
  // Opening then closing again finds the same people.
  const last = useRef(room.entry);
  if (room.entry) last.current = room.entry;
  const choose = (closed: boolean) =>
    set({
      entry: closed
        ? (last.current ?? closedEntry(people, room.principal))
        : null,
    });
  return (
    <div className="grid gap-3 md:grid-cols-2">
      {([false, true] as const).map((closed) => {
        const on = (room.entry !== null) === closed;
        const kind = closed ? "closed" : "open";
        return (
          <label
            key={kind}
            className={cn(
              "flex cursor-pointer items-center gap-3 rounded-lg border p-4 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent",
              on
                ? "border-accent bg-accent-soft"
                : "border-line-2 bg-surface hover:bg-hover",
            )}
          >
            <input
              type="radio"
              name="room-entry"
              className="sr-only"
              checked={on}
              onChange={() => choose(closed)}
            />
            <LineIcon
              d={closed ? icons.lock : icons.everyone}
              className="size-4"
            />
            <LineText
              name={t(`access.${kind}.name`)}
              hint={t(`access.${kind}.hint`)}
            />
            <Dot on={on} />
          </label>
        );
      })}
    </div>
  );
}

function Entrants({ workspaceId, people, room, set }: RoomPageProps) {
  const { t } = useTranslation("manage");
  const faceOf = useSubjectFace(people);
  const { entry } = room;
  if (entry === null) {
    return (
      <Part title={t("access.who")}>
        <Rows>
          <Line
            face={<IconBadge icon="everyone" />}
            name={t("roles.everyone")}
            hint={t("access.everyoneHint")}
          />
        </Rows>
      </Part>
    );
  }
  const { book, members } = people;
  const inside: Subject[] = [
    ...entry.roleIds.map((id) => ({ kind: "group" as const, id })),
    ...entry.memberIds
      .filter((id) => !isOwner(book, id))
      .map((id) => ({ kind: "member" as const, id })),
  ];
  const change = (subject: Subject, on: boolean) => {
    const list = subject.kind === "group" ? "roleIds" : "memberIds";
    const rest = entry[list].filter((id) => id !== subject.id);
    set({ entry: { ...entry, [list]: on ? [...rest, subject.id] : rest } });
  };
  return (
    <Part
      title={t("access.who")}
      action={
        <AddSubject
          workspaceId={workspaceId}
          people={people}
          used={inside}
          onAdd={(subject) => change(subject, true)}
        />
      }
    >
      <Rows>
        {members
          .filter((member) => isOwner(book, member.id))
          .map((member) => (
            <Line
              key={member.id}
              face={<MemberAvatar member={member} size={32} />}
              name={member.displayName}
              hint={t("access.ownerHint")}
            />
          ))}
        {inside.map((subject) => {
          const { face, name, hint } = faceOf(subject);
          return (
            <Line
              key={`${subject.kind}:${subject.id}`}
              face={face}
              name={name}
              hint={hint}
            >
              <button
                type="button"
                className="icon-btn max-md:size-[var(--touch)]"
                aria-label={t("removeNamed", { name })}
                title={t("removeNamed", { name })}
                onClick={() => change(subject, false)}
              >
                <LineIcon d={icons.cross} className="size-4" />
              </button>
            </Line>
          );
        })}
      </Rows>
    </Part>
  );
}

/** Who sees the room, and what that comes to, name by name. */
export function RoomAccess(props: RoomPageProps) {
  const { t } = useTranslation("manage");
  const { people, room } = props;
  const { book, members } = people;
  const { entry } = room;
  const why = (id: string): string => {
    if (!entersRoom(book, entry, id)) return t("access.unseen");
    if (isOwner(book, id)) return t("roles.owner");
    if (entry === null || entry.memberIds.includes(id)) return "";
    if (hasRight(book, id, "rooms")) return t("access.manager");
    return rolesOf(book, id)
      .filter((role) => entry.roleIds.includes(role.id))
      .map((role) => role.name)
      .join(", ");
  };
  const rows = members
    .map((member) => ({
      id: member.id,
      face: <MemberAvatar member={member} size={28} />,
      name: member.displayName,
      note: why(member.id),
      on: entersRoom(book, entry, member.id),
    }))
    .sort((a, b) => Number(b.on) - Number(a.on));
  return (
    <>
      <Openness {...props} />
      <div className={columnsClass}>
        <Entrants {...props} />
        <Preview
          title={t("access.seen", {
            count: rows.filter((row) => row.on).length,
            total: rows.length,
          })}
          rows={rows}
        />
      </div>
    </>
  );
}
