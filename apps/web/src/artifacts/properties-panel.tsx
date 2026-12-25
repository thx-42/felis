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
    <div className="m-mkfield">
      {swatches.length > 0 ? (
        <span className="m-mkswatch">
          {swatches.map((token) => (
            <button
              key={token.name}
              type="button"
              title={token.label}
              aria-label={token.label}
              aria-pressed={value === tokenReference(token)}
              onClick={() => use(token)}
              className={cn(value === tokenReference(token) && "m-on")}
              style={{ background: token.value }}
            />
          ))}
        </span>
      ) : null}
      <label className="m-mkrow">
        <span>{t(`editor.property.${property}`)}</span>
        <span className="flex items-center gap-[5px]" style={{ width: 126 }}>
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
            className="m-inp min-w-0 flex-1"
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
    <section className="m-mksect">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={open ? undefined : "m-closed"}
      >
        {t(`design.section.${name}`)}
        <Icon name="chevron" size={14} />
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
    <div className="m-panel-head">
      <b className="truncate">
        {more.length > 0
          ? t("design.picked", { count: editor.picks.length })
          : (picked.group ?? picked.tag)}
      </b>
      {more.length === 0 ? (
        <small className="m-hint2" style={{ textAlign: "left" }}>
          {picked.tag}
        </small>
      ) : null}
      <button
        type="button"
        aria-label={t("editor.unpick")}
        onClick={() => editor.setPicked(undefined)}
        className="m-ig"
        style={{ marginLeft: "auto" }}
      >
        <CloseIcon size={15} />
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
    <section
      aria-label={t("editor.properties")}
      // New elements, or the same reloaded: fields start from their look.
      key={picks
        .map((each) => `${each.board}:${each.id}:${JSON.stringify(each.look)}`)
        .join("|")}
      className="m-mkprop"
    >
      <PickedHead editor={editor} />
      {single && picked.group !== null && count > 1 ? (
        <p className="m-panel-note">
          {t("editor.group", { group: picked.group, count })}
        </p>
      ) : null}
      {single && picked.text !== null ? (
        <small className="m-hint2" style={{ textAlign: "left" }}>
          {t("editor.rewrite")}
        </small>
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
    </section>
  );
}
