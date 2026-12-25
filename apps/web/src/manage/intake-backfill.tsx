import type { intakeViewSchema, z } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { FieldRow } from "../kit/row.tsx";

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
    <>
      <FieldRow
        title={t("general.ingest.intake.mailSince")}
        text={t("general.ingest.intake.mailSinceHint")}
        htmlFor="intake-mail-since"
      >
        <input
          id="intake-mail-since"
          type="date"
          disabled={pending}
          value={value ?? ""}
          onChange={(change) => onChange(change.target.value || null)}
        />
      </FieldRow>
      {shown ? (
        <span role="status" className="m-hint2">
          {t(
            shown.done
              ? "general.ingest.intake.backfillDone"
              : "general.ingest.intake.backfillRunning",
            { count: shown.seen },
          )}
        </span>
      ) : null}
    </>
  );
}
