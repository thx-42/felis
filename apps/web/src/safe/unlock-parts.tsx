import { useId } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";

export function Steps({ step }: { step: 1 | 2 }) {
  return (
    <div className="flex items-center gap-1.5" aria-hidden="true">
      <span
        className={
          step === 1
            ? "h-1.5 w-[18px] rounded-full bg-accent"
            : "size-1.5 rounded-full bg-ink-3"
        }
      />
      <span
        className={
          step === 2
            ? "h-1.5 w-[18px] rounded-full bg-accent"
            : "size-1.5 rounded-full bg-ink-3"
        }
      />
    </div>
  );
}

export function LockIcon() {
  const id = useId();
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 80 88"
      className="h-[88px] w-20 flex-none text-accent drop-shadow-lg"
    >
      <defs>
        <linearGradient id={`${id}-steel`}>
          <stop stopColor="var(--steel-edge)" />
          <stop offset=".18" stopColor="var(--steel-shine)" />
          <stop offset=".55" stopColor="var(--steel-mid)" />
          <stop offset=".86" stopColor="var(--steel-shine)" />
          <stop offset="1" stopColor="var(--steel-edge)" />
        </linearGradient>
        <linearGradient id={`${id}-enamel`} x2="0" y2="1">
          <stop stopColor="white" stopOpacity=".32" />
          <stop offset=".48" stopColor="white" stopOpacity="0" />
          <stop offset="1" stopColor="black" stopOpacity=".2" />
        </linearGradient>
      </defs>
      <path
        d="M21 39V26a19 19 0 0 1 38 0v13"
        fill="none"
        stroke={`url(#${id}-steel)`}
        strokeWidth="9"
      />
      <rect x="8" y="33" width="64" height="50" rx="14" fill="currentColor" />
      <rect
        x="8"
        y="33"
        width="64"
        height="50"
        rx="14"
        fill={`url(#${id}-enamel)`}
      />
      <path
        d="M10 47a12 12 0 0 1 12-12h36a12 12 0 0 1 12 12"
        fill="none"
        stroke="white"
        strokeOpacity=".4"
      />
      <path
        d="M37 59a6 6 0 1 1 6 0l1 8a1 1 0 0 1-1 1h-6a1 1 0 0 1-1-1z"
        fill="var(--accent-ink)"
      />
    </svg>
  );
}

/** A centred, quiet screen with one discreet radial fade behind it. */
export function Panel({
  children,
  onBack,
}: {
  children: React.ReactNode;
  onBack?: () => void;
}) {
  const { t } = useTranslation("safe");
  return (
    <div className="relative grid flex-1 place-items-center overflow-auto bg-bg p-8">
      <span
        aria-hidden="true"
        className="fade fade-radial opacity-[0.07] left-[calc(50%-240px)] top-[calc(50%-330px)] [--fade:var(--accent)]"
      />
      {onBack ? (
        <Button
          variant="ghost"
          size="sm"
          className="absolute left-5 top-5 gap-1.5"
          onClick={onBack}
        >
          <svg
            width="15"
            height="15"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M15 6l-6 6 6 6" />
          </svg>
          {t("unlock.back")}
        </Button>
      ) : null}
      <div className="relative flex w-full max-w-[420px] flex-col items-center gap-5">
        {children}
      </div>
    </div>
  );
}

/** Six boxes showing the digits typed in the input laid over them. */
export function CodeCells({ code }: { code: string }) {
  const digits = code.replace(/\s/g, "").slice(0, 6);
  return (
    <div aria-hidden="true" className="flex gap-2.5">
      {Array.from({ length: 6 }, (_, index) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: six fixed cells
          key={index}
          className={cn(
            "num grid h-[60px] w-[50px] place-items-center rounded-md border border-line-2 bg-raised text-2xl",
            index === Math.min(digits.length, 5) &&
              "group-focus-within:border-accent",
          )}
        >
          {digits[index] ?? ""}
        </span>
      ))}
    </div>
  );
}
