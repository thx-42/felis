import { useTranslation } from "react-i18next";

/** What a session came to, above its messages. */
export function SessionRecap({ summary }: { summary: string }) {
  const { t } = useTranslation("chat");
  return (
    <aside className="m-pan m-recap">
      <b>{t("sessions.recap")}</b>
      <p>{summary}</p>
    </aside>
  );
}
