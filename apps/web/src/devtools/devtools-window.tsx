import { contextCategories } from "@felis/shared";
import { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { entryTitle } from "./trace-export.ts";
import {
  type AlivePiece,
  categoryHues,
  type TracePoint,
} from "./trace-model.ts";
import {
  contextPercent,
  formatCompact,
  formatNumber,
  formatPercent,
  type WindowControl,
} from "./use-trace.ts";

const shape = [
  "..##........##..",
  "..###......###..",
  "..####....####..",
  ".##############.",
  ".##############.",
  "################",
  "################",
  "################",
  "################",
  ".##############.",
  "..############..",
  "....########....",
] as const;

const cells = [...shape.join("")];
const lattice = cells.map((cell, index) => ({
  cell,
  index,
  key: `cell-${index}`,
}));
const eyes = new Set([97, 98, 109, 110]);
const order = cells
  .map((cell, index) => (cell === "#" ? index : -1))
  .filter((index) => index >= 0 && !eyes.has(index))
  .reverse();

function ownership(
  point: TracePoint,
  windowTokens: number,
): { own: Map<number, AlivePiece>; limit: number | undefined } {
  const total = Math.max(order.length, 1);
  const own = new Map<number, AlivePiece>();
  let next = 0;
  for (const piece of point.alive) {
    const count = Math.max(
      piece.tokens > 300 ? 1 : 0,
      Math.round((piece.tokens / Math.max(windowTokens, 1)) * total),
    );
    for (let step = 0; step < count && next < total; step += 1) {
      const cell = order[next];
      if (cell !== undefined) own.set(cell, piece);
      next += 1;
    }
  }
  return { own, limit: order[Math.floor(total * 0.9)] };
}

function Cell({
  piece,
  points,
  selected,
  point,
  onSelect,
}: {
  piece: AlivePiece;
  points: readonly TracePoint[];
  selected: number;
  point: TracePoint;
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const entry = points[piece.index]?.entry;
  if (entry === undefined) return null;
  const isSelected = piece.index === selected;
  const dimmed =
    !isSelected &&
    selected >= 0 &&
    point.alive.some((item) => item.index === selected);
  return (
    <button
      type="button"
      className={cn("m-f", isSelected && "m-se", dimmed && "m-dm")}
      style={skin({ h: categoryHues[piece.category] })}
      title={t("detail.cellTitle", {
        title: entryTitle(entry, locale),
        tokens: formatNumber(piece.tokens, locale),
      })}
      aria-label={entryTitle(entry, locale)}
      tabIndex={-1}
      onClick={() => onSelect(piece.index)}
    />
  );
}

function Grid({
  points,
  point,
  selected,
  windowTokens,
  onSelect,
}: {
  points: readonly TracePoint[];
  point: TracePoint;
  selected: number;
  windowTokens: number;
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation("devtools");
  const { own, limit } = useMemo(
    () => ownership(point, windowTokens),
    [point, windowTokens],
  );
  return (
    <fieldset
      className="m-set0 m-mos m-dm3"
      aria-label={t("detail.windowFill", {
        percent: Math.round(contextPercent(point.total, windowTokens)),
      })}
    >
      {lattice.map(({ cell, index, key }) => {
        if (cell !== "#") return <b key={key} />;
        if (eyes.has(index)) return <s key={key} className="m-ey" />;
        const piece = own.get(index);
        if (piece !== undefined) {
          return (
            <Cell
              key={key}
              piece={piece}
              points={points}
              selected={selected}
              point={point}
              onSelect={onSelect}
            />
          );
        }
        return (
          <s key={key} className={index === limit ? "m-lim" : undefined} />
        );
      })}
    </fieldset>
  );
}

function Legend({ point }: { point: TracePoint }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  return (
    <>
      {contextCategories.map((category) => (
        <div
          key={category}
          className="m-ctl"
          style={skin({ h: categoryHues[category] })}
        >
          <i />
          <span className="m-gr">{t(`categories.${category}`)}</span>
          <b>{formatCompact(point.composition[category], locale)}</b>
        </div>
      ))}
    </>
  );
}

function WindowField({ windowControl }: { windowControl: WindowControl }) {
  const { t } = useTranslation("devtools");
  return (
    <label className="m-dwin">
      <span>{t("window")}</span>
      <input
        type="number"
        min={1}
        value={windowControl.input}
        aria-label={t("window")}
        onChange={(event) => windowControl.onInput(event.target.value)}
        onBlur={windowControl.onCommit}
        onKeyDown={(event) => {
          if (event.key === "Enter") windowControl.onCommit();
        }}
      />
    </label>
  );
}

export function ContextWindow({
  points,
  stepIndex,
  selected,
  windowTokens,
  windowControl,
  onSelect,
}: {
  points: readonly TracePoint[];
  stepIndex: number;
  selected: number;
  windowTokens: number;
  windowControl: WindowControl;
  onSelect: (index: number) => void;
}) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const point = points[stepIndex];
  if (point === undefined) return null;
  const step = t("detail.atStep", { index: stepIndex + 1 });
  return (
    <div className="m-dwn">
      <Grid
        points={points}
        point={point}
        selected={selected}
        windowTokens={windowTokens}
        onSelect={onSelect}
      />
      <div className="m-dpc">
        <b>{formatPercent(point.total, windowTokens, locale)}</b>
        <span>
          {t("detail.ofWindow", {
            used: formatCompact(point.total, locale),
            window: formatCompact(windowTokens, locale),
          })}
          {stepIndex < points.length - 1 ? step : null}
        </span>
      </div>
      <WindowField windowControl={windowControl} />
      <Legend point={point} />
      <p className="m-hint2" style={{ textAlign: "left" }}>
        {t("detail.cellHint", {
          tokens: formatNumber(
            Math.round(windowTokens / Math.max(order.length, 1)),
            locale,
          ),
        })}
      </p>
    </div>
  );
}
