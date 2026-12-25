import type { DocumentData, DocumentDetail } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { Button } from "../ui/button.tsx";
import { Highlight } from "./highlight.tsx";

/** The two or three figures the agent marked as the ones that count. */
const keyFigures = (data: readonly DocumentData[]) =>
  data.filter((item) => item.highlight).slice(0, 3);

export function KeyFigures({ data }: { data: readonly DocumentData[] }) {
  const figures = keyFigures(data);
  if (figures.length === 0) return null;
  return (
    <div className="m-pan">
      <div className="m-sol mt-0!">
        {figures.map((item) => (
          <span
            key={`${item.key}:${item.value}`}
            title={item.where ?? undefined}
          >
            {item.key}
            <b className="wrap-anywhere">{item.value}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

function groupsOf(data: readonly DocumentData[], other: string) {
  const groups = new Map<string, DocumentData[]>();
  for (const item of data) {
    const name = item.group ?? other;
    groups.set(name, [...(groups.get(name) ?? []), item]);
  }
  return [...groups];
}

function Fact({ item, query }: { item: DocumentData; query: string }) {
  return (
    <div className="m-fact">
      <span>{item.key}</span>
      <b className="min-w-0 wrap-anywhere">
        <Highlight text={item.value} query={query} />
        {item.where ? (
          <small className="block text-[13px] font-normal text-ink-3">
            {item.where}
          </small>
        ) : null}
      </b>
    </div>
  );
}

const readKeys = {
  "pdf-text": "library.files.sheet.method.pdfText",
  ocr: "library.files.sheet.method.ocr",
  docx: "library.files.sheet.method.docx",
  spreadsheet: "library.files.sheet.method.spreadsheet",
  email: "library.files.sheet.method.email",
  html: "library.files.sheet.method.html",
  odt: "library.files.sheet.method.odt",
  pptx: "library.files.sheet.method.pptx",
  plain: "library.files.sheet.method.plain",
} as const;

/** The file as a file: its name, its pages, who read it and how. */
function About({ doc }: { doc: DocumentDetail }) {
  const { t } = useTranslation("rooms");
  const rows = [
    [t("library.files.sheet.about.file"), doc.name],
    [
      t("library.files.sheet.about.pages"),
      doc.pages > 0 ? String(doc.pages) : null,
    ],
    [t("library.files.sheet.about.addedBy"), doc.addedBy],
    [t("library.files.sheet.about.readBy"), doc.classifiedBy],
    [
      t("library.files.sheet.about.method"),
      doc.read ? t(readKeys[doc.read]) : null,
    ],
  ] as const;
  return (
    <>
      <h3 className="m-sub">{t("library.files.sheet.about.title")}</h3>
      <div className="m-pan">
        {rows.map(([label, value]) =>
          value === null ? null : (
            <div key={label} className="m-fact">
              <span>{label}</span>
              <b className="min-w-0 wrap-anywhere">{value}</b>
            </div>
          ),
        )}
      </div>
    </>
  );
}

/** Everything the agent read in the file, by theme, each with its place. */
export function ReadFacts({
  doc,
  query,
  besideFigures = false,
}: {
  doc: DocumentDetail;
  query: string;
  /** The key figures are in sight already: they are not said twice. */
  besideFigures?: boolean;
}) {
  const { t } = useTranslation("rooms");
  const said = besideFigures ? keyFigures(doc.data) : [];
  const groups = groupsOf(
    doc.data.filter((item) => !said.includes(item)),
    t("library.files.sheet.other"),
  );
  return (
    <>
      {doc.data.length === 0 ? (
        <div className="m-pan">
          <p>{t("library.files.sheet.noFacts")}</p>
        </div>
      ) : null}
      {groups.map(([name, items]) => (
        <div key={name}>
          {groups.length > 1 ? <h3 className="m-sub">{name}</h3> : null}
          <div className="m-pan">
            {items.map((item) => (
              <Fact
                key={`${item.key}:${item.value}:${item.where}`}
                item={item}
                query={query}
              />
            ))}
          </div>
        </div>
      ))}
      <About doc={doc} />
    </>
  );
}

function Party({ party }: { party: DocumentDetail["parties"][number] }) {
  return (
    <>
      <span className="m-ic">
        <Icon name={party.kind === "person" ? "ppl" : "biz"} />
      </span>
      <span className="m-tx">
        {party.name}
        {party.about ? <p>{party.about}</p> : null}
      </span>
      {party.role ? <Pill>{party.role}</Pill> : null}
    </>
  );
}

/** Who the file concerns: each one's part in it and what it is. */
export function SheetParties({
  workspaceId,
  doc,
  onEdit,
}: {
  workspaceId: string;
  doc: DocumentDetail;
  onEdit: () => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="m-pan">
      {doc.parties.length === 0 ? <p>{t("library.files.peopleNone")}</p> : null}
      {doc.parties.map((party) =>
        party.cardId === null ? (
          <div key={party.name} className="m-row">
            <Party party={party} />
          </div>
        ) : (
          <Link
            key={party.name}
            to="/w/$workspaceId/people"
            params={{ workspaceId }}
            search={{ card: party.cardId }}
            className="m-row no-underline"
          >
            <Party party={party} />
            <Icon name="go" />
          </Link>
        ),
      )}
      <Button variant="secondary" className="mt-[13px]" onClick={onEdit}>
        {t("library.files.peopleEdit")}
      </Button>
    </div>
  );
}
