import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FelisCat } from "../avatar/felis-cat.tsx";
import { LanguageSwitch } from "../i18n/language-switch.tsx";
import { Card } from "../ui/card.tsx";

/** Two discreet dithered fades behind a centred screen: one corner, one radial. */
export function AuthBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <span className="fade fade-corner o-15 [--fade:var(--accent-strong)]" />
      <span className="fade fade-radial o-10 -bottom-60 -right-60 [--fade:var(--accent)]" />
    </div>
  );
}

export function AuthBrand() {
  const { t } = useTranslation("common");
  return (
    <div className="flex items-center justify-center gap-2.5">
      <FelisCat size={30} />
      <span className="text-xl font-semibold tracking-tight">{t("brand")}</span>
    </div>
  );
}

/** Centered single-column layout shared by install, login and recovery. */
export function AuthLayout({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden bg-bg p-4 text-ink">
      <AuthBackdrop />
      <LanguageSwitch className="absolute right-4 top-4 z-10" />
      <div className="relative flex w-full max-w-[420px] flex-col gap-5">
        <AuthBrand />
        <Card className="flex flex-col gap-5 p-6 shadow-[var(--shadow-pop)]">
          <h1 className="h1">{title}</h1>
          {children}
        </Card>
      </div>
    </main>
  );
}
