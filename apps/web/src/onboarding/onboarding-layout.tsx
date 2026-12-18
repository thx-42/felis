import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { AuthBackdrop, AuthBrand } from "../auth/auth-layout.tsx";
import { LanguageSwitch } from "../i18n/language-switch.tsx";
import { cn } from "../lib/cn.ts";
import { Card } from "../ui/card.tsx";

const steps = ["account", "provider", "agent", "workspace"] as const;

/** The named step bar of the first run: where it stands, and what comes next. */
export function Steps({ step }: { step: number }) {
  const { t } = useTranslation("onboarding");
  const current = steps[step - 1];
  return (
    <div
      role="img"
      aria-label={
        current === undefined
          ? t("layout.step", { step })
          : `${t("layout.step", { step })} · ${t(`layout.steps.${current}`)}`
      }
      className="flex-none"
    >
      <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
        {steps.map((name, index) => (
          <span
            key={name}
            className={cn(
              "h-1 rounded-full bg-line-2",
              index < step && "bg-accent",
            )}
          />
        ))}
      </div>
      <div className="mt-2 grid grid-cols-4 gap-1.5 text-xs" aria-hidden="true">
        {steps.map((name, index) => (
          <span
            key={name}
            className={cn(
              "truncate",
              index === step - 1 ? "font-semibold text-ink" : "t3",
            )}
          >
            {t(`layout.steps.${name}`)}
          </span>
        ))}
      </div>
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
    <main className="relative flex min-h-dvh justify-center overflow-x-hidden bg-bg px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] text-ink sm:items-center sm:px-6 sm:py-8">
      <AuthBackdrop />
      <LanguageSwitch className="absolute top-[max(1rem,env(safe-area-inset-top))] right-4 z-10" />
      <div
        className={cn(
          "relative my-auto flex w-full flex-col gap-4 sm:gap-5",
          wide === "xl"
            ? "max-w-[760px]"
            : wide
              ? "max-w-[540px]"
              : "max-w-[420px]",
        )}
      >
        <AuthBrand />
        <Card className="flex flex-col gap-4 p-5 shadow-[var(--shadow-pop)] sm:gap-5 sm:p-6">
          {step === undefined ? null : <Steps step={step} />}
          <h1 className="h1">{title}</h1>
          {children}
        </Card>
      </div>
    </main>
  );
}
