import type { DocumentSummary, FollowUp } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Dither, Pix } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { RowButton } from "../kit/row.tsx";
import { titleOf } from "./file-filters.ts";
import { type FilesLayout, filesLayouts } from "./file-layout.ts";
import { Highlight } from "./highlight.tsx";

/** When a search finds a figure or a sentence, the best match comes first. */
export function AnswerCard({
  documents,
  query,
  onOpen,
}: {
  documents: readonly DocumentSummary[];
  query: string;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const best = documents.find(
    (doc) => doc.hit?.where === "data" || doc.hit?.where === "text",
  );
  if (!best?.hit) return null;
  return (
    <div className="m-pan m-found">
      <Dither />
      <div className="text-sm text-ink-2">
        {best.classifiedBy
          ? t("library.files.answer.by", { name: best.classifiedBy })
          : t("library.files.answer.found")}
      </div>
      <h3 className="wrap-anywhere">
        <Highlight text={best.hit.snippet} query={query} />
      </h3>
      <button
        type="button"
        className="m-lk2 mt-2"
        onClick={() => onOpen(best.path)}
      >
        {t("library.files.answer.open", { name: titleOf(best) })}
      </button>
    </div>
  );
}

/** What needs the person, then what is being read now. */
export function AttentionCards({
  questions,
  reading,
  onOpen,
}: {
  questions: readonly FollowUp[];
  reading: readonly DocumentSummary[];
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <>
      {questions.map((one) => (
        <div key={one.id} className="m-pan">
          <RowButton
            title={one.question ?? one.title}
            text={one.document.name}
            aside={<span className="m-dot" />}
            onClick={() => onOpen(one.document.path)}
          />
        </div>
      ))}
      {reading.length > 0 ? (
        <div className="m-pan">
          <div className="m-flx">
            <span className="m-gr">
              {t("library.files.attention.reading", { count: reading.length })}
            </span>
            <Pix />
          </div>
          {reading.slice(0, 3).map((doc) => (
            <button
              key={doc.path}
              type="button"
              className="mt-[5px] block max-w-full truncate text-left text-sm text-ink-2 hover:text-ink"
              onClick={() => onOpen(doc.path)}
            >
              {titleOf(doc)}
            </button>
          ))}
        </div>
      ) : null}
    </>
  );
}

/** List or grid, remembered in this browser: the button names the other one. */
export function LayoutSwitch({
  layout,
  onLayout,
}: {
  layout: FilesLayout;
  onLayout: (next: FilesLayout) => void;
}) {
  const { t } = useTranslation("rooms");
  const other = filesLayouts.find((entry) => entry !== layout) ?? layout;
  return (
    <button
      type="button"
      title={t("library.files.layout.label")}
      onClick={() => onLayout(other)}
    >
      <Icon name={other === "list" ? "list" : "all"} />
      {t(`library.files.layout.${other}`)}
    </button>
  );
}
