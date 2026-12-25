import { type DossierReport, hasRight } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { SearchField } from "../kit/controls.tsx";
import { usePeople } from "../manage/queries.ts";
import { errorText } from "../settings/errors.ts";
import { DossierCard } from "./dossier-detail.tsx";
import { DossierMetrics } from "./dossier-metrics.tsx";
import { useDossiers } from "./dossier-queries.ts";

type Dossier = DossierReport["dossiers"][number];

function matches(dossier: Dossier, needle: string): boolean {
  if (needle === "") return true;
  const fields = [
    dossier.issuer,
    dossier.reference,
    ...dossier.events.flatMap((event) => [
      event.kind,
      event.issuer,
      event.reference,
      event.evidence,
    ]),
  ];
  return fields.join("\n").toLocaleLowerCase().includes(needle);
}

function ReportView({
  workspaceId,
  report,
  canManage,
}: {
  workspaceId: string;
  report: DossierReport;
  canManage: boolean;
}) {
  const { t } = useTranslation("rooms");
  const [needle, setNeedle] = useState("");
  // What the user opened or closed; the first one is open until then.
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const query = needle.trim().toLocaleLowerCase();
  const shown = report.dossiers.filter((dossier) => matches(dossier, query));
  if (report.dossiers.length === 0) {
    return <p className="m-emp">{t("library.dossiers.empty")}</p>;
  }
  return (
    <>
      <SearchField
        placeholder={t("library.dossiers.filterPlaceholder")}
        value={needle}
        onChange={setNeedle}
      />
      <div className="mt-[13px]">
        {shown.map((dossier, index) => (
          <DossierCard
            key={dossier.id}
            workspaceId={workspaceId}
            dossier={dossier}
            anomalies={report.anomalies.filter(
              ({ dossierId }) => dossierId === dossier.id,
            )}
            canManage={canManage}
            open={open[dossier.id] ?? index === 0}
            onOpen={(next) => setOpen({ ...open, [dossier.id]: next })}
          />
        ))}
      </div>
      {shown.length === 0 ? (
        <p className="m-emp">{t("library.dossiers.noMatch")}</p>
      ) : null}
      {report.metrics.length === 0 ? null : (
        <DossierMetrics metrics={report.metrics} />
      )}
    </>
  );
}

/** What belongs together, invoice after invoice: what is owed and what is missing. */
export function DossiersTab({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["rooms", "common"]);
  const report = useDossiers(workspaceId);
  const people = usePeople(workspaceId);
  const canManage =
    people !== undefined && hasRight(people.book, people.self, "workspace");
  if (report.isError) return <p role="alert">{errorText(report.error)}</p>;
  return report.data ? (
    <ReportView
      workspaceId={workspaceId}
      report={report.data}
      canManage={canManage}
    />
  ) : (
    <p role="status" className="m-emp">
      {t("common:loading")}
    </p>
  );
}
