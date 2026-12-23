import type { DocumentDetail } from "@felis/shared";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FollowUpCard } from "../dms/follow-up-card.tsx";
import { useFollowUps } from "../dms/follow-up-queries.ts";
import { BackButton } from "../kit/back.tsx";
import { Pill } from "../kit/bits.tsx";
import { Tabs } from "../kit/controls.tsx";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { Row } from "../kit/row.tsx";
import { errorText } from "../settings/errors.ts";
import { useAsk } from "../shell/use-ask.ts";
import { Button } from "../ui/button.tsx";
import { DocumentPeopleDialog } from "./document-people-dialog.tsx";
import { useDocument, useRetryDocument } from "./document-queries.ts";
import { titleOf } from "./file-filters.ts";
import { documentDate } from "./file-format.ts";
import { FilePreview, isReadable } from "./file-preview.tsx";
import { ReadingSteps } from "./file-progress.tsx";
import { SheetComments } from "./file-sheet-comments.tsx";
import { KeyFigures, ReadFacts, SheetParties } from "./file-sheet-parts.tsx";
import { SheetTitle } from "./file-sheet-title.tsx";
import { Highlight } from "./highlight.tsx";
import { LinksView } from "./links-view.tsx";

type SheetProps = { workspaceId: string; doc: DocumentDetail; query: string };

/** What comes next: what the agent proposes, or what was decided. */
function NextStep({ workspaceId, doc }: Omit<SheetProps, "query">) {
  const { t, i18n } = useTranslation("rooms");
  const followUps = useFollowUps(workspaceId);
  const next = doc.next;
  if (next === null || next.state === "dismissed") return null;
  if (next.state === "proposed") {
    const open = followUps.data?.find((one) => one.id === next.followUpId);
    return open ? (
      <FollowUpCard workspaceId={workspaceId} followUp={open} />
    ) : null;
  }
  return (
    <div className="m-pan">
      <Row
        lead={<Icon name="ok" />}
        title={next.title}
        text={
          next.due
            ? t("library.files.sheet.due", {
                date: documentDate(next.due, i18n.language),
              })
            : null
        }
      />
    </div>
  );
}

function Summary({ workspaceId, doc, query }: SheetProps) {
  const { t, i18n } = useTranslation("rooms");
  const date = documentDate(doc.date, i18n.language);
  return (
    <>
      <div className="m-pan">
        {doc.summary ? (
          <p className="text-base! text-ink!">
            <Highlight text={doc.summary} query={query} />
          </p>
        ) : null}
        <p className="mt-3 text-sm! first:mt-0">
          {doc.addedBy
            ? t("library.files.sheet.added", { name: doc.addedBy, date })
            : date}
        </p>
      </div>
      <KeyFigures data={doc.data} />
      <NextStep workspaceId={workspaceId} doc={doc} />
    </>
  );
}

const sheetTabs = ["summary", "read", "people", "links", "comments"] as const;
type SheetTab = (typeof sheetTabs)[number];

function tabLabel(tab: SheetTab, doc: DocumentDetail, t: TFunction<"rooms">) {
  if (tab === "people")
    return t("library.files.sheet.tabs.people", { count: doc.parties.length });
  if (tab === "comments")
    return t("library.files.sheet.tabs.comments", { count: doc.notes.length });
  return t(`library.files.sheet.tabs.${tab}`);
}

/** What was understood of the file, part by part. */
function Understood(props: SheetProps) {
  const { workspaceId, doc, query } = props;
  const { t } = useTranslation("rooms");
  const [tab, setTab] = useState<SheetTab>("summary");
  const [editing, setEditing] = useState(false);
  return (
    <>
      <Tabs
        label={t("library.files.sheet.tabs.label")}
        value={tab}
        options={sheetTabs.map((id) => ({ id, label: tabLabel(id, doc, t) }))}
        onChange={setTab}
      />
      <div role="tabpanel">
        {tab === "summary" ? <Summary {...props} /> : null}
        {tab === "read" ? <ReadFacts doc={doc} query={query} /> : null}
        {tab === "people" ? (
          <SheetParties
            workspaceId={workspaceId}
            doc={doc}
            onEdit={() => setEditing(true)}
          />
        ) : null}
        {tab === "links" ? (
          <LinksView workspaceId={workspaceId} path={doc.path} />
        ) : null}
        {tab === "comments" ? (
          <SheetComments scope={workspaceId} doc={doc} />
        ) : null}
      </div>
      {editing ? (
        <DocumentPeopleDialog
          workspaceId={workspaceId}
          scope={workspaceId}
          doc={doc}
          onClose={() => setEditing(false)}
        />
      ) : null}
    </>
  );
}

