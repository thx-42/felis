import { WORKSPACE_COLORS } from "@felis/shared";
import type { CSSProperties, ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { FelisCat } from "../avatar/felis-cat.tsx";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";

const examples = [
  { key: "home", color: WORKSPACE_COLORS[1], agents: ["nala"] },
  {
    key: "work",
    color: WORKSPACE_COLORS[0],
    agents: ["pixel", "moka", "olive"],
  },
  {
    key: "project",
    color: WORKSPACE_COLORS[2],
    agents: ["biscuit", "saturne"],
  },
] as const;

/** A light round behind each cat: the black one would be lost on the card. */
function Chip({ children }: { children: ReactNode }) {
  return (
    <span className="grid size-8 place-items-center rounded-full bg-ink/15">
      {children}
    </span>
  );
}

/** Three little workspaces side by side: each with its own people and agents. */
function Examples() {
  const { t } = useTranslation("onboarding");
  return (
    <div aria-hidden="true" className="grid grid-cols-3 items-end gap-3">
      {examples.map(({ key, color, agents }) => (
        <div
          key={key}
          style={{ "--ws": color } as CSSProperties}
          className={cn(
            "relative flex flex-col items-center gap-2.5 overflow-hidden rounded-lg border border-line bg-panel px-3 pt-4 pb-3",
            key === "work" && "pt-7 shadow-[var(--shadow-pop)]",
          )}
        >
          <span className="fade fade-down long o-40 h-full [--fade:var(--ws)]" />
          <span className="relative grid size-11 place-items-center rounded-md bg-raised text-lg font-semibold shadow-[inset_0_0_0_1.5px_var(--ws)]">
            {t(`workspace.examples.${key}`).slice(0, 1)}
          </span>
          <span className="relative truncate text-sm font-semibold">
            {t(`workspace.examples.${key}`)}
          </span>
          <span className="relative flex items-center gap-1">
            <Chip>
              <FelisCat size={24} />
            </Chip>
            {agents.map((agent) => (
              <Chip key={agent}>
                <CatAvatar seed={agent} kind="agent" size={24} />
              </Chip>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}

const benefits = [
  {
    key: "team",
    icon: "M9 11a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM3 19c0-3 2.5-5 6-5s6 2 6 5M16 5.5a3 3 0 0 1 0 5.5M18 14.5c2 .6 3 2.3 3 4.5",
  },
  {
    key: "agents",
    icon: "M5 10V4.5l3.5 3h7L19 4.5V10M5 10a7 7 0 0 0 14 0M9.5 12.5h.01M14.5 12.5h.01",
  },
  {
    key: "separate",
    icon: "M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6zM9 12l2 2 4-4",
  },
] as const;

function Benefit({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <li className="flex flex-1 flex-col gap-1.5">
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="size-5 text-accent"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={icon} />
      </svg>
      {children}
    </li>
  );
}

/** What a workspace is, before asking for one. */
export function WorkspaceIntro({
  onCreate,
  onSkip,
  canSkip,
}: {
  onCreate: () => void;
  onSkip: () => void;
  canSkip: boolean;
}) {
  const { t } = useTranslation("onboarding");
  return (
    <div className="flex flex-col gap-6">
      <p className="t2 text-sm">{t("workspace.intro")}</p>
      <Examples />
      <ul className="flex flex-col gap-4 sm:flex-row">
        {benefits.map(({ key, icon }) => (
          <Benefit key={key} icon={icon}>
            <p className="text-sm font-semibold">
              {t(`workspace.benefits.${key}.title`)}
            </p>
            <p className="t3 text-xs">{t(`workspace.benefits.${key}.text`)}</p>
          </Benefit>
        ))}
      </ul>
      <div className="flex flex-col items-center gap-3">
        <Button
          variant="accent"
          size="lg"
          className="w-full"
          onClick={onCreate}
        >
          {t("workspace.start")}
        </Button>
        <button
          type="button"
          disabled={!canSkip}
          onClick={onSkip}
          className="t3 text-xs underline-offset-4 hover:text-ink hover:underline"
        >
          {t("workspace.later")}
        </button>
      </div>
    </div>
  );
}
