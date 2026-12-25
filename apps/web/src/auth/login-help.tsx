import { useTranslation } from "react-i18next";
import { AuthLayout } from "./auth-layout.tsx";

/** The two ways back in: a backup code, or a link made on the machine. */
export function LoginHelp({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation("auth");
  return (
    <AuthLayout hue={20} title={t("help.title")}>
      <div className="m-form text-sm">
        <section className="flex flex-col gap-[5px]">
          <h2 className="font-semibold">{t("help.phone")}</h2>
          <p className="t3">{t("help.phoneText")}</p>
        </section>
        <section className="flex flex-col gap-2">
          <h2 className="font-semibold">{t("help.password")}</h2>
          <p className="t3">{t("help.passwordText")}</p>
          <code className="m-pre">
            docker compose exec felis pnpm admin:recovery-link
          </code>
        </section>
        <button type="button" className="m-bt" onClick={onBack}>
          {t("help.back")}
        </button>
      </div>
    </AuthLayout>
  );
}
