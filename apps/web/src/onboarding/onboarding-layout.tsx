import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AuthBackdrop, AuthBrand } from "../auth/auth-layout.tsx";
import { LanguageSwitch } from "../i18n/language-switch.tsx";
import { cn } from "../lib/cn.ts";
import { Card } from "../ui/card.tsx";

const steps = [1, 2, 3, 4] as const;

/** Four small segments and "n/4": where the first run stands. */
export function Steps({ step }: { step: number }) {
  const { t } = useTranslation("onboarding");
  return (
    <div
      role="img"
      aria-label={t("layout.step", { step })}
      className="flex items-center gap-3"
    >
      <div className="flex flex-1 gap-1.5" aria-hidden="true">
        {steps.map((index) => (
          <span
            key={index}
            className={cn(
              "h-[3px] flex-1 rounded-full bg-line-2",
              index <= step && "bg-accent",
            )}
          />
        ))}
      </div>
      <span className="num t2 text-xs" aria-hidden="true">
        {step}/{steps.length}
      </span>
    </div>
  );
}

/** Centered single-column layout for the first-run screens, outside the app shell. */
export function OnboardingLayout({
  step,
  title,
  wide = false,
  children,
}: {
  /** Absent once past the first run. */
  step: number | undefined;
  title: string;
  /** A content that lays itself out in a wider card, or a wider one still. */
  wide?: boolean | "xl";
  children: ReactNode;
}) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-bg p-4 text-ink">
      <AuthBackdrop />
      <LanguageSwitch className="absolute right-4 top-4 z-10" />
      <div
        className={cn(
          "relative flex w-full flex-col gap-5 py-4",
          wide === "xl"
            ? "max-w-[760px]"
            : wide
              ? "max-w-[540px]"
              : "max-w-[420px]",
        )}
      >
        <AuthBrand />
        <Card className="flex flex-col gap-5 p-6 shadow-[var(--shadow-pop)]">
          {step === undefined ? null : <Steps step={step} />}
          <h1 className="h1">{title}</h1>
          {children}
        </Card>
      </div>
    </main>
  );
}
