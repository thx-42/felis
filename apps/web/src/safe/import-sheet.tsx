import type { SafeItemSummary, SafeView } from "@felis/shared";
import { type ChangeEvent, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { errorText } from "../settings/errors.ts";
import { Select } from "../ui/select.tsx";
import { type ImportedLogin, itemsToImport, readExport } from "./import-csv.ts";
import { useImportItems } from "./queries.ts";
import { useSafeName } from "./safe-labels.tsx";

/** The vault they go to, when there is a choice. */
function Destination({
  safes,
  value,
  onChange,
}: {
  safes: SafeView[];
  value: string;
  onChange: (id: string) => void;
}) {
  const { t } = useTranslation("safe");
  const safeName = useSafeName();
  if (safes.length < 2) return null;
  return (
    <Row
      title={t("form.safe")}
      aside={
        <Select
          className="m-stsel"
          label={t("form.safe")}
          value={value}
          options={safes.map((safe) => ({
            id: safe.id,
            label: safeName(safe),
          }))}
          onChange={onChange}
        />
      }
    />
  );
}

/** Brings in the export of another password manager: read here, kept encrypted by the server. */
export function ImportSheet({
  workspaceId,
  safes,
  items: known,
  onClose,
}: {
  workspaceId: string;
  safes: SafeView[];
  items: SafeItemSummary[];
  onClose: () => void;
}) {
  const { t } = useTranslation("safe");
  const file = useRef<HTMLInputElement>(null);
  const writable = safes.filter((safe) => safe.role !== "read");
  const [safeId, setSafeId] = useState(writable[0]?.id ?? "");
  const [logins, setLogins] = useState<ImportedLogin[]>();
  const save = useImportItems(workspaceId);
  const plan = itemsToImport(logins ?? [], known, safeId);
  const pick = async (event: ChangeEvent<HTMLInputElement>) => {
    const chosen = event.target.files?.[0];
    // Emptied, so that the same file may be chosen again.
    event.target.value = "";
    if (chosen) setLogins(readExport(await chosen.text()));
  };
  const count = plan.items.length;
  return (
    <Sheet title={t("import.title")} onClose={onClose}>
      <p className="m-guard">{t("import.how")}</p>
      <input
        ref={file}
        type="file"
        accept=".csv,text/csv"
        aria-label={t("import.choose")}
        className="sr-only"
        tabIndex={-1}
        onChange={(event) => void pick(event)}
      />
      <Box>
        <Row
          title={t("import.file")}
          text={
            logins === undefined
              ? t("import.formats")
              : logins.length === 0
                ? t("import.nothing")
                : t("import.found", { count }) +
                  (plan.already === 0
                    ? ""
                    : ` ${t("import.already", { count: plan.already })}`)
          }
          aside={
            <button
              type="button"
              className="m-bt m-sm"
              disabled={save.isPending}
              onClick={() => file.current?.click()}
            >
              {t("import.choose")}
            </button>
          }
        />
        <Destination safes={writable} value={safeId} onChange={setSafeId} />
      </Box>
      <p className="m-guard">{t("import.after")}</p>
      {save.error ? (
        <p role="alert" className="m-err">
          {errorText(save.error)}
        </p>
      ) : null}
      <button
        type="button"
        className="m-bt m-go w-full"
        disabled={count === 0 || save.isPending}
        onClick={() => save.mutate(plan.items, { onSuccess: onClose })}
      >
        {t("import.go", { count })}
      </button>
    </Sheet>
  );
}
