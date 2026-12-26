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
import { DocumentPeopleDialog } from "./document-people-dialog.tsx";
import { useDocument } from "./document-queries.ts";
import type { AskDelete } from "./file-actions.tsx";
import { documentDate } from "./file-format.ts";
import { Original, SheetActions } from "./file-original.tsx";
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
      <KeyFigures data={doc.data} />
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
      <NextStep workspaceId={workspaceId} doc={doc} />
    </>
  );
}

const phoneTabs = ["summary", "read", "people", "links", "comments"] as const;
/** A computer has room for what was read, all at once. */
const deskTabs = ["summary", "links", "comments"] as const;
type SheetTab = (typeof phoneTabs)[number];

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
  const desktop = useDesktop();
  const [tab, setTab] = useState<SheetTab>("summary");
  const [editing, setEditing] = useState(false);
  const tabs: readonly SheetTab[] = desktop ? deskTabs : phoneTabs;
  const shows = (part: SheetTab) =>
    tab === part || (tab === "summary" && !tabs.includes(part));
  return (
    <>
      <Tabs
        label={t("library.files.sheet.tabs.label")}
        value={tab}
        options={tabs.map((id) => ({ id, label: tabLabel(id, doc, t) }))}
        onChange={setTab}
      />
      <div role="tabpanel">
        {shows("summary") ? <Summary {...props} /> : null}
        {shows("people") ? (
          <SheetParties
            workspaceId={workspaceId}
            doc={doc}
            onEdit={() => setEditing(true)}
          />
        ) : null}
        {shows("read") ? (
          <ReadFacts doc={doc} query={query} besideFigures={desktop} />
        ) : null}
        {shows("links") ? (
          <LinksView workspaceId={workspaceId} path={doc.path} />
        ) : null}
        {shows("comments") ? (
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

/** Its kind, whom it comes from and its date. */
function Marks({ doc }: { doc: DocumentDetail }) {
  const { i18n } = useTranslation("rooms");
  const who = doc.parties[0]?.name;
  return (
    <div className="m-fmarks">
      {doc.type ? <Pill tone="accent">{doc.type}</Pill> : null}
      {who ? <Pill>{who}</Pill> : null}
      <Pill>{documentDate(doc.date, i18n.language)}</Pill>
    </div>
  );
}

function SheetBody({
  onBack,
  onDelete,
  ...props
}: SheetProps & { onBack: () => void; onDelete: AskDelete }) {
  const { workspaceId, doc, query } = props;
  const { t } = useTranslation("rooms");
  const desktop = useDesktop();
  const back = (
    <BackButton onClick={onBack}>{t("library.files.title")}</BackButton>
  );
  const title = <SheetTitle scope={workspaceId} doc={doc} />;
  const original = <Original scope={workspaceId} doc={doc} query={query} />;
  const actions = (
    <SheetActions scope={workspaceId} doc={doc} onDelete={onDelete} />
  );
  const understood = (
    <>
      {doc.stage === "done" ? null : (
        <ReadingSteps scope={workspaceId} doc={doc} />
      )}
      <Understood {...props} />
    </>
  );
  if (!desktop) {
    return (
      <>
        {back}
        {title}
        <Marks doc={doc} />
        {actions}
        {understood}
        {original}
      </>
    );
  }
  return (
    <div className="m-fsheet">
      <header>
        {back}
        {title}
        <Marks doc={doc} />
        {actions}
      </header>
      <div className="m-fcols">
        {original}
        <div className="m-fside">{understood}</div>
      </div>
    </div>
  );
}

/** One file: the paper on one side, what was understood of it on the other. */
export function FileSheet({
  workspaceId,
  path,
  query,
  onBack,
  onDelete,
}: {
  workspaceId: string;
  path: string;
  query: string;
  onBack: () => void;
  onDelete: AskDelete;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const detail = useDocument(workspaceId, path);
  if (detail.data) {
    return (
      <SheetBody
        workspaceId={workspaceId}
        doc={detail.data}
        query={query}
        onBack={onBack}
        onDelete={onDelete}
      />
    );
  }
  return (
    <>
      <BackButton onClick={onBack}>{t("library.files.title")}</BackButton>
      <p role={detail.isError ? "alert" : undefined} className="m-emp">
        {detail.isError ? errorText(detail.error) : t("common:loading")}
      </p>
    </>
  );
}
