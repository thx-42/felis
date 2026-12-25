import { useRouter, useRouterState } from "@tanstack/react-router";
import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { BackButton } from "./frame.tsx";

const lastKey = "felis.beforeSettings";

/** The settings, and the page that only opens from them. */
const inSettings = (pathname: string) =>
  /^(\/w\/[^/]+)?\/(settings|interfaces)$/.test(pathname);

/** Keeps the last page seen outside the settings: leaving them leads there. */
export function useRememberBeforeSettings(): void {
  const { pathname, href } = useRouterState({
    select: (state) => state.location,
  });
  useEffect(() => {
    if (!inSettings(pathname)) sessionStorage.setItem(lastKey, href);
  }, [pathname, href]);
}

/** The way out of the settings, whose list stands where the column was. */
export function LeaveSettings() {
  const { t } = useTranslation("settings");
  const router = useRouter();
  if (!useDesktop()) return null;
  return (
    <BackButton
      label={t("screen.back")}
      onBack={() => router.history.push(sessionStorage.getItem(lastKey) ?? "/")}
    />
  );
}
