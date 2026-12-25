import { type ChangeEvent, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { errorText } from "../settings/errors.ts";
import { useAddDocuments } from "./document-queries.ts";
import type { LibraryScope } from "./queries.ts";

/** Adds files: the page's key on a computer, a round button on a phone. */
export function AddFiles({
  scope,
  round,
}: {
  scope: LibraryScope;
  round: boolean;
}) {
  const { t } = useTranslation("rooms");
  const input = useRef<HTMLInputElement>(null);
  const add = useAddDocuments(scope);
  const pick = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length > 0) add.mutate(files);
  };
  const label = add.isPending
    ? t("library.files.adding")
    : t("library.files.add");
  return (
    <>
      {add.isError ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(add.error)}
        </p>
      ) : null}
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        aria-label={t("library.files.add")}
        onChange={pick}
      />
      <button
        type="button"
        className={round ? "m-round" : "m-bt m-go"}
        aria-label={round ? label : undefined}
        disabled={add.isPending}
        onClick={() => input.current?.click()}
      >
        {round ? <Icon name="plus" /> : label}
      </button>
    </>
  );
}
