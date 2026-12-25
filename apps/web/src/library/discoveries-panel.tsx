import type { Discovery, Knowledge } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { IconTile } from "../kit/bits.tsx";
import type { IconName } from "../kit/icon.tsx";
import { RowButton } from "../kit/row.tsx";
import { documentDate } from "./file-format.ts";
import { useDiscoveries } from "./knowledge-queries.ts";
import { QuestionDeck } from "./question-deck.tsx";

type Remark = Exclude<Discovery, { kind: "question" }>;

const atFirst = 3;
const fieldIcon: Record<"phone" | "email" | "address", IconName> = {
  phone: "phone",
  email: "msg",
  address: "pin",
};

/** A near deadline or two details that disagree: one line, which leads to where it is settled. */
function RemarkRow({
  workspaceId,
  item,
}: {
  workspaceId: string;
  item: Remark;
}) {
  const { t, i18n } = useTranslation("rooms");
  const navigate = useNavigate();
  const params = { workspaceId };
  if (item.kind === "deadline")
    return (
      <RowButton
        lead={<IconTile name="cal" />}
        title={t("library.links.deadline", {
          title: item.title,
          date: documentDate(item.due, i18n.language),
        })}
        text={item.question ?? item.documentTitle}
        onClick={() =>
          void navigate({
            to: "/w/$workspaceId/library",
            params,
            search: { tab: "files", file: item.path },
          })
        }
      />
    );
  return (
    <RowButton
      lead={<IconTile name={fieldIcon[item.field]} />}
      title={t(`library.links.conflict.${item.field}`, { name: item.name })}
      text={item.values.map((value) => value.label).join(" · ")}
      onClick={() =>
        void navigate({
          to: "/w/$workspaceId/people",
          params,
          search: { card: item.cardId },
        })
      }
    />
  );
}

/** What stands out in the files: links to confirm, then deadlines and details that disagree. */
export function DiscoveriesPanel({
  workspaceId,
  graph,
}: {
  workspaceId: string;
  graph: Knowledge;
}) {
  const { t } = useTranslation("rooms");
  const items = useDiscoveries(workspaceId).data ?? [];
  const [all, setAll] = useState(false);
  const questions = items.filter((item) => item.kind === "question");
  const remarks = items.filter((item) => item.kind !== "question");
  const shown = all ? remarks : remarks.slice(0, atFirst);
  return (
    <>
      <QuestionDeck workspaceId={workspaceId} items={questions} graph={graph} />
      {remarks.length ? (
        <section className="m-pan" aria-label={t("library.links.noticed")}>
          <h3>{t("library.links.noticed")}</h3>
          {shown.map((item) => (
            <RemarkRow
              key={
                item.kind === "deadline"
                  ? `${item.path}:${item.due}:${item.title}`
                  : `${item.cardId}:${item.field}`
              }
              workspaceId={workspaceId}
              item={item}
            />
          ))}
          {shown.length < remarks.length ? (
            <button
              type="button"
              className="m-qmore"
              onClick={() => setAll(true)}
            >
              {t("library.files.showMore", {
                remaining: remarks.length - shown.length,
              })}
            </button>
          ) : null}
        </section>
      ) : null}
    </>
  );
}
