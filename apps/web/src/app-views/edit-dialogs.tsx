import type { Sidebar } from "@felis/shared";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useDms } from "../dms/queries.ts";
import { FormDialog, NameField } from "./form-dialog.tsx";
import { remove, rename, type Target, useSidebarMutation } from "./room-api.ts";

type Props = { workspaceId: string; target: Target; onClose: () => void };

export function RenameDialog({ workspaceId, target, onClose }: Props) {
  const { t } = useTranslation("rooms");
  const [name, setName] = useState(target.name);
  const mutation = useSidebarMutation(workspaceId, onClose);
  const title = t(`rename.title.${target.type}`);
  return (
    <FormDialog
      title={title}
      submitLabel={t("rename.submit")}
      canSubmit={name.trim() !== ""}
      state={mutation}
      onClose={onClose}
      onSubmit={() => mutation.mutate(() => rename(target, name))}
    >
      <NameField label={t("rename.name")} value={name} onChange={setName} />
    </FormDialog>
  );
}

export function DeleteDialog(props: Props & { sidebar: Sidebar }) {
  const { t } = useTranslation("rooms");
  const { workspaceId, target, sidebar, onClose } = props;
  const { threadId } = useParams({ strict: false });
  const navigate = useNavigate();
  // Reading what is being deleted: leave it afterwards.
  const reading = sidebar.rooms.find((room) =>
    target.type === "thread"
      ? threadId === target.id &&
        room.threads.some((thread) => thread.id === target.id)
      : room.id === target.id &&
        (room.mainThreadId === threadId ||
          room.threads.some((thread) => thread.id === threadId)),
  );
  // A private chat's own thread comes first among its threads.
  const dms = useDms().data?.dms;
  const readingDm = dms?.find(
    (entry) =>
      target.type === "thread" &&
      threadId === target.id &&
      entry.threads.some((thread) => thread.id === target.id),
  );
  const mutation = useSidebarMutation(workspaceId, () => {
    onClose();
    const main = reading?.mainThreadId ?? readingDm?.threads[0]?.id;
    if (main === undefined) return;
    if (target.type !== "thread" && reading !== undefined) {
      return navigate({ to: "/w/$workspaceId", params: { workspaceId } });
    }
    return navigate({
      to: "/w/$workspaceId/t/$threadId",
      params: { workspaceId, threadId: main },
    });
  });
  return (
    <FormDialog
      title={t(`delete.title.${target.type}`, { name: target.name })}
      submitLabel={t("delete.submit")}
      danger
      state={mutation}
      onClose={onClose}
      onSubmit={() => mutation.mutate(() => remove(target))}
    >
      <p className="text-sm text-ink-2">{t(`delete.warning.${target.type}`)}</p>
    </FormDialog>
  );
}
