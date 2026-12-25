import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { skin } from "../kit/hue.ts";
import { entryTitle } from "./trace-export.ts";
import { categoryHues, type TracePoint } from "./trace-model.ts";
import { formatCompact } from "./use-trace.ts";

function Bar({ point, label }: { point: TracePoint; label: string }) {
  return (
    <div className="m-cbr" role="img" aria-label={label}>
      {point.alive.map((piece) => (
        <i
          key={`${piece.index}-${piece.category}`}
          style={{
            ...skin({ h: categoryHues[piece.category] }),
            flex: String(piece.tokens),
          }}
        />
      ))}
    </div>
  );
}

/** The pieces alive at one point, in send order, with what was already cached. */
export function Composition({
  points,
  point,
  cached,
  onSelect,
}: {
  points: readonly TracePoint[];
  point: TracePoint;
  cached?: number | null;
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  if (point.alive.length === 0) {
    return (
      <p className="m-hint2" style={{ textAlign: "left" }}>
        {t("detail.aliveEmpty")}
      </p>
    );
  }
  let running = 0;
  return (
    <>
      <Bar point={point} label={t("detail.composition")} />
      <div className="m-cls">
        {point.alive.map((piece) => {
          running += piece.tokens;
          const source = points[piece.index];
          if (source === undefined) return null;
          const mark =
            cached !== null && cached !== undefined && running <= cached;
          return (
            <button
              key={`${piece.index}-${piece.category}`}
              type="button"
              onClick={() => onSelect(piece.index)}
            >
              <i style={skin({ h: categoryHues[piece.category] })} />
              <span className="m-gr">{entryTitle(source.entry, locale)}</span>
              {mark ? (
                <span className="m-pc2">{t("detail.cached")}</span>
              ) : null}
              <b>{formatCompact(piece.tokens, locale)}</b>
            </button>
          );
        })}
      </div>
    </>
  );
}
