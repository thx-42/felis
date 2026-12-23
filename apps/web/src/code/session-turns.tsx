import type { ProjectSession, SessionCheckpoint } from "@felis/shared";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { useRestoreCheckpoint } from "./review-queries.ts";

function timeOf(iso: string): string {
  return new Intl.DateTimeFormat(currentLocale(), {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

/** The index under the pointer, for the drag that rereads a turn. */
function indexAt(
  track: HTMLElement | null,
  clientX: number,
  count: number,
): number | undefined {
  if (track === null || count === 0) return undefined;
  const box = track.getBoundingClientRect();
  if (box.width <= 0) return undefined;
  const ratio = (clientX - box.left) / box.width;
  return Math.min(count - 1, Math.max(0, Math.floor(ratio * count)));
}

/**
 * The turns of a conversation as a pixel timeline: click or drag to reread
 * one turn's changes, with the way back to the last one.
 */
export function TurnTimeline({
  checkpoints,
  selected,
  onSelect,
}: {
  checkpoints: readonly SessionCheckpoint[];
  selected: number;
  onSelect: (n: number) => void;
}) {
  const { t } = useTranslation("projects");
  const track = useRef<HTMLFieldSetElement>(null);
  const dragging = useRef(false);
  const pick = (clientX: number) => {
    const index = indexAt(track.current, clientX, checkpoints.length);
    const checkpoint = index === undefined ? undefined : checkpoints[index];
    if (checkpoint !== undefined && checkpoint.n !== selected) {
      onSelect(checkpoint.n);
    }
  };
  const current =
    checkpoints.find((entry) => entry.n === selected) ?? checkpoints.at(-1);
  const last = checkpoints.at(-1);
  if (current === undefined || last === undefined) return null;
  return (
    <div className="m-tm m-code-turns-timeline">
      <div className="m-tml">
        <b>{t("code.diff.turn", { n: current.n })}</b>
        {current.n < last.n ? (
          <button type="button" onClick={() => onSelect(last.n)}>
            {t("code.diff.backNow")}
          </button>
        ) : (
          <span>{t("code.diff.dragHint")}</span>
        )}
      </div>
      <fieldset
        ref={track}
        aria-label={t("code.diff.turns")}
        className="m-grn m-code-fieldset"
        onPointerDown={(event) => {
          dragging.current = true;
          event.currentTarget.setPointerCapture?.(event.pointerId);
          pick(event.clientX);
        }}
        onPointerMove={(event) => {
          if (dragging.current) pick(event.clientX);
        }}
        onPointerUp={(event) => {
          dragging.current = false;
          event.currentTarget.releasePointerCapture?.(event.pointerId);
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
      >
        {checkpoints.map((checkpoint, index) => (
          <button
            key={checkpoint.n}
            type="button"
            className={cn(
              checkpoint.n === current.n
                ? "m-on"
                : checkpoint.n < current.n
                  ? "m-f"
                  : undefined,
            )}
            aria-label={t("code.diff.turnAt", {
              n: checkpoint.n,
              time: timeOf(checkpoint.createdAt),
            })}
            aria-pressed={checkpoint.n === current.n}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(checkpoint.n);
            }}
          >
            {Array.from({ length: 4 + (index % 3) }, (_, pixel) => (
              // The pixels of one turn have no ids: their order is their place.
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              <s key={pixel} />
            ))}
          </button>
        ))}
      </fieldset>
    </div>
  );
}

/** Puts the session's folder back as the chosen turn left it, once told what goes. */
export function RestoreTurn({
  workspaceId,
  session,
  turn,
}: {
  workspaceId: string;
  session: ProjectSession;
  turn: number;
}) {
  const { t } = useTranslation("projects");
  const restore = useRestoreCheckpoint(workspaceId, session);
  const [asked, setAsked] = useState<number | undefined>(undefined);
  return (
    <>
      <button
        type="button"
        className="m-bt m-sm"
        disabled={restore.isPending}
        onClick={() => setAsked(turn)}
      >
        {t("code.diff.restore")}
      </button>
      {asked === undefined ? null : (
        <FormDialog
          title={t("code.diff.restoreTitle", { n: asked })}
          submitLabel={t("code.diff.restore")}
          canSubmit
          state={restore}
          onClose={() => setAsked(undefined)}
          onSubmit={() =>
            restore.mutate(asked, { onSuccess: () => setAsked(undefined) })
          }
        >
          <p className="text-sm">{t("code.diff.restoreBody", { n: asked })}</p>
        </FormDialog>
      )}
    </>
  );
}
