import type { DocumentRemoval } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { useRemoval, useRemoveDocument } from "./document-trash-queries.ts";
import { documentDate } from "./file-format.ts";
import type { LibraryScope } from "./queries.ts";

export type Doomed = { path: string; title: string };

function Fate({ label, children }: { label: string; children: string }) {
  return (
    <li className="flex gap-3 px-3 py-2.5 text-sm">
      <span className="t3 w-14 flex-none text-[13px]">{label}</span>
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </li>
  );
}

function Fates({ removal }: { removal: DocumentRemoval }) {
  const { t } = useTranslation("rooms");
  const cards = [...new Set(removal.facts.map((fact) => fact.card))];
  return (
    <ul className="m-0 list-none divide-y divide-line rounded-md border border-line p-0">
      <Fate label={t("library.files.trash.goes")}>
        {t("library.files.trash.goesFile")}
      </Fate>
      {cards.map((card) => (
        <Fate key={card} label={t("library.files.trash.goes")}>
          {t("library.files.trash.goesFacts", {
            card,
            keys: removal.facts
              .filter((fact) => fact.card === card)
              .map((fact) => fact.key)
              .join(", "),
          })}
        </Fate>
      ))}
      <Fate label={t("library.files.trash.stays")}>
        {t("library.files.trash.staysFacts")}
      </Fate>
      <Fate label={t("library.files.trash.stays")}>
        {t("library.files.trash.staysChats")}
      </Fate>
    </ul>
  );
}

/** Says what goes and what stays before a file is moved to the trash. */
export function DeleteDocumentDialog({
  scope,
  doc,
  onClose,
  onDeleted,
}: {
  scope: LibraryScope;
  doc: Doomed;
  onClose: () => void;
  onDeleted: (trashId: string) => void;
}) {
  const { t, i18n } = useTranslation("rooms");
  const removal = useRemoval(scope, doc.path);
  const remove = useRemoveDocument(scope, doc.path);
  const [withReminders, setWithReminders] = useState(true);
  const found = removal.data;
  return (
    <FormDialog
      title={t("library.files.trash.askTitle", { title: doc.title })}
      submitLabel={t("library.files.trash.delete")}
      cancelLabel={t("library.files.trash.keep")}
      danger
      canSubmit={found?.allowed === true}
      state={{
        isPending: remove.isPending,
        error: removal.error ?? remove.error,
      }}
      onSubmit={() =>
        remove.mutate(withReminders, {
          onSuccess: ({ trashId }) => onDeleted(trashId),
        })
      }
      onClose={onClose}
    >
      {found?.allowed === false ? (
        <p className="t2 text-sm">{t("library.files.trash.notAllowed")}</p>
      ) : null}
      {found?.allowed ? (
        <>
          <p className="t3 text-[13px]">{t("library.files.trash.kept")}</p>
          <Fates removal={found} />
          {found.reminders.length > 0 ? (
            <label className="flex items-start gap-2.5 text-sm">
              <input
                type="checkbox"
                className="mt-1 accent-accent"
                checked={withReminders}
                onChange={(event) => setWithReminders(event.target.checked)}
              />
              <span>
                {t("library.files.trash.reminders", {
                  list: found.reminders
                    .map(
                      (one) =>
                        `« ${one.title} » (${documentDate(one.start.slice(0, 10), i18n.language)})`,
                    )
                    .join(", "),
                })}
              </span>
            </label>
          ) : null}
        </>
      ) : null}
    </FormDialog>
  );
}
