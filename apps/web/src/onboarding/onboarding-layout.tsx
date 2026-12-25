import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { StartScreen } from "../auth/auth-layout.tsx";
import { cn } from "../lib/cn.ts";

const steps = ["account", "provider", "agent", "workspace"] as const;

/** The progress bar of the first run: how many steps are behind. */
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
      className="m-stp"
    >
      {steps.map((name, index) => (
        <i key={name} className={cn(index < step - 1 && "m-f")} />
      ))}
    </div>
  );
}

/** Centered single-column layout for the first-run screens, outside the app shell. */
export function OnboardingLayout({
  step,
  title,
  subtitle,
  wide = false,
  children,
}: {
  /** Absent once past the first run. */
  step: number | undefined;
  title: string;
  subtitle?: string | undefined;
  /** A content that lays itself out in a wider column, or a wider one still. */
  wide?: boolean | "xl";
  children: ReactNode;
}) {
  return (
    <StartScreen
      hue={275}
      title={title}
      subtitle={subtitle}
      steps={step === undefined ? null : <Steps step={step} />}
      wide={wide}
    >
      <div className="m-lgf">{children}</div>
    </StartScreen>
  );
}
