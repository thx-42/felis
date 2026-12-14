import type { RoomGrant, Sidebar, SidebarRoom } from "@felis/shared";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Select } from "../ui/select.tsx";
import { FormDialog } from "./form-dialog.tsx";
import { stillHere } from "./present.ts";
import { roomAccess, setRoomAccess, useSidebarMutation } from "./room-api.ts";

const roles = ["owner", "member", "agent"] as const;
const rights = ["view", "write", "upload", "manage"] as const;

type Subject = Pick<RoomGrant, "kind" | "id">;

type Translate = (key: `access.role.${(typeof roles)[number]}`) => string;

function labelOf(members: Sidebar["members"], t: Translate) {
  return (subject: Subject): string => {
    if (subject.kind === "role") {
      return t(`access.role.${subject.id as (typeof roles)[number]}`);
    }
    const found = members.find((entry) => entry.id === subject.id);
    return found ? `@${found.handle}` : subject.id;
  };
}

const same = (a: Subject, b: Subject) => a.kind === b.kind && a.id === b.id;

/** Who may see, write in, send files to and manage a room (D-228). */
export function RoomAccessDialog({
  workspaceId,
  room,
  members,
  onClose,
}: {
  workspaceId: string;
  room: SidebarRoom;
  members: Sidebar["members"];
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const current = useQuery({
    queryKey: ["room-access", room.id],
    queryFn: () => roomAccess(room.id),
  });
  const [grants, setGrants] = useState<RoomGrant[]>([]);
  useEffect(() => {
    if (current.data) setGrants(current.data.grants);
  }, [current.data]);
  const mutation = useSidebarMutation(workspaceId, onClose);
  const label = labelOf(members, t);
  const free: Subject[] = [
    // The owner has every right whatever the rules say (D-230).
    ...roles
      .filter((id) => id !== "owner")
      .map((id) => ({ kind: "role" as const, id })),
    ...stillHere(members).map((entry) => ({
      kind: "member" as const,
      id: entry.id,
    })),
  ].filter((subject) => !grants.some((grant) => same(grant, subject)));
  const toggle = (subject: Subject, right: (typeof rights)[number]) =>
    setGrants(
      grants.map((grant) =>
        same(grant, subject) ? { ...grant, [right]: !grant[right] } : grant,
      ),
    );
  const add = (value: string) => {
    const [kind, ...id] = value.split(":");
    if (kind !== "role" && kind !== "member") return;
    setGrants([
      ...grants,
      {
        kind,
        id: id.join(":"),
        view: true,
        write: true,
        upload: true,
        manage: false,
      },
    ]);
  };
  return (
    <FormDialog
      wide
      title={t("access.title", { name: room.name ?? t("unnamed") })}
      submitLabel={t("editRoom.submit")}
      state={mutation}
      onClose={onClose}
      onSubmit={() => mutation.mutate(() => setRoomAccess(room.id, { grants }))}
    >
      <p className="text-sm text-ink-2">{t("access.help")}</p>
      <GrantRows
        grants={grants}
        label={label}
        onToggle={toggle}
        onRemove={(grant) =>
          setGrants(grants.filter((other) => !same(other, grant)))
        }
      />
      <AddRule free={free} label={label} onAdd={add} />
    </FormDialog>
  );
}

function GrantRows({
  grants,
  label,
  onToggle,
  onRemove,
}: {
  grants: readonly RoomGrant[];
  label: (subject: Subject) => string;
  onToggle: (subject: Subject, right: (typeof rights)[number]) => void;
  onRemove: (subject: Subject) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-left text-ink-2">
          <th>{t("access.who")}</th>
          {rights.map((right) => (
            <th key={right}>{t(`access.right.${right}`)}</th>
          ))}
          <th />
        </tr>
      </thead>
      <tbody>
        {grants.map((grant) => (
          <tr key={`${grant.kind}:${grant.id}`}>
            <td>{label(grant)}</td>
            {rights.map((right) => (
              <td key={right}>
                <input
                  type="checkbox"
                  aria-label={`${label(grant)} ${t(`access.right.${right}`)}`}
                  checked={grant[right]}
                  onChange={() => onToggle(grant, right)}
                />
              </td>
            ))}
            <td>
              <button
                type="button"
                className="text-ink-2"
                onClick={() => onRemove(grant)}
              >
                {t("access.remove")}
              </button>
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function AddRule({
  free,
  label,
  onAdd,
}: {
  free: readonly Subject[];
  label: (subject: Subject) => string;
  onAdd: (id: string) => void;
}) {
  const { t } = useTranslation("rooms");
  if (free.length === 0) return null;
  return (
    <Select
      label={t("access.add")}
      placeholder={t("access.add")}
      value=""
      options={free.map((subject) => ({
        id: `${subject.kind}:${subject.id}`,
        label: label(subject),
        group: t(subject.kind === "role" ? "access.roles" : "access.people"),
      }))}
      onChange={onAdd}
    />
  );
}
