import type { DocumentDetail } from "@felis/shared";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { useRenameDocument } from "./document-queries.ts";
import { titleOf } from "./file-filters.ts";
import type { LibraryScope } from "./queries.ts";

/** The sheet's readable title, renamed in place; the file keeps its name. */
export function SheetTitle({
  scope,
  doc,
}: {
  scope: LibraryScope;
  doc: DocumentDetail;
}) {
  const { t } = useTranslation("rooms");
  const rename = useRenameDocument(scope, doc.path);
  const [draft, setDraft] = useState<string | null>(null);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const title = draft?.trim() ?? "";
    if (title === "") return;
    rename.mutate(title, { onSuccess: () => setDraft(null) });
  };
  if (draft === null) {
    return (
      <div className="m-flx mt-0.5 mb-2">
        <h1 className="m-gr text-[27px] wrap-anywhere">{titleOf(doc)}</h1>
        <button
          type="button"
          className="m-ig"
          aria-label={t("library.files.sheet.rename")}
          title={t("library.files.sheet.rename")}
          onClick={() => setDraft(titleOf(doc))}
        >
          <Icon name="pen" />
        </button>
      </div>
    );
  }
  return (
    <form className="my-2 flex flex-wrap items-center gap-2" onSubmit={submit}>
      <input
        className="input min-w-0 flex-1 text-lg font-semibold"
        aria-label={t("library.files.sheet.rename")}
        value={draft}
        maxLength={120}
        onChange={(event) => setDraft(event.target.value)}
      />
      <Button type="submit" variant="accent" disabled={rename.isPending}>
        {t("library.files.sheet.save")}
      </Button>
      <Button variant="ghost" onClick={() => setDraft(null)}>
        {t("library.files.sheet.cancel")}
      </Button>
      {rename.isError ? (
        <p role="alert" className="w-full text-sm text-danger">
          {errorText(rename.error)}
        </p>
      ) : null}
    </form>
  );
}
