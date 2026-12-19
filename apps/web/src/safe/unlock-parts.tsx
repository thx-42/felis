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
  return (
    <span className="glow grid size-24 flex-none place-items-center rounded-xl border-accent/35 bg-surface bg-radial-[120%_90%_at_50%_0%] from-accent/40 via-accent/15 via-45% to-bg text-accent shadow-xl shadow-accent/25 inset-shadow-[0_1px_0_var(--accent)]">
      <svg
        width="44"
        height="44"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M7 11V8a5 5 0 0 1 10 0v3M6 11h12a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1z" />
      </svg>
    </span>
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
        className="fade fade-radial o-15 left-[calc(50%-240px)] top-[calc(50%-330px)] [--fade:var(--accent)]"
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
