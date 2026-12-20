import {
  hasRight,
  type PersonCode,
  rankOf,
  rolesOf,
  type SidebarMember,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ProfileCard } from "../app-views/profile-card.tsx";
import { useStatuses } from "../presence/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";
import { AddPersonDialog, PersonCodeDialog } from "./add-person-dialog.tsx";
import { SettingsPane } from "./frame.tsx";
import { icons } from "./icons.ts";
import { MemberLine } from "./member-line.tsx";
import { Rows } from "./parts.tsx";
import { type People, useChangeRoles, useNewPersonCode } from "./queries.ts";

const kinds = ["all", "human", "agent"] as const;
type Kind = (typeof kinds)[number];

/** The members whose name or a role's name holds the text, the highest first. */
export function membersFound(
  { book, members }: Pick<People, "book" | "members">,
  kind: Kind,
  text: string,
): SidebarMember[] {
  const wanted = text.trim().toLocaleLowerCase();
  const names = (member: SidebarMember) => [
    member.displayName,
    member.handle,
    ...rolesOf(book, member.id).map((role) => role.name),
  ];
  return members
    .filter(
      (member) =>
        (kind === "all" || member.kind === kind) &&
        names(member).some((name) => name.toLocaleLowerCase().includes(wanted)),
    )
    .sort((a, b) => rankOf(book, a.id) - rankOf(book, b.id));
}

function MemberFilters({
  text,
  onText,
  kind,
  onKind,
}: {
  text: string;
  onText: (text: string) => void;
  kind: Kind;
  onKind: (kind: Kind) => void;
}) {
  const { t } = useTranslation("manage");
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      <span className="relative min-w-0 flex-1 sm:max-w-[320px]">
        <LineIcon
          d={icons.search}
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-ink-3"
        />
        <Input
          type="search"
          aria-label={t("members.search")}
          placeholder={t("members.search")}
          value={text}
          onChange={(event) => onText(event.target.value)}
          className="pl-9"
        />
      </span>
      <fieldset aria-label={t("members.filter")} className="seg">
        {kinds.map((one) => (
          <button
            key={one}
            type="button"
            aria-pressed={kind === one}
            className={kind === one ? "on" : ""}
            onClick={() => onKind(one)}
          >
            {t(`members.kind.${one}`)}
          </button>
        ))}
      </fieldset>
    </div>
  );
}

function AddPersonButton({ onAdd }: { onAdd: () => void }) {
  const { t } = useTranslation("manage");
  return (
    <Button size="sm" onClick={onAdd}>
      <PlusIcon />
      {t("members.add")}
    </Button>
  );
}

/** The add-person window, and the new code for a person without an account. */
function MemberDialogs({
  workspaceId,
  roles,
  adding,
  fresh,
  onCloseAdd,
  onCloseFresh,
}: {
  workspaceId: string;
  roles: People["book"]["roles"];
  adding: boolean;
  fresh: { name: string; code: PersonCode } | undefined;
  onCloseAdd: () => void;
  onCloseFresh: () => void;
}) {
  return (
    <>
      {adding ? (
        <AddPersonDialog
          workspaceId={workspaceId}
          roles={roles}
          onClose={onCloseAdd}
        />
      ) : null}
      {fresh ? (
        <PersonCodeDialog
          name={fresh.name}
          code={fresh.code}
          onClose={onCloseFresh}
        />
      ) : null}
    </>
  );
}

/** Everyone in the workspace, humans and agents, with their roles. */
export function MembersPage({
  workspaceId,
  people,
  onBack,
}: {
  workspaceId: string;
  people: People;
  onBack: () => void;
}) {
  const { t } = useTranslation("manage");
  const [text, setText] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [shown, setShown] = useState<SidebarMember>();
  const [adding, setAdding] = useState(false);
  const [fresh, setFresh] = useState<{ name: string; code: PersonCode }>();
  const change = useChangeRoles(workspaceId);
  const codeFor = useNewPersonCode(workspaceId);
  const canAdd = hasRight(people.book, people.self, "workspace");
  const statuses = useStatuses(workspaceId);
  const found = membersFound(people, kind, text);
  const newCode = (member: SidebarMember) =>
    codeFor.mutate(member.id, {
      onSuccess: (code) => setFresh({ name: member.displayName, code }),
    });
  return (
    <SettingsPane
      title={t("sections.members")}
      onBack={onBack}
      actions={
        canAdd ? <AddPersonButton onAdd={() => setAdding(true)} /> : null
      }
    >
      <MemberFilters
        text={text}
        onText={setText}
        kind={kind}
        onKind={setKind}
      />
      {change.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(change.error)}
        </p>
      ) : null}
      {codeFor.error ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(codeFor.error)}
        </p>
      ) : null}
      {found.length === 0 ? (
        <p className="text-sm text-ink-3">{t("members.none")}</p>
      ) : (
        <Rows as="ul">
          {found.map((member) => (
            <MemberLine
              key={member.id}
              workspaceId={workspaceId}
              people={people}
              member={member}
              change={change}
              onProfile={() => setShown(member)}
              onNewCode={canAdd ? () => newCode(member) : undefined}
            />
          ))}
        </Rows>
      )}
      {shown ? (
        <ProfileCard
          member={shown}
          status={statuses?.[shown.id]}
          workspaceId={workspaceId}
          onClose={() => setShown(undefined)}
        />
      ) : null}
      <MemberDialogs
        workspaceId={workspaceId}
        roles={people.book.roles}
        adding={adding}
        fresh={fresh}
        onCloseAdd={() => setAdding(false)}
        onCloseFresh={() => setFresh(undefined)}
      />
    </SettingsPane>
  );
}
