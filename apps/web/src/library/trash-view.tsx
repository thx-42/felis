import type { TrashedDocument } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { useTrash, useTrashActions } from "./document-trash-queries.ts";
import { documentDate } from "./file-format.ts";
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
    <li className="row flex flex-wrap items-center gap-3 px-2 py-2.5">
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-[15px] font-medium">
          {item.title ?? item.name}
        </span>
        <span className="t3 text-[13px]">
          {t("library.files.trash.line", {
            name: item.deletedBy ?? "—",
            date: documentDate(item.expiresAt.slice(0, 10), i18n.language),
          })}
        </span>
      </span>
      <Button variant="secondary" size="sm" disabled={busy} onClick={onRestore}>
        {t("library.files.trash.restore")}
      </Button>
      <Button variant="ghost" size="sm" disabled={busy} onClick={onPurge}>
        {t("library.files.trash.purge")}
      </Button>
    </li>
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
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[880px] flex-col gap-4 px-3 pt-3 pb-10 md:px-8">
        <Button
          variant="ghost"
          size="sm"
          className="self-start"
          onClick={onBack}
        >
          ← {t("library.files.title")}
        </Button>
        <h1 className="h1">{t("library.files.trash.title")}</h1>
        {error ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(error)}
          </p>
        ) : null}
        {items === undefined && !trash.error ? (
          <p className="t3 text-sm">{t("common:loading")}</p>
        ) : null}
        {items?.length === 0 ? (
          <p className="t2 text-sm">{t("library.files.trash.empty")}</p>
        ) : null}
        <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
          {items?.map((item) => (
            <TrashedRow
              key={item.id}
              item={item}
              busy={restore.isPending || purge.isPending}
              onRestore={() => restore.mutate(item.id)}
              onPurge={() => setPurging(item)}
            />
          ))}
        </ul>
      </div>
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
    </div>
  );
}
