import type {
  SafeItemSummary,
  SafeMember,
  SafeUseLine,
  SafeView,
  SidebarMember,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, NameField } from "../app-views/form-dialog.tsx";
import { Box, IconTile, Pill } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { RowButton } from "../kit/row.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { errorText } from "../settings/errors.ts";
import { Face } from "../shell/faces.tsx";
import { Select } from "../ui/select.tsx";
import { ImportSheet } from "./import-sheet.tsx";
import {
  useCreateSharedSafe,
  useDeleteSharedSafe,
  useSafeMembers,
  useSetSafeMembers,
} from "./queries.ts";
import { useSafeName } from "./safe-labels.tsx";
import { UsesSheet } from "./uses-sheet.tsx";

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
    <Box>
      {props.humans.map((human) => (
        <div key={human.id} className="m-row">
          <Face
            human
            size={34}
            who={{
              handle: human.handle,
              name: human.displayName,
              avatarUrl: human.avatarUrl,
            }}
          />
          <span className="m-tx">{human.displayName}</span>
          <Select
            label={t("safes.roleOf", { name: human.displayName })}
            value={
              current.find((entry) => entry.memberId === human.id)?.role ??
              "none"
            }
            options={roles.map((entry) => ({
              id: entry,
              label: t(`safes.roles.${entry}`),
            }))}
            onChange={(id) =>
              setRole(human.id, roles.find((entry) => entry === id) ?? "none")
            }
            disabled={props.safe.role !== "owner" || save.isPending}
            className="w-auto"
          />
        </div>
      ))}
      {save.error ? (
        <p role="alert" className="m-err">
          {errorText(save.error)}
        </p>
      ) : null}
    </Box>
  );
}

function SafeSheet(props: {
  workspaceId: string;
  safe: SafeView;
  humans: SidebarMember[];
  onClose: () => void;
}) {
  const { t } = useTranslation("safe");
  const safeName = useSafeName();
  const remove = useDeleteSharedSafe(props.workspaceId);
  const [deleting, setDeleting] = useState(false);
  const { safe } = props;
  return (
    <Sheet title={safeName(safe)} onClose={props.onClose}>
      <p className="m-guard">{t("safes.who")}</p>
      <Members {...props} />
      {safe.role === "owner" && safe.name !== null ? (
        <button
          type="button"
          className="m-bt mt-3.5 w-full text-danger"
          onClick={() => setDeleting(true)}
        >
          {t("safes.delete")}
        </button>
      ) : null}
      {deleting ? (
        <FormDialog
          danger
          title={t("safes.deleteTitle", { name: safe.name })}
          submitLabel={t("safes.delete")}
          state={remove}
          onSubmit={() => remove.mutate(safe.id, { onSuccess: props.onClose })}
          onClose={() => setDeleting(false)}
        >
          <p className="text-ink-2">{t("safes.deleteText")}</p>
        </FormDialog>
      ) : null}
    </Sheet>
  );
}

function NewSafe(props: { workspaceId: string; onClose: () => void }) {
  const { t } = useTranslation("safe");
  const create = useCreateSharedSafe(props.workspaceId);
  const [name, setName] = useState("");
  return (
    <FormDialog
      single
      title={t("safes.newName")}
      submitLabel={t("safes.create")}
      canSubmit={name.trim() !== ""}
      state={create}
      onSubmit={() => create.mutate(name.trim(), { onSuccess: props.onClose })}
      onClose={props.onClose}
    >
      <NameField label={t("safes.name")} value={name} onChange={setName} />
    </FormDialog>
  );
}

/** Bringing in what another manager kept, and who used what. */
function MoreRows(props: {
  workspaceId: string;
  safes: SafeView[];
  members: SidebarMember[];
  items: SafeItemSummary[];
  uses: SafeUseLine[];
  usesCount: number;
}) {
  const { t } = useTranslation("safe");
  const [shown, setShown] = useState<"import" | "uses">();
  const close = () => setShown(undefined);
  return (
    <>
      <Box>
        <RowButton
          title={t("import.title")}
          text={t("import.formats")}
          onClick={() => setShown("import")}
        />
        <RowButton
          title={t("uses.title")}
          text={t("uses.count", { count: props.usesCount })}
          onClick={() => setShown("uses")}
        />
      </Box>
      {shown === "import" ? <ImportSheet {...props} onClose={close} /> : null}
      {shown === "uses" ? <UsesSheet {...props} onClose={close} /> : null}
    </>
  );
}

/** The vaults several people open, and the way to make another. */
export function SharedSafes(props: {
  workspaceId: string;
  safes: SafeView[];
  members: SidebarMember[];
  items: SafeItemSummary[];
  uses: SafeUseLine[];
  usesCount: number;
}) {
  const { t } = useTranslation("safe");
  const safeName = useSafeName();
  const [opened, setOpened] = useState<string>();
  const [creating, setCreating] = useState(false);
  const { workspaceId } = props;
  const shared = props.safes.filter((safe) => safe.kind === "shared");
  const humans = props.members.filter((member) => member.kind === "human");
  const safe = shared.find((one) => one.id === opened);
  return (
    <>
      <Box title={t("safes.title")}>
        {shared.map((one) => (
          <button
            key={one.id}
            type="button"
            className="m-row"
            onClick={() => setOpened(one.id)}
          >
            <IconTile name="lock" />
            <span className="m-tx">{safeName(one)}</span>
            <Pill tone="accent">
              {t("safes.items", { count: one.itemCount })}
            </Pill>
            <Icon name="go" />
          </button>
        ))}
        <button
          type="button"
          className="m-row"
          onClick={() => setCreating(true)}
        >
          <IconTile name="plus" />
          <span className="m-tx">{t("safes.newName")}</span>
        </button>
      </Box>
      <MoreRows {...props} />
      {safe ? (
        <SafeSheet
          {...{ workspaceId, safe, humans }}
          onClose={() => setOpened(undefined)}
        />
      ) : null}
      {creating ? (
        <NewSafe workspaceId={workspaceId} onClose={() => setCreating(false)} />
      ) : null}
    </>
  );
}
