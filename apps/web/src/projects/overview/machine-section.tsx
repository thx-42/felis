import type { Project, ProjectSample, ProjectSampleRange } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn.ts";
import { chartColor } from "../../ui/dither.tsx";
import { useProjectSamples } from "../queries.ts";
import { AreaChart, type Point } from "./area-chart.tsx";
import { Donut } from "./donut.tsx";

const ranges: readonly ProjectSampleRange[] = ["1h", "24h", "7d"];
const gigabyte = 1024 ** 3;

/** One figure of the samples as points, the readings that could not be made left out. */
function series(
  samples: readonly ProjectSample[],
  read: (sample: ProjectSample) => number | null,
): Point[] {
  return samples.flatMap((sample): Point[] => {
    const value = read(sample);
    return value === null ? [] : [{ at: Date.parse(sample.at), value }];
  });
}

function useGigabytes() {
  const { i18n } = useTranslation("projects");
  const format = new Intl.NumberFormat(i18n.language, {
    maximumFractionDigits: 1,
  });
  return (bytes: number) => format.format(bytes / gigabyte);
}

/** The two ends of a curve's time axis. */
function useEnds(range: ProjectSampleRange, running: boolean) {
  const { t, i18n } = useTranslation("projects");
  const clock = new Intl.DateTimeFormat(i18n.language, {
    hour: "2-digit",
    minute: "2-digit",
  });
  return (points: readonly Point[]): { from: string; to: string } => ({
    from: t(`env.from.${range}`),
    to: running
      ? t("env.now")
      : t("env.stoppedAt", {
          time: clock.format(new Date(points[points.length - 1]?.at ?? 0)),
        }),
  });
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="card flex min-w-0 flex-col gap-1 p-[18px]">
      <h3 className="label">{title}</h3>
      {children}
    </div>
  );
}

function Figure({
  value,
  unit,
  running,
}: {
  value: string | undefined;
  unit: string;
  running: boolean;
}) {
  const { t } = useTranslation("projects");
  if (value === undefined) {
    return (
      <p className="t3 pt-1 text-sm">
        {running ? t("state.starting") : t("env.none")}
      </p>
    );
  }
  return (
    <p className="text-[32px] font-semibold leading-tight tracking-tight">
      {value} <span className="t3 text-[15px] font-medium">{unit}</span>
    </p>
  );
}

/** CPU, memory and disk of the environment: curves while it runs, the last reading when off. */
export function MachineSection({
  workspaceId,
  project,
}: {
  workspaceId: string;
  project: Project;
}) {
  const { t } = useTranslation("projects");
  const running = project.state === "running";
  const [range, setRange] = useState<ProjectSampleRange>("1h");
  const samples =
    useProjectSamples(workspaceId, project.id, range).data?.samples ?? [];
  const gb = useGigabytes();
  const ends = useEnds(range, project.state === "running");
  const cpu = series(samples, (s) => s.cpuPercent);
  const memory = series(samples, (s) => s.memoryBytes);
  const disk = series(samples, (s) => s.diskUsedBytes);
  const [cpuNow, memoryNow, diskNow] = [cpu, memory, disk].map(
    (points) => points.at(-1)?.value,
  );
  return (
    <section className="flex min-w-0 flex-col gap-4 rounded-lg border border-line bg-surface p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[17px] font-semibold">{t("env.title")}</h2>
        <RangePicker range={range} setRange={setRange} />
      </div>
      {running && !samples.length ? (
        <p className="t3 text-sm" role="status">
          {t("state.starting")}
        </p>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(280px,1fr))] gap-3.5">
          <Card title={t("env.cpu")}>
            <Figure
              value={
                cpuNow === undefined ? undefined : `${Math.round(cpuNow)} %`
              }
              unit={t("env.ofCpus", { count: project.cpus })}
              running={running}
            />
            {cpu.length > 1 ? (
              <AreaChart
                points={cpu}
                max={100}
                color={chartColor.accent}
                format={(v) => `${Math.round(v)} %`}
                {...ends(cpu)}
              />
            ) : null}
          </Card>
          <Card title={t("env.memory")}>
            <Figure
              value={memoryNow === undefined ? undefined : gb(memoryNow)}
              unit={t("env.ofGb", { gb: gb(project.memoryBytes) })}
              running={running}
            />
            {memory.length > 1 ? (
              <AreaChart
                points={memory}
                max={project.memoryBytes}
                color={chartColor.accent}
                format={(v) => `${gb(v)} ${t("units.gbShort")}`}
                {...ends(memory)}
              />
            ) : null}
          </Card>
          <Card title={t("env.disk")}>
            {diskNow === undefined ? (
              <Figure value={undefined} unit="" running={running} />
            ) : (
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Donut
                  used={diskNow}
                  total={project.diskBytes}
                  centre={`${Math.round((diskNow / project.diskBytes) * 100)} %`}
                  caption={t("env.ofGb", { gb: gb(project.diskBytes) })}
                  say={t("env.diskSay", {
                    used: gb(diskNow),
                    total: gb(project.diskBytes),
                  })}
                />
                <p className="t2 text-[13px]">
                  {t("env.diskFree", {
                    free: gb(Math.max(0, project.diskBytes - diskNow)),
                  })}
                </p>
              </div>
            )}
          </Card>
        </div>
      )}
    </section>
  );
}

function RangePicker({
  range,
  setRange,
}: {
  range: ProjectSampleRange;
  setRange: (value: ProjectSampleRange) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <div className="seg">
      {ranges.map((value) => (
        <button
          key={value}
          type="button"
          aria-pressed={range === value}
          className={cn(range === value && "on")}
          onClick={() => setRange(value)}
        >
          {t(`env.range.${value}`)}
        </button>
      ))}
    </div>
  );
}
