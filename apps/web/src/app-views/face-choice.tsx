import {
  type AgentAppearance,
  agentAppearanceSchema,
  isSingleIcon,
  randomAppearance,
  WORKSPACE_COLORS,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { CatStudio } from "../avatar/cat-studio.tsx";
import { cn } from "../lib/cn.ts";
import {
  type PickedPhoto,
  WorkspacePhoto,
} from "../onboarding/workspace-photo.tsx";
import { Input } from "../ui/input.tsx";
import { initials } from "../ui/workspace-face.tsx";
import { EmojiChoice } from "./emoji-choice.tsx";

const kinds = ["initials", "image", "cat", "emoji"] as const;
type Kind = (typeof kinds)[number];

/** The name of each swatch for a screen reader, in `WORKSPACE_COLORS` order. */
const colorNames = [
  "blue",
  "green",
  "pink",
  "gold",
  "red",
  "teal",
  "violet",
  "orange",
] as const;

/** What was chosen to stand for a workspace, with its colour. */
export type FaceChoice = {
  kind: Kind;
  color: string;
  emoji: string;
  cat: AgentAppearance;
  photo: PickedPhoto | undefined;
};

export function startingChoice(from?: {
  icon?: string;
  color?: string;
  cat?: AgentAppearance | null;
  avatarUrl?: string | null;
}): FaceChoice {
  const emoji = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
  const icon = from?.icon ?? "";
  return {
    kind: from?.avatarUrl
      ? "image"
      : from?.cat
        ? "cat"
        : emoji.test(icon)
          ? "emoji"
          : "initials",
    color: from?.color ?? WORKSPACE_COLORS[0],
    emoji: emoji.test(icon) ? icon : "🏠",
    cat: from?.cat ?? agentAppearanceSchema.parse(randomAppearance()),
    photo: undefined,
  };
}

/** The stored fields a choice stands for; a photo is uploaded apart. */
export function lookOf(choice: FaceChoice) {
  return {
    icon: choice.kind === "emoji" ? choice.emoji : "",
    cat: choice.kind === "cat" ? choice.cat : null,
    color: choice.color as (typeof WORKSPACE_COLORS)[number],
  };
}

function Colors({
  value,
  onChange,
}: {
  value: string;
  onChange: (color: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <fieldset className="field m-0 border-0 p-0">
      <legend className="label mb-2 p-0">{t("face.background")}</legend>
      <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-2">
        {WORKSPACE_COLORS.map((color, index) => (
          <button
            key={color}
            type="button"
            aria-label={t(`org.colors.${colorNames[index] ?? "blue"}`)}
            aria-pressed={color === value}
            onClick={() => onChange(color)}
            style={{ background: color }}
            className="size-7 justify-self-start rounded-full aria-pressed:shadow-[0_0_0_2px_var(--surface),0_0_0_4px_var(--ink)]"
          />
        ))}
      </div>
    </fieldset>
  );
}

function FaceTabs({
  current,
  onPick,
}: {
  current: Kind;
  onPick: (kind: Kind) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div role="tablist" className="flex gap-1 rounded-md bg-raised p-1">
      {kinds.map((kind, index) => (
        <button
          key={kind}
          id={`face-tab-${kind}`}
          type="button"
          role="tab"
          aria-selected={current === kind}
          aria-controls="face-panel"
          onClick={() => onPick(kind)}
          onKeyDown={(event) => {
            if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
            event.preventDefault();
            const step = event.key === "ArrowRight" ? 1 : -1;
            const next = kinds[(index + step + kinds.length) % kinds.length];
            if (next !== undefined) onPick(next);
          }}
          className={cn(
            "flex-1 rounded-sm px-2 py-1.5 text-sm",
            current === kind ? "bg-surface font-semibold" : "text-ink-2",
          )}
        >
          {t(`face.${kind}`)}
        </button>
      ))}
    </div>
  );
}

/** The four ways to give a workspace a face, and its colour. */
export function FaceFields({
  name,
  current,
  choice,
  onChange,
}: {
  name: string;
  /** The photo already stored. */
  current?: string | null;
  choice: FaceChoice;
  onChange: (choice: FaceChoice) => void;
}) {
  const { t } = useTranslation("rooms");
  const [typed, setTyped] = useState("");
  const set = (change: Partial<FaceChoice>) =>
    onChange({ ...choice, ...change });
  return (
    <div className="grid gap-x-7 gap-y-4 sm:grid-cols-[7.5rem_1fr]">
      <div className="order-2 sm:order-1 sm:pt-11">
        <Colors value={choice.color} onChange={(color) => set({ color })} />
      </div>
      <div className="order-1 flex min-w-0 flex-col gap-3 sm:order-2">
        <FaceTabs current={choice.kind} onPick={(kind) => set({ kind })} />
        <div
          id="face-panel"
          role="tabpanel"
          aria-labelledby={`face-tab-${choice.kind}`}
          className={cn(
            "flex min-h-32 flex-col gap-3 overflow-y-auto",
            choice.kind === "cat" ? "max-h-[72dvh]" : "max-h-[55dvh]",
          )}
        >
          {choice.kind === "initials" ? (
            <p
              className="mx-auto my-auto grid size-20 place-items-center rounded-lg bg-raised text-3xl font-semibold"
              style={{ boxShadow: `inset 0 0 0 2px ${choice.color}` }}
            >
              {initials(name)}
            </p>
          ) : choice.kind === "image" ? (
            <div className="mx-auto my-auto flex flex-col items-center gap-2">
              <WorkspacePhoto
                fallback="+"
                current={current ?? null}
                photo={choice.photo}
                onPhoto={(photo) => set({ photo })}
              />
              <p className="t3 text-sm">{t("face.pickImage")}</p>
            </div>
          ) : choice.kind === "cat" ? (
            <CatStudio
              seed={name || "felis"}
              kind="agent"
              appearance={choice.cat}
              onChange={(cat) => set({ cat })}
            />
          ) : (
            <>
              <EmojiChoice
                value={choice.emoji}
                onChange={(emoji) => set({ emoji })}
              />
              <Input
                aria-label={t("face.otherEmoji")}
                placeholder={t("face.otherEmoji")}
                value={typed}
                onChange={(event) => {
                  const emoji = event.target.value.trim();
                  setTyped(emoji);
                  if (isSingleIcon(emoji)) set({ emoji });
                }}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
