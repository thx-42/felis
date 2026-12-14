import {
  entersRoom,
  isOwner,
  type RoomGrant,
  type RoomRights,
  type RoomSettings,
  rankOf,
  rightsInRoom,
  roleRank,
  usualRights,
} from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { icons } from "./icons.ts";
import { LineText, Tick } from "./parts.tsx";
import type { People } from "./queries.ts";
import { type RoomPageProps, sameSubject, withRight } from "./room-draft.ts";
import { AddSubject, type Subject, useSubjectFace } from "./subject.tsx";

const rights = ["write", "upload", "manage"] as const;
const everyone = { kind: "role", id: "everyone" } as const;
const all: RoomRights = { write: true, upload: true, manage: true };

/** On a phone the three rights go under the name, each with its own word. */
const gridClass =
  "grid grid-cols-3 items-center gap-x-1 gap-y-1.5 px-3.5 py-2.5 md:min-h-14 md:grid-cols-[minmax(0,1fr)_repeat(3,112px)_44px] md:gap-0 md:py-1.5 md:pr-1.5";

function Heading({ children }: { children: ReactNode }) {
  return (
    <p className="bg-panel px-3.5 pt-2 pb-1.5 text-[13px] text-ink-3">
      {children}
    </p>
  );
}

function Row({
  face,
  name,
  hint,
  values,
  dim = false,
  onChange,
  onRemove,
}: {
  face: ReactNode;
  name: string;
  hint: string;
  values: RoomRights;
  /** Set for someone who does not enter the room. */
  dim?: boolean;
  onChange?: ((change: Partial<RoomRights>) => void) | undefined;
  onRemove?: (() => void) | undefined;
}) {
  const { t } = useTranslation("manage");
  return (
    <div className={cn(gridClass, "relative", onChange && "hover:bg-hover")}>
      <div className="flex min-w-0 items-center gap-3 max-md:col-span-3 max-md:pr-10">
        {face}
        <LineText name={name} hint={hint} />
      </div>
      {rights.map((right) => (
        <div
          key={right}
          className={cn(
            "flex items-center md:justify-center max-md:-ml-2.5",
            dim && "opacity-40",
          )}
        >
          <Tick
            label={`${t(`permissions.${right}`)} : ${name}`}
            on={values[right]}
            disabled={onChange === undefined}
            onChange={(on) => onChange?.({ [right]: on })}
          />
          <span className="text-[13px] text-ink-2 md:hidden">
            {t(`permissions.${right}`)}
          </span>
        </div>
      ))}
      {onRemove ? (
        <button
          type="button"
          aria-label={t("removeNamed", { name })}
          title={t("removeNamed", { name })}
          onClick={onRemove}
          className="icon-btn max-md:absolute max-md:top-2.5 max-md:right-2 md:justify-self-center"
        >
          <LineIcon d={icons.cross} className="size-4" />
        </button>
      ) : null}
    </div>
  );
}

/** What someone or a role above oneself may do is not one's to change. */
function isAbove({ book, self }: People, { kind, id }: Subject): boolean {
  if (kind === "role" || isOwner(book, self)) return false;
  const rank = kind === "group" ? roleRank(book, id) : rankOf(book, id);
  return rank < rankOf(book, self);
}

/** Whether the member, or at least one holder of the role, enters the room. */
function subjectEnters(
  { book }: People,
  entry: RoomSettings["entry"],
  { kind, id }: Subject,
): boolean {
  if (kind === "role" || entry === null) return true;
  if (kind === "member") return entersRoom(book, entry, id);
  const role = book.roles.find((one) => one.id === id);
  return (
    entry.roleIds.includes(id) ||
    (role?.memberIds.some((one) => entersRoom(book, entry, one)) ?? false)
  );
}

/** One grant's row: what it sets, whether it applies, who may change it. */
function GrantRow({
  people,
  room,
  set,
  grant,
}: Omit<RoomPageProps, "workspaceId"> & { grant: RoomGrant }) {
  const { t } = useTranslation("manage");
  const look = useSubjectFace(people)(grant);
  const inside = subjectEnters(people, room.entry, grant);
  const { grants } = room;
  const locked = isAbove(people, grant);
  const removable = !locked && !sameSubject(grant, everyone);
  return (
    <Row
      face={look.face}
      name={look.name}
      hint={inside ? look.hint : t("principal.outside")}
      values={grant}
      dim={!inside}
      onChange={
        locked
          ? undefined
          : (change) => set({ grants: withRight(grants, grant, change) })
      }
      onRemove={
        removable
          ? () =>
              set({ grants: grants.filter((one) => !sameSubject(one, grant)) })
          : undefined
      }
    />
  );
}

function Owners({ people }: { people: People }) {
  const { t } = useTranslation("manage");
  return people.members
    .filter((member) => isOwner(people.book, member.id))
    .map((member) => (
      <Row
        key={member.id}
        face={<MemberAvatar member={member} size={32} />}
        name={member.displayName}
        hint={t("permissions.owner")}
        values={all}
      />
    ));
}

function Columns() {
  const { t } = useTranslation("manage");
  return (
    <div
      aria-hidden="true"
      className={cn(
        gridClass,
        "text-[13px] font-medium text-ink-2 max-md:hidden md:min-h-11",
      )}
    >
      <span>{t("permissions.who")}</span>
      {rights.map((right) => (
        <span key={right} className="text-center">
          {t(`permissions.${right}`)}
        </span>
      ))}
    </div>
  );
}

/** Who writes, sends files and manages: by default, by role, then by name. */
export function RoomPermissions({
  workspaceId,
  people,
  room,
  set,
}: RoomPageProps) {
  const { t } = useTranslation("manage");
  const { book } = people;
  const { grants } = room;
  const forAll = grants.find((one) => sameSubject(one, everyone)) ?? {
    ...everyone,
    ...usualRights,
  };
  // A new row starts from what the member, or everyone, can already do.
  const add = (subject: Subject) => {
    const { write, upload, manage } =
      subject.kind === "member"
        ? rightsInRoom(book, { ...room, entry: null }, subject.id)
        : forAll;
    set({ grants: withRight(grants, subject, { write, upload, manage }) });
  };
  const ofKind = (kind: RoomGrant["kind"]) =>
    grants.filter((one) => one.kind === kind && !sameSubject(one, everyone));
  const rows = (list: readonly RoomGrant[]) =>
    list.map((grant) => (
      <GrantRow
        key={`${grant.kind}:${grant.id}`}
        {...{ people, room, set, grant }}
      />
    ));
  const roles = ofKind("group").sort(
    (a, b) => roleRank(book, a.id) - roleRank(book, b.id),
  );
  const exceptions = ofKind("member");
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto max-w-[60ch] text-sm text-ink-2">
          {t("permissions.help")}
        </p>
        <AddSubject
          workspaceId={workspaceId}
          people={people}
          used={grants}
          onAdd={add}
        />
      </div>
      <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        <Columns />
        <Heading>{t("permissions.default")}</Heading>
        <Owners people={people} />
        {rows([forAll, ...ofKind("role")])}
        {roles.length > 0 ? <Heading>{t("permissions.roles")}</Heading> : null}
        {rows(roles)}
        {exceptions.length > 0 ? (
          <Heading>{t("permissions.exceptions")}</Heading>
        ) : null}
        {rows(exceptions)}
      </div>
    </section>
  );
}
