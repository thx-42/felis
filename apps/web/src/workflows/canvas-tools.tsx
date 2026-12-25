import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { isComposing } from "../lib/composing.ts";
import { Button } from "../ui/button.tsx";
import { Glyph } from "./node-icon.tsx";

export type CanvasTool = "select" | "comment" | "draw";

function ToolButton({
  active,
  glyph,
  label,
  onClick,
}: {
  active: boolean;
  glyph: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className="h-9 w-9"
      aria-pressed={active}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Glyph name={glyph} />
    </Button>
  );
}

function GroupForm({
  onGroup,
  onCancel,
}: {
  onGroup: (label: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("workflows");
  const [name, setName] = useState(() => t("group.defaultLabel"));
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    input.current?.select();
  }, []);

  function submit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    onGroup(name.trim() || t("group.defaultLabel"));
  }

  return (
    <form className="flow-group-form" onSubmit={submit}>
      <input
        ref={input}
        type="text"
        maxLength={80}
        aria-label={t("group.nameLabel")}
        value={name}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (isComposing(event)) {
            if (event.key === "Enter") event.preventDefault();
            return;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
          }
        }}
      />
      <Button
        type="submit"
        variant="ghost"
        size="icon"
        className="h-9 w-9"
        aria-label={t("group.create")}
        title={t("group.create")}
      >
        <Glyph name="check" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="h-9 w-9"
        aria-label={t("group.cancel")}
        title={t("group.cancel")}
        onClick={onCancel}
      >
        <Glyph name="close" />
      </Button>
    </form>
  );
}

/** The canvas tools: selection, annotations, grouping and the node library. */
export function CanvasTools({
  tool,
  onToolChange,
  libraryOpen,
  onToggleLibrary,
  groupDisabled,
  onGroup,
}: {
  tool: CanvasTool;
  onToolChange: (tool: CanvasTool) => void;
  libraryOpen: boolean;
  onToggleLibrary: () => void;
  groupDisabled: boolean;
  onGroup: (label: string) => void;
}) {
  const { t } = useTranslation("workflows");
  const [groupOpen, setGroupOpen] = useState(false);

  return (
    <div className="flow-tools" role="toolbar" aria-label={t("tools.label")}>
      <ToolButton
        active={tool === "select"}
        glyph="arrow_selector_tool"
        label={t("tools.select")}
        onClick={() => onToolChange("select")}
      />
      <ToolButton
        active={tool === "comment"}
        glyph="sticky_note_2"
        label={t("tools.comment")}
        onClick={() => onToolChange("comment")}
      />
      <ToolButton
        active={tool === "draw"}
        glyph="draw"
        label={t("tools.draw")}
        onClick={() => onToolChange("draw")}
      />
      <Button
        variant="ghost"
        size="icon"
        className="h-9 w-9"
        disabled={groupDisabled}
        aria-label={t("tools.group")}
        title={t("tools.group")}
        onClick={() => setGroupOpen(true)}
      >
        <Glyph name="select_all" />
      </Button>
      {groupOpen ? (
        <GroupForm
          onGroup={(label) => {
            onGroup(label);
            setGroupOpen(false);
          }}
          onCancel={() => setGroupOpen(false)}
        />
      ) : null}
      <Button
        variant="ghost"
        size="icon"
        className="h-9 w-9"
        aria-expanded={libraryOpen}
        aria-label={t("tools.add")}
        title={t("tools.add")}
        onClick={onToggleLibrary}
      >
        <Glyph name="add_box" />
      </Button>
    </div>
  );
}
