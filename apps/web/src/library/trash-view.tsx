import type { TrashedDocument } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { BackButton } from "../kit/back.tsx";
import { Icon } from "../kit/icon.tsx";
import { Row } from "../kit/row.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { useTrash, useTrashActions } from "./document-trash-queries.ts";
import { documentDate } from "./file-format.ts";
import { Paper } from "./paper.tsx";
import type { LibraryScope } from "./queries.ts";

function TrashedRow({
  item,
  busy,
  onRestore,
  onPurge,
}: {
  item: TrashedDocument;
  busy: boolean;
  onRestore: () => void;
  onPurge: () => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  return (
    <Row
      className="flex-wrap"
      lead={<Paper type={null} />}
      title={item.title ?? item.name}
      text={t("library.files.trash.line", {
        name: item.deletedBy ?? "—",
        date: documentDate(item.expiresAt.slice(0, 10), i18n.language),
      })}
      aside={
        <div className="ml-auto flex flex-wrap gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={onRestore}
          >
            {t("library.files.trash.restore")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="text-danger"
            disabled={busy}
            onClick={onPurge}
          >
            {t("library.files.trash.purge")}
          </Button>
        </div>
      }
    />
  );
}

/** Under an empty library, the way back to files deleted by mistake. */
export function TrashDoor({
  scope,
  onOpen,
}: {
  scope: LibraryScope;
  onOpen: () => void;
}) {
  const { t } = useTranslation("rooms");
  if (!useTrash(scope).data?.items.length) return null;
  return (
    <Button variant="ghost" size="sm" className="mx-auto" onClick={onOpen}>
      <Icon name="trash" />
      {t("library.files.trash.title")}
    </Button>
  );
}

/** Deleted files, for thirty days: put back, or erased for good. */
export function TrashView({
  scope,
  onBack,
}: {
  scope: LibraryScope;
  onBack: () => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const trash = useTrash(scope);
  const { restore, purge } = useTrashActions(scope);
  const [purging, setPurging] = useState<TrashedDocument | null>(null);
  const items = trash.data?.items;
  const error = trash.error ?? restore.error;
  return (
    <>
      <BackButton onClick={onBack}>{t("library.files.title")}</BackButton>
      <h2 className="m-sub">{t("library.files.trash.title")}</h2>
      {error ? (
        <p role="alert" className="text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {items === undefined && !trash.error ? (
        <p className="m-emp">{t("common:loading")}</p>
      ) : null}
      {items?.length === 0 ? (
        <p className="m-emp">{t("library.files.trash.empty")}</p>
      ) : null}
      {items?.length ? (
        <div className="m-rooms">
          {items.map((item) => (
            <TrashedRow
              key={item.id}
              item={item}
              busy={restore.isPending || purge.isPending}
              onRestore={() => restore.mutate(item.id)}
              onPurge={() => setPurging(item)}
            />
          ))}
        </div>
      ) : null}
      {purging ? (
        <FormDialog
          title={t("library.files.trash.purgeTitle", {
            title: purging.title ?? purging.name,
          })}
          submitLabel={t("library.files.trash.purge")}
          cancelLabel={t("library.files.trash.keep")}
          danger
          state={purge}
          onSubmit={() =>
            purge.mutate(purging.id, { onSuccess: () => setPurging(null) })
          }
          onClose={() => setPurging(null)}
        >
          <p className="t2 text-sm">{t("library.files.trash.purgeText")}</p>
        </FormDialog>
      ) : null}
    </>
  );
}
