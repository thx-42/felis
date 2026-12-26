import { z } from "@felis/shared";
import { type AnyRoute, createRoute, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { desktopBridge } from "../desktop/bridge.ts";
import { setupStatus } from "./actions.ts";
import { AuthLayout } from "./auth-layout.tsx";
import { LoginHelp } from "./login-help.tsx";
import type { SecondFactorMethod } from "./password-actions.ts";
import { PasswordSignIn, SecondFactorStep } from "./password-sign-in.tsx";

/** In the desktop app only: back to choosing which felis to open. */
function OtherFelis() {
  const { t } = useTranslation("auth");
  const leave = desktopBridge()?.leaveSignIn;
  if (leave === undefined) return null;
  return (
    <button
      type="button"
      className="m-lk2 self-center"
      onClick={() => void leave("instances")}
    >
      {t("login.otherFelis")}
    </button>
  );
}

export function LoginPage({
  redirect,
  handle,
}: {
  redirect: string | undefined;
  handle?: string | undefined;
}) {
  const { t } = useTranslation("auth");
  const [installed, setInstalled] = useState<boolean>();
  const [checkFailed, setCheckFailed] = useState(false);
  const [methods, setMethods] = useState<SecondFactorMethod[]>();
  const [helping, setHelping] = useState(false);

  useEffect(() => {
    let active = true;
    setupStatus()
      .then((status) => {
        if (active) setInstalled(status.installed);
      })
      .catch(() => {
        if (active) setCheckFailed(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (helping) return <LoginHelp onBack={() => setHelping(false)} />;

  if (methods !== undefined) {
    return (
      <AuthLayout title={t("secondFactor.title")}>
        <SecondFactorStep
          methods={methods}
          onBack={() => setMethods(undefined)}
          redirect={redirect}
        />
      </AuthLayout>
    );
  }

  return (
    <AuthLayout
      title={t("login.greeting")}
      subtitle={
        installed === false
          ? t("login.noAccount")
          : installed === undefined
            ? undefined
            : t("login.passwordSubtitle")
      }
    >
      {installed === false ? (
        <aside role="alert" className="flex flex-col gap-2 text-sm">
          <p className="t3">{t("login.installLinkHint")}</p>
          <code className="m-pre">docker compose logs felis</code>
        </aside>
      ) : null}
      {installed === undefined && !checkFailed ? (
        <p role="status" className="t3 text-sm">
          {t("login.checking")}
        </p>
      ) : null}
      {installed === undefined && checkFailed ? (
        <p role="alert" className="m-error">
          {t("login.checkFailed")}
        </p>
      ) : null}
      {installed === false ? null : (
        <>
          <PasswordSignIn
            onSecondFactor={setMethods}
            redirect={redirect}
            known={handle}
          />
          <button
            type="button"
            className="m-lk2 self-center"
            onClick={() => setHelping(true)}
          >
            {t("help.open")}
          </button>
        </>
      )}
      <OtherFelis />
    </AuthLayout>
  );
}

const loginSearchSchema = z.object({
  redirect: z.string().optional(),
  /** Filled in by the desktop app, for this computer's own account. */
  handle: z.string().optional(),
});

function LoginRoute() {
  const { redirect: target, handle } = loginSearchSchema.parse(
    useSearch({ strict: false }),
  );
  return <LoginPage redirect={target} handle={handle} />;
}

/** The sign-in page, remembering where to go back to afterwards. */
export function loginRoute<Parent extends AnyRoute>(parent: Parent) {
  return createRoute({
    getParentRoute: () => parent,
    path: "/login",
    validateSearch: (search) => loginSearchSchema.parse(search),
    component: LoginRoute,
  });
}
