import type { intakeViewSchema, z } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Input } from "../ui/input.tsx";

type Backfill = z.infer<typeof intakeViewSchema>["backfill"];

/** The day older mails are taken back from, and how far that went. */
export function MailSinceField({
  value,
  backfill,
  pending,
  onChange,
}: {
  value: string | null;
  backfill: Backfill;
  pending: boolean;
  onChange: (value: string | null) => void;
}) {
  const { t } = useTranslation("manage");
  const shown = backfill?.since === value ? backfill : null;
  return (
    <div className="field">
      <label htmlFor="intake-mail-since" className="label text-xs">
        {t("general.ingest.intake.mailSince")}
      </label>
      <Input
        id="intake-mail-since"
        type="date"
        className="w-44"
        disabled={pending}
        value={value ?? ""}
        onChange={(change) => onChange(change.target.value || null)}
      />
      <p className="t3 text-xs">{t("general.ingest.intake.mailSinceHint")}</p>
      {shown ? (
        <span role="status" className="t3 text-xs">
          {t(
            shown.done
              ? "general.ingest.intake.backfillDone"
              : "general.ingest.intake.backfillRunning",
            { count: shown.seen },
          )}
        </span>
      ) : null}
    </div>
  );
}
