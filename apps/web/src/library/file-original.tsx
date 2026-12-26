import type { DocumentDetail } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "../kit/bits.tsx";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { useAsk } from "../shell/use-ask.ts";
import { Button } from "../ui/button.tsx";
import { documentFileUrl, useRetryDocument } from "./document-queries.ts";
import type { AskDelete } from "./file-actions.tsx";
import { titleOf } from "./file-filters.ts";
import { FilePreview, isReadable, ReadText } from "./file-preview.tsx";
import type { LibraryScope } from "./queries.ts";

/** The file itself: a whole page in sight, or as wide as its place, or its text. */
export function Original({
  scope,
  doc,
  query,
}: {
  scope: LibraryScope;
  doc: DocumentDetail;
  query: string;
}) {
  const { t } = useTranslation("rooms");
  const [zoomed, setZoomed] = useState(false);
  const [asText, setAsText] = useState(false);
  if (!isReadable(doc.status)) return null;
  const open = t("library.files.sheet.openFile");
  return (
    <div className={cn("m-fpane", zoomed && "m-zoomed")}>
      <div className="m-fview">
        {asText ? (
          <div className="m-orig">
            <ReadText text={doc.text} query={query} />
          </div>
        ) : (
          <FilePreview scope={scope} doc={doc} query={query} />
        )}
      </div>
      <div className="m-fbtns">
        <IconButton
          name="full"
          label={t("library.files.sheet.zoom")}
          on={zoomed}
          onClick={() => setZoomed(!zoomed)}
        />
        {doc.text === null ? null : (
          <IconButton
            name="txt"
            label={t("library.files.sheet.showText")}
            on={asText}
            onClick={() => setAsText(!asText)}
          />
        )}
        <a
          className="m-ig"
          href={documentFileUrl(scope, doc.path)}
          target="_blank"
          rel="noreferrer"
          aria-label={open}
          title={open}
        >
          <Icon name="down2" />
        </a>
      </div>
    </div>
  );
}

/** What can be done with the file: read it again, talk about it or delete it. */
export function SheetActions({
  scope,
  doc,
  onDelete,
}: {
  scope: LibraryScope;
  doc: DocumentDetail;
  onDelete: AskDelete;
}) {
  const { t } = useTranslation("rooms");
  const retry = useRetryDocument(scope, doc.path);
  const ask = useAsk();
  const desktop = useDesktop();
  const failure = retry.error ?? ask.error;
  return (
    <>
      <div className="m-factions">
        {doc.stage === "done" ? (
          <Button
            variant="secondary"
            size={desktop ? "sm" : "key"}
            disabled={retry.isPending}
            title={t("library.files.sheet.readAgainHint")}
            onClick={() => retry.mutate()}
          >
            {t("library.files.retry")}
          </Button>
        ) : null}
        <Button
          variant="accent"
          size={desktop ? "sm" : "key"}
          disabled={ask.isPending}
          onClick={() =>
            ask.mutate(
              t("library.files.sheet.talkDraft", { name: titleOf(doc) }),
            )
          }
        >
          {t("library.files.sheet.talk")}
        </Button>
        <Button
          variant="ghost"
          size={desktop ? "sm" : "key"}
          className="text-danger"
          onClick={() => onDelete({ path: doc.path, title: titleOf(doc) })}
        >
          {t("library.files.trash.deleteMenu")}
        </Button>
      </div>
      {failure ? (
        <p role="alert" className="m-err">
          {errorText(failure)}
        </p>
      ) : null}
    </>
  );
}
