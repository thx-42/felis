import type { SafeMember, SafeView, SidebarMember } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { Select } from "../ui/select.tsx";
import {
  useCreateSharedSafe,
  useDeleteSharedSafe,
  useSafeMembers,
  useSetSafeMembers,
} from "./queries.ts";
import { useSafeName } from "./safe-labels.tsx";

type Role = SafeMember["role"] | "none";

/** Who sees a shared vault besides the workspace's owners. */
const roles = ["none", "read", "edit"] as const;

function Members(props: {
  workspaceId: string;
  safe: SafeView;
  humans: SidebarMember[];
}) {
  const { t } = useTranslation("safe");
  const members = useSafeMembers(props.workspaceId, props.safe.id);
  const save = useSetSafeMembers(props.workspaceId, props.safe.id);
  if (!members.data) return null;
  const current = members.data.members;
  function setRole(memberId: string, role: Role) {
    const others = current.filter((entry) => entry.memberId !== memberId);
    save.mutate(role === "none" ? others : [...others, { memberId, role }]);
  }
  return (
    <ul className="flex flex-col gap-0.5 text-sm">
      {props.humans.map((human) => {
        const role: Role =
          current.find((entry) => entry.memberId === human.id)?.role ?? "none";
        return (
          <li key={human.id} className="row justify-between gap-2">
            {human.displayName}
            <Select
              label={t("safes.roleOf", { name: human.displayName })}
              value={role}
              options={roles.map((entry) => ({
                id: entry,
                label: t(`safes.roles.${entry}`),
              }))}
              onChange={(id) =>
                setRole(human.id, roles.find((entry) => entry === id) ?? "none")
              }
              disabled={props.safe.role !== "owner" || save.isPending}
              className="h-8 w-auto"
            />
          </li>
        );
      })}
    </ul>
  );
}

function SharedSafe(props: {
  workspaceId: string;
  safe: SafeView;
  humans: SidebarMember[];
}) {
  const { t } = useTranslation("safe");
  const safeName = useSafeName();
  const remove = useDeleteSharedSafe(props.workspaceId);
  const { safe } = props;
  return (
    <section className="card card-pad flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="h2">{safeName(safe)}</h3>
        {safe.role === "owner" && safe.name !== null ? (
          <Button
            variant="danger"
            size="sm"
            onClick={() =>
              window.confirm(t("safes.confirmDelete", { name: safe.name })) &&
              remove.mutate(safe.id)
            }
          >
            {t("safes.delete")}
          </Button>
        ) : null}
      </div>
      <Members
        workspaceId={props.workspaceId}
        safe={safe}
        humans={props.humans}
      />
    </section>
  );
}

/** The shared vaults of the workspace (mockup § 5). */
export function SafesManager(props: {
  workspaceId: string;
  safes: SafeView[];
  members: SidebarMember[];
}) {
  const { t } = useTranslation("safe");
  const create = useCreateSharedSafe(props.workspaceId);
  const [name, setName] = useState("");
  const humans = props.members.filter((member) => member.kind === "human");
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    create.mutate(name.trim(), { onSuccess: () => setName("") });
  }
  return (
    <div className="flex flex-col gap-3">
      {props.safes
        .filter((safe) => safe.kind === "shared")
        .map((safe) => (
          <SharedSafe
            key={safe.id}
            workspaceId={props.workspaceId}
            safe={safe}
            humans={humans}
          />
        ))}
      <form
        onSubmit={submit}
        className="flex flex-col gap-2 border-t border-line pt-4"
      >
        <label
          htmlFor="safe-new-shared"
          className="label flex flex-col gap-1.5"
        >
          {t("safes.newName")}
          <Input
            id="safe-new-shared"
            value={name}
            placeholder={t("safes.newPlaceholder")}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {create.error ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(create.error)}
          </p>
        ) : null}
        <Button type="submit" variant="accent" disabled={name.trim() === ""}>
          {t("safes.create")}
        </Button>
      </form>
    </div>
  );
}
