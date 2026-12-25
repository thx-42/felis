import { useTranslation } from "react-i18next";
import { AuthLayout } from "./auth-layout.tsx";

/** Explains an unusable setup or recovery link, with the command to get a new one. */
export function InvalidLink({ purpose }: { purpose: "setup" | "recovery" }) {
  const { t } = useTranslation("auth");
  const isSetup = purpose === "setup";
  return (
    <AuthLayout
      hue={20}
      title={
        isSetup ? t("invalidLink.setupTitle") : t("invalidLink.recoveryTitle")
      }
    >
      <div role="alert" className="flex flex-col gap-[13px] text-sm">
        <p>
          {isSetup ? t("invalidLink.setupText") : t("invalidLink.recoveryText")}
        </p>
        <p className="t3">
          {isSetup ? t("invalidLink.setupHint") : t("invalidLink.recoveryHint")}
        </p>
        <code className="m-pre">
          {isSetup
            ? "docker compose restart felis && docker compose logs felis"
            : "docker compose exec felis pnpm admin:recovery-link"}
        </code>
      </div>
    </AuthLayout>
  );
}
