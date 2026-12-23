import { z } from "@felis/shared";
import { type AnyRoute, createRoute, useSearch } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { setupStatus } from "./actions.ts";
import { AuthLayout } from "./auth-layout.tsx";
import { LoginHelp } from "./login-help.tsx";
import type { SecondFactorMethod } from "./password-actions.ts";
import { PasswordSignIn, SecondFactorStep } from "./password-sign-in.tsx";

export function LoginPage({ redirect }: { redirect: string | undefined }) {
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
          <PasswordSignIn onSecondFactor={setMethods} redirect={redirect} />
          <button
            type="button"
            className="m-lk2 self-center"
            onClick={() => setHelping(true)}
          >
            {t("help.open")}
          </button>
        </>
      )}
    </AuthLayout>
  );
}

const loginSearchSchema = z.object({
  redirect: z.string().optional(),
});

function LoginRoute() {
  const { redirect: target } = loginSearchSchema.parse(
    useSearch({ strict: false }),
  );
  return <LoginPage redirect={target} />;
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
