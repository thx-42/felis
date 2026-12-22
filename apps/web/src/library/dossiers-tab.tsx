import { type DossierReport, hasRight } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { usePeople } from "../manage/queries.ts";
import { errorText } from "../settings/errors.ts";
import { Input } from "../ui/input.tsx";
import { DossierDetail } from "./dossier-detail.tsx";
import { useDossiers } from "./dossier-queries.ts";
import { DossierAnomalies, DossierMetrics } from "./dossier-report-parts.tsx";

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

function DossierList({
  dossiers,
  activeId,
  onChoose,
}: {
  dossiers: readonly Dossier[];
  activeId: string | undefined;
  onChoose: (id: string) => void;
}) {
  const { t } = useTranslation("rooms");
  if (dossiers.length === 0) {
    return <p className="t3 text-sm">{t("library.dossiers.noMatch")}</p>;
  }
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {dossiers.map((dossier) => (
        <li key={dossier.id}>
          <button
            type="button"
            aria-pressed={dossier.id === activeId}
            onClick={() => onChoose(dossier.id)}
            className={cn(
              "row flex min-h-[54px] w-full flex-col gap-0.5 px-2.5 py-2 text-left",
              dossier.id === activeId && "bg-hover",
            )}
          >
            <strong className="truncate text-sm font-medium">
              {dossier.issuer}
            </strong>
            <span className="t3 truncate text-xs">{dossier.reference}</span>
          </button>
        </li>
      ))}
    </ul>
  );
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
  const [chosen, setChosen] = useState<string | null>(null);
  const query = needle.trim().toLocaleLowerCase();
  const shown = report.dossiers.filter((dossier) => matches(dossier, query));
  const active = shown.find((dossier) => dossier.id === chosen) ?? shown[0];
  return (
    <>
      <div className="flex flex-wrap items-center gap-3">
        <label htmlFor="dossiers-filter" className="label text-[13px]">
          {t("library.dossiers.filterLabel")}
        </label>
        <Input
          id="dossiers-filter"
          className="max-w-sm"
          placeholder={t("library.dossiers.filterPlaceholder")}
          value={needle}
          onChange={(change) => setNeedle(change.target.value)}
        />
        <span className="t3 ml-auto text-xs">
          {t("library.dossiers.shown", {
            shown: shown.length,
            total: report.dossiers.length,
          })}
        </span>
      </div>
      <div className="grid grid-cols-1 items-start gap-6 md:grid-cols-[minmax(0,270px)_minmax(0,1fr)]">
        <nav aria-label={t("library.dossiers.listLabel")}>
          <DossierList
            dossiers={shown}
            activeId={active?.id}
            onChoose={setChosen}
          />
        </nav>
        {active ? (
          <DossierDetail
            workspaceId={workspaceId}
            dossier={active}
            canManage={canManage}
          />
        ) : report.dossiers.length === 0 ? (
          <p className="t3 text-sm">{t("library.dossiers.empty")}</p>
        ) : null}
      </div>
      <DossierMetrics metrics={report.metrics} />
      <DossierAnomalies
        report={report}
        onSelect={(id) => {
          setNeedle("");
          setChosen(id);
        }}
      />
    </>
  );
}

/** The Dossiers tab of a workspace's library: balances, timelines and anomalies. */
export function DossiersTab({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["rooms", "common"]);
  const report = useDossiers(workspaceId);
  const people = usePeople(workspaceId);
  const canManage =
    people !== undefined && hasRight(people.book, people.self, "workspace");
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6 px-3 pb-10 md:px-8">
        {report.isPending ? (
          <p role="status" className="t3 text-sm">
            {t("common:loading")}
          </p>
        ) : null}
        {report.isError ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(report.error)}
          </p>
        ) : null}
        {report.data ? (
          <ReportView
            workspaceId={workspaceId}
            report={report.data}
            canManage={canManage}
          />
        ) : null}
      </div>
    </div>
  );
}
