import type { PersonCardDetail, PersonCardDocument } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
import { Chips } from "../kit/controls.tsx";
import { RowButton } from "../kit/row.tsx";
import { documentDate } from "../library/file-format.ts";
import { Paper } from "../library/paper.tsx";

function DocumentRow({
  doc,
  onOpen,
}: {
  doc: PersonCardDocument;
  onOpen: (path: string) => void;
}) {
  const { t, i18n } = useTranslation("people");
  return (
    <RowButton
      lead={<Paper type={doc.type} />}
      title={doc.name}
      text={documentDate(doc.date, i18n.language)}
      aside={<Pill>{doc.type ?? t("card.documentUntyped")}</Pill>}
      onClick={() => onOpen(doc.path)}
    />
  );
}

/** The Documents of a card: its files, filtered by type, opening the file. */
export function CardDocuments({
  workspaceId,
  card,
}: {
  workspaceId: string;
  card: PersonCardDetail;
}) {
  const { t } = useTranslation("people");
  const navigate = useNavigate();
  const [type, setType] = useState<string | null>(null);
  const types = [
    ...new Set(
      card.documents
        .map((doc) => doc.type)
        .filter((value): value is string => value !== null),
    ),
  ];
  const shown =
    type === null
      ? card.documents
      : card.documents.filter((doc) => doc.type === type);
  const open = (path: string) => {
    void navigate({
      to: "/w/$workspaceId/library",
      params: { workspaceId },
      search: { tab: "files", file: path },
    });
  };
  return (
    <>
      <h3 className="m-sub">{t("card.documentsTitle")}</h3>
      {types.length > 0 ? (
        <Chips
          label={t("card.documentTypes")}
          value={type ?? "all"}
          options={[
            { id: "all", label: t("card.documentsAll") },
            ...types.map((one) => ({ id: one, label: one })),
          ]}
          onChange={(id) => setType(id === "all" ? null : id)}
          className="pt-0!"
        />
      ) : null}
      <div className="m-box">
        {shown.map((doc) => (
          <DocumentRow key={doc.path} doc={doc} onOpen={open} />
        ))}
      </div>
    </>
  );
}
