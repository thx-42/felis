import { type GroupColor, groupColors } from "@felis/shared";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Input } from "../ui/input.tsx";

/** The name, kept once one leaves the field or presses Enter. */
export function RoleName({
  name,
  disabled,
  onRename,
}: {
  name: string;
  disabled: boolean;
  onRename: (name: string) => void;
}) {
  const { t } = useTranslation("manage");
  const id = useId();
  const [draft, setDraft] = useState(name);
  const keep = () => {
    const next = draft.trim();
    if (next === "") setDraft(name);
    else if (next !== name) onRename(next);
  };
  return (
    <label htmlFor={id} className="field label">
      {t("name")}
      <Input
        id={id}
        value={draft}
        maxLength={40}
        disabled={disabled}
        autoComplete="off"
        className="font-normal"
        onChange={(event) => setDraft(event.target.value)}
        onBlur={keep}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.nativeEvent.isComposing) keep();
        }}
      />
    </label>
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
    <fieldset className="field border-0 p-0" disabled={disabled}>
      <legend className="label mb-1.5">{t("manage:color")}</legend>
      <div className="flex flex-wrap gap-1">
        {groupColors.map((color) => (
          <button
            key={color}
            type="button"
            aria-pressed={color === value}
            aria-label={t(`rooms:org.colors.${color}`)}
            title={t(`rooms:org.colors.${color}`)}
            onClick={() => onChange(color)}
            className={cn(
              `org-${color} grid size-9 place-items-center rounded-full border-2 border-transparent aria-pressed:border-ink max-md:size-[var(--touch)]`,
            )}
          >
            <span className="org-dot size-[22px] rounded-full" />
          </button>
        ))}
      </div>
    </fieldset>
  );
}
