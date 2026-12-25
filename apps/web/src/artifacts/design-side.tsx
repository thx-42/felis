import type { Canvas } from "@felis/shared";
import { useReactFlow } from "@xyflow/react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import type { DesignComment } from "./design-queries.ts";

/** What a comment is about: a point, the board, an element or its style. */
function aboutOf(comment: DesignComment, t: TFunction<"artifacts">): string {
  if (comment.element === null) {
    return comment.x === null ? t("editor.wholeBoard") : t("editor.point");
  }
  return comment.scope === "all" && comment.groupName !== null
    ? t("editor.onStyle", { group: comment.groupName })
    : t("editor.onElement");
}

/** The boards, to go to one, and the pins, open then settled. */
export function DesignSide({
  canvas,
  comments,
  titleOf,
}: {
  canvas: Canvas;
  comments: DesignComment[];
  titleOf: (file: string) => string;
}) {
  const { t } = useTranslation("artifacts");
  const flow = useReactFlow();
  return (
    <div className="m-mkprop">
      <div className="m-mkprop">
        <small className="m-lb" style={{ marginTop: 0 }}>
          {t("design.boards")}
        </small>
        <ul className="m-box" style={{ margin: 0, padding: "2px 12px" }}>
          {canvas.boards.map((board) => (
            <li key={board.file}>
              <button
                type="button"
                onClick={() =>
                  void flow.fitView({
                    nodes: [{ id: board.file }],
                    padding: 0.2,
                  })
                }
                className="m-row"
                style={{ width: "100%" }}
              >
                <span className="m-tx">
                  <b className="truncate">{board.title}</b>
                </span>
                <small className="m-hint2">
                  {board.w} × {board.h}
                </small>
              </button>
            </li>
          ))}
        </ul>
      </div>
      <div className="m-mkprop">
        <small className="m-lb">{t("design.comments")}</small>
        {comments.length === 0 ? (
          <p className="m-panel-note">{t("design.noComments")}</p>
        ) : (
          comments.map((comment, index) => (
            <div
              key={comment.id}
              className="m-pan"
              style={{
                margin: 0,
                padding: "10px 12px",
                opacity: comment.settled ? 0.65 : 1,
              }}
            >
              <b style={{ fontSize: 13 }}>
                {comment.settled ? "✓" : index + 1} · {titleOf(comment.board)}
                {" · "}
                {aboutOf(comment, t)}
              </b>
              <p style={{ margin: "4px 0", fontSize: 14 }}>{comment.text}</p>
              <small className="m-hint2" style={{ textAlign: "left" }}>
                {comment.settled
                  ? t("design.settled")
                  : t("design.open", { version: comment.version })}
              </small>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
