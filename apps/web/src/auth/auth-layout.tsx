import { agentAppearanceSchema } from "@felis/shared";
import type { ReactNode } from "react";
import { CatAvatar } from "../avatar/cat-avatar.tsx";
import { LanguageSwitch } from "../i18n/language-switch.tsx";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";

const baseCat = agentAppearanceSchema.parse({ hue: 275, pattern: "stripes" });

/** The mockup's default cat, tinted for a screen's hero. */
export function StoryCat({ hue, size = 132 }: { hue: number; size?: number }) {
  return (
    <span className="m-av" style={skin({ h: hue, s: size })}>
      <CatAvatar
        seed={`felis-${hue}`}
        kind="agent"
        appearance={{ ...baseCat, hue }}
        size={size}
        still
      />
    </span>
  );
}

/** The full-screen welcome layout of the mockup: a cat, a title, a phrase and fields. */
export function StartScreen({
  hue,
  title,
  subtitle,
  steps,
  wide,
  children,
}: {
  hue: number;
  title: string;
  subtitle?: string | undefined;
  steps?: ReactNode;
  wide?: boolean | "xl" | undefined;
  children: ReactNode;
}) {
  return (
    <main
      className={cn(
        "m-enter m-scr m-wel m-solo m-lg8",
        wide === "xl" ? "m-xl" : wide ? "m-wide" : undefined,
        "m-fade",
      )}
      style={skin({ h: hue })}
    >
      <div className="m-haze" aria-hidden="true" />
      <LanguageSwitch className="m-enter-lang" />
      <div className="m-lgc">
        <StoryCat hue={hue} />
        {steps}
        <h1>{title}</h1>
        {subtitle === undefined ? null : <p>{subtitle}</p>}
        {children}
      </div>
    </main>
  );
}

/** Centered single-column layout shared by install, login, recovery and device. */
export function AuthLayout({
  title,
  subtitle,
  hue = 275,
  children,
}: {
  title: string;
  subtitle?: string | undefined;
  hue?: number;
  children: ReactNode;
}) {
  return (
    <StartScreen hue={hue} title={title} subtitle={subtitle}>
      <div className="m-lgf">{children}</div>
    </StartScreen>
  );
}
