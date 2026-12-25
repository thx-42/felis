import { type GroupColor, groupColors } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import { groupHue } from "../org/group-hue.ts";

/** The name in large, kept once one leaves the field or presses Enter. */
export function RoleName({
  name,
  disabled = false,
  className,
  onRename,
}: {
  name: string;
  disabled?: boolean;
  className?: string;
  onRename: (name: string) => void;
}) {
  const { t } = useTranslation("manage");
  const [draft, setDraft] = useState(name);
  const keep = () => {
    const next = draft.trim();
    if (next === "") setDraft(name);
    else if (next !== name) onRename(next);
  };
  return (
    <input
      aria-label={t("name")}
      className={cn("m-rnm", className)}
      value={draft}
      maxLength={40}
      disabled={disabled}
      autoComplete="off"
      onChange={(event) => setDraft(event.target.value)}
      onBlur={keep}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) keep();
      }}
    />
  );
}

export function RoleColors({
  value,
  disabled = false,
  onChange,
}: {
  value: GroupColor;
  disabled?: boolean;
  onChange: (color: GroupColor) => void;
}) {
  const { t } = useTranslation(["manage", "rooms"]);
  return (
    <fieldset
      className="m-hub m-0 border-0 p-0"
      disabled={disabled}
      aria-label={t("manage:color")}
    >
      {groupColors.map((color) => (
        <button
          key={color}
          type="button"
          aria-pressed={color === value}
          aria-label={t(`rooms:org.colors.${color}`)}
          title={t(`rooms:org.colors.${color}`)}
          onClick={() => onChange(color)}
          className={cn(
            color === value && "m-on",
            color === "grey" && "m-grey",
          )}
          style={skin({ h: groupHue[color] })}
        />
      ))}
    </fieldset>
  );
}
