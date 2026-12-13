import type { DesignToken } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { CloseIcon } from "../ui/close-icon.tsx";
import { type Picked, tellBoard } from "./design-bridge.ts";
import { Icon } from "./design-icons.tsx";
import { commonValue } from "./design-selection.ts";
import { ElementComment } from "./element-comment.tsx";
import { colorTokens, tokenReference } from "./tweaks-model.ts";
import type { DesignChange, DesignEditor } from "./use-design-editor.ts";

const textTags = /^(h[1-6]|p|span|a|button|label|li|strong|em|small)$/;
const sections = [
  { name: "text", fields: ["font-size", "font-weight", "color", "text-align"] },
  { name: "size", fields: ["width", "height"] },
  { name: "layout", fields: ["gap", "padding", "margin"] },
  {
    name: "appearance",
    fields: ["background-color", "border-radius", "opacity"],
  },
] as const;
type Property = (typeof sections)[number]["fields"][number];
const colors = new Set<Property>(["color", "background-color"]);

/** One property: shown at once on the board, saved when left. */
function Field({
  picks,
  property,
  frame,
  tokens,
  onSave,
}: {
  picks: Picked[];
  property: Property;
  frame: Window | undefined;
  tokens: DesignToken[];
  onSave: (value: string) => void;
}) {
  const { t } = useTranslation("artifacts");
  // Several elements that differ read as mixed, until a value is given.
  const shared = commonValue(picks, property);
  const saved = shared ?? "";
  const [value, setValue] = useState(saved);
  const change = (next: string) => {
    setValue(next);
    for (const each of picks) {
      tellBoard(frame, { kind: "style", id: each.id, property, value: next });
    }
  };
  const commit = () => {
    const next = value.trim();
    if (next !== saved && !(shared === undefined && next === "")) onSave(next);
  };
  const swatches = colors.has(property) ? tokens : [];
  const use = (token: DesignToken) => {
    const reference = tokenReference(token);
    change(reference);
    onSave(reference);
  };
  return (
    <div className="grid gap-1.5">
      {swatches.length > 0 ? (
        <span className="flex flex-wrap items-center gap-1">
          {swatches.map((token) => (
            <button
              key={token.name}
              type="button"
              title={token.label}
              aria-label={token.label}
              aria-pressed={value === tokenReference(token)}
              onClick={() => use(token)}
              className={cn(
                "size-5 rounded-full border border-line-2",
                value === tokenReference(token) && "ring-2 ring-accent",
              )}
              style={{ background: token.value }}
            />
          ))}
        </span>
      ) : null}
      <label className="flex items-center justify-between gap-2 text-[13px]">
        <span className="t2">{t(`editor.property.${property}`)}</span>
        <span className="flex w-32 items-center gap-1">
          {colors.has(property) && /^#[0-9A-F]{6}$/i.test(value) ? (
            <input
              type="color"
              aria-label={t(`editor.property.${property}`)}
              value={value}
              onChange={(event) => change(event.target.value.toUpperCase())}
              onBlur={commit}
              className="size-5 flex-none border-0 bg-transparent p-0"
            />
          ) : null}
          <input
            value={value}
            placeholder={shared === undefined ? t("design.mixed") : undefined}
            maxLength={100}
            onChange={(event) => change(event.target.value)}
            onBlur={commit}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
            className="input mono h-8 w-full min-w-0 px-2 text-xs"
          />
        </span>
      </label>
    </div>
  );
}

/** A foldable group of fields; open at first. */
function Section({
  name,
  children,
}: {
  name: (typeof sections)[number]["name"];
  children: ReactNode;
}) {
  const { t } = useTranslation("artifacts");
  const [open, setOpen] = useState(true);
  return (
    <section className="grid gap-2 border-b border-line px-3 py-2">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex h-6 items-center justify-between text-xs font-semibold text-ink-2"
      >
        {t(`design.section.${name}`)}
        <span className={open ? "" : "-rotate-90"}>
          <Icon name="chevron" size={14} />
        </span>
      </button>
      {open ? children : null}
    </section>
  );
}

/** What is picked: its style group or tag, or how many elements. */
function PickedHead({ editor }: { editor: DesignEditor }) {
  const { t } = useTranslation("artifacts");
  const [picked, ...more] = editor.picks;
  if (!picked) return null;
  return (
    <div className="flex items-baseline gap-2 border-b border-line px-3 py-2">
      <b className="truncate">
        {more.length > 0
          ? t("design.picked", { count: editor.picks.length })
          : (picked.group ?? picked.tag)}
      </b>
      {more.length === 0 ? (
        <small className="t3 mono text-xs">{picked.tag}</small>
      ) : null}
      <button
        type="button"
        aria-label={t("editor.unpick")}
        onClick={() => editor.setPicked(undefined)}
        className="icon-btn ml-auto size-6 text-sm"
      >
        <CloseIcon size={14} />
      </button>
    </div>
  );
}

const isText = (picked: Picked) =>
  picked.text !== null || textTags.test(picked.tag);

/**
 * The picked elements' look, changed by hand (several at once: what they
 * share, one change for all, one version), and a comment for the agent.
 */
export function PropertiesPanel({
  artifactId,
  editor,
  titleOf,
  tokens,
  save,
}: {
  artifactId: string;
  editor: DesignEditor;
  tokens: DesignToken[];
  titleOf: (file: string) => string;
  save: (change: DesignChange) => void;
}) {
  const { t } = useTranslation("artifacts");
  const picks = editor.picks;
  const [picked, ...more] = picks;
  if (!picked) return null;
  const single = more.length === 0;
  const count = editor.groupCount(picked.group);
  const saveStyle = (property: Property) => (value: string) =>
    save({
      board: picked.board,
      edits: picks.map((each) => ({
        id: each.id,
        style: { [property]: value },
      })),
    });
  return (
    <aside
      aria-label={t("editor.properties")}
      // New elements, or the same reloaded: fields start from their look.
      key={picks
        .map((each) => `${each.board}:${each.id}:${JSON.stringify(each.look)}`)
        .join("|")}
      className="flex min-h-full flex-col"
    >
      <PickedHead editor={editor} />
      {single && picked.group !== null && count > 1 ? (
        <p className="mx-3 mt-2 rounded-sm bg-hover px-2 py-1.5 text-xs">
          {t("editor.group", { group: picked.group, count })}
        </p>
      ) : null}
      {single && picked.text !== null ? (
        <small className="t3 px-3 pt-2 text-xs">{t("editor.rewrite")}</small>
      ) : null}
      {sections
        .filter((section) => section.name !== "text" || picks.every(isText))
        .map((section) => (
          <Section key={section.name} name={section.name}>
            {section.fields.map((property) => (
              <Field
                key={property}
                picks={picks}
                property={property}
                frame={editor.frameOf(picked.board)}
                tokens={colorTokens(tokens)}
                onSave={saveStyle(property)}
              />
            ))}
          </Section>
        ))}
      {single ? (
        <ElementComment
          artifactId={artifactId}
          boardTitle={titleOf(picked.board)}
          editor={editor}
          count={count}
        />
      ) : null}
    </aside>
  );
}