/** The file itself, and what can be done with it. */
function Original({ workspaceId, doc, query }: SheetProps) {
  const { t } = useTranslation("rooms");
  const [showText, setShowText] = useState(false);
  const retry = useRetryDocument(workspaceId, doc.path);
  const ask = useAsk();
  const failure = retry.error ?? ask.error;
  return (
    <>
      {isReadable(doc.status) ? (
        <FilePreview scope={workspaceId} doc={doc} query={query} />
      ) : null}
      <div className="m-two">
        {doc.stage === "done" ? (
          <Button
            size="key"
            variant="secondary"
            disabled={retry.isPending}
            title={t("library.files.sheet.readAgainHint")}
            onClick={() => retry.mutate()}
          >
            {t("library.files.retry")}
          </Button>
        ) : null}
        <Button
          size="key"
          variant="accent"
          disabled={ask.isPending}
          onClick={() =>
            ask.mutate(
              t("library.files.sheet.talkDraft", { name: titleOf(doc) }),
            )
          }
        >
          {t("library.files.sheet.talk")}
        </Button>
      </div>
      {failure ? (
        <p role="alert" className="mt-2 text-sm text-danger">
          {errorText(failure)}
        </p>
      ) : null}
      {doc.text === null ? null : (
        <button
          type="button"
          className="mt-3 min-h-11 text-sm text-ink-2 hover:text-ink"
          aria-expanded={showText}
          onClick={() => setShowText(!showText)}
        >
          {t("library.files.sheet.showText")}
        </button>
      )}
      {showText && doc.text !== null ? (
        <div className="m-pan max-h-[60vh] overflow-y-auto! text-sm whitespace-pre-wrap text-ink-2">
          <Highlight text={doc.text} query={query} />
        </div>
      ) : null}
    </>
  );
}

function SheetBody(props: SheetProps) {
  const { workspaceId, doc } = props;
  const { t, i18n } = useTranslation("rooms");
  const desktop = useDesktop();
  const who = doc.parties[0]?.name;
  const understood = (
    <>
      {doc.stage === "done" ? null : (
        <ReadingSteps scope={workspaceId} doc={doc} />
      )}
      <Understood {...props} />
    </>
  );
  return (
    <>
      <SheetTitle scope={workspaceId} doc={doc} />
      <div className="m-flx mb-3.5 flex-wrap">
        {doc.type ? <Pill tone="accent">{doc.type}</Pill> : null}
        {who ? <Pill>{who}</Pill> : null}
        <Pill>{documentDate(doc.date, i18n.language)}</Pill>
        {doc.stage === "done" ? (
          <Pill tone="good">{t("library.files.stage.done")}</Pill>
        ) : null}
      </div>
      {desktop ? (
        <div className="m-split">
          <div>
            <Original {...props} />
          </div>
          <div>{understood}</div>
        </div>
      ) : (
        <>
          {understood}
          <Original {...props} />
        </>
      )}
    </>
  );
}

/** One file: the paper on one side, what was understood of it on the other. */
export function FileSheet({
  workspaceId,
  path,
  query,
  onBack,
}: {
  workspaceId: string;
  path: string;
  query: string;
  onBack: () => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const detail = useDocument(workspaceId, path);
  return (
    <>
      <BackButton onClick={onBack}>{t("library.files.title")}</BackButton>
      {detail.data ? (
        <SheetBody workspaceId={workspaceId} doc={detail.data} query={query} />
      ) : (
        <p role={detail.isError ? "alert" : undefined} className="m-emp">
          {detail.isError ? errorText(detail.error) : t("common:loading")}
        </p>
      )}
    </>
  );
}
