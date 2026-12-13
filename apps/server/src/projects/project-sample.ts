import type { ProjectSample, ProjectSampleRange } from "@felis/shared";
import { and, eq, gte, lt } from "drizzle-orm";
import type { Logger } from "pino";
import type { Database } from "../db/database.ts";
import { project, projectSample } from "../db/schema.ts";
import type { Link } from "./project-git-exec.ts";

type Links = { of(machineId: string): Link };

const minuteMs = 60_000;
const KEPT_MS = 7 * 24 * 60 * minuteMs;
const POINTS = 120;
const spans: Record<ProjectSampleRange, number> = {
  "1h": 60 * minuteMs,
  "24h": 24 * 60 * minuteMs,
  "7d": KEPT_MS,
};

/** The container's own counters (cgroup v2) and the workspace's disk, one line each. */
export const SAMPLE_COMMAND =
  "head -n1 /sys/fs/cgroup/cpu.stat 2>/dev/null; cat /sys/fs/cgroup/memory.current 2>/dev/null; df -Pk /workspace 2>/dev/null | tail -n1";

export type Reading = {
  cpuMicros: number | null;
  memoryBytes: number | null;
  diskUsedBytes: number | null;
};

/** What SAMPLE_COMMAND printed; a folder project has no cgroup and reads nothing. */
export function parseReading(stdout: string): Reading {
  const reading: Reading = {
    cpuMicros: null,
    memoryBytes: null,
    diskUsedBytes: null,
  };
  for (const line of stdout.split("\n")) {
    const cpu = /^usage_usec (\d+)$/.exec(line.trim());
    if (cpu?.[1]) reading.cpuMicros = Number(cpu[1]);
    else if (/^\d+$/.test(line.trim())) reading.memoryBytes = Number(line);
    else {
      const disk = /^\S+\s+\d+\s+(\d+)\s+\d+\s+\d+%\s+\//.exec(line.trim());
      if (disk?.[1]) reading.diskUsedBytes = Number(disk[1]) * 1024;
    }
  }
  return reading;
}

type Before = { cpuMicros: number; at: number };

/** The CPU's share of the project's own CPUs between two readings. */
export function cpuPercent(
  before: Before,
  now: { cpuMicros: number; at: number },
  cpus: number,
): number {
  const used = now.cpuMicros - before.cpuMicros;
  const available = (now.at - before.at) * 1000 * cpus;
  if (used < 0 || available <= 0) return 0;
  return Math.min(100, (used / available) * 100);
}

/** Reads every running project once, and forgets what is older than a week. */
export async function sampleProjects(
  db: Database,
  links: Links,
  now: Date,
  previous: Map<string, Before>,
  logger: Pick<Logger, "warn">,
): Promise<void> {
  const running = db
    .select()
    .from(project)
    .where(eq(project.state, "running"))
    .all();
  for (const row of running) {
    try {
      const result = await links.of(row.machineId).request({
        type: "project.exec",
        projectId: row.id,
        command: SAMPLE_COMMAND,
        timeoutMs: 5000,
      });
      const reading = parseReading(result.stdout);
      const before = previous.get(row.id);
      const at = now.getTime();
      let cpu: number | null = null;
      if (reading.cpuMicros !== null) {
        const current = { cpuMicros: reading.cpuMicros, at };
        if (before) cpu = cpuPercent(before, current, row.cpus);
        previous.set(row.id, current);
      }
      if (
        cpu === null &&
        reading.memoryBytes === null &&
        reading.diskUsedBytes === null
      ) {
        continue;
      }
      db.insert(projectSample)
        .values({
          projectId: row.id,
          at: now,
          cpuPercent: cpu,
          memoryBytes: reading.memoryBytes,
          diskUsedBytes: reading.diskUsedBytes,
        })
        .onConflictDoNothing()
        .run();
    } catch (error) {
      logger.warn({ err: error, projectId: row.id }, "Project not sampled");
    }
  }
  for (const id of [...previous.keys()]) {
    if (!running.some((row) => row.id === id)) previous.delete(id);
  }
  db.delete(projectSample)
    .where(lt(projectSample.at, new Date(now.getTime() - KEPT_MS)))
    .run();
}

/** Samples every minute; the timer does not keep the process alive. */
export function watchProjectSamples(
  db: Database,
  links: Links,
  logger: Logger,
): () => void {
  const previous = new Map<string, Before>();
  const tick = () => {
    sampleProjects(db, links, new Date(), previous, logger).catch(
      (error: unknown) => {
        logger.warn({ err: error }, "Project sampling failed");
      },
    );
  };
  const timer = setInterval(tick, minuteMs);
  timer.unref();
  return () => clearInterval(timer);
}

function mean(values: (number | null)[]): number | null {
  const known = values.filter((value): value is number => value !== null);
  if (known.length === 0) return null;
  return known.reduce((sum, value) => sum + value, 0) / known.length;
}

/** The readings of a range, averaged down to about a hundred points. */
export function samplesOf(
  db: Database,
  projectId: string,
  range: ProjectSampleRange,
  now: Date,
): ProjectSample[] {
  const from = now.getTime() - spans[range];
  const rows = db
    .select()
    .from(projectSample)
    .where(
      and(
        eq(projectSample.projectId, projectId),
        gte(projectSample.at, new Date(from)),
      ),
    )
    .orderBy(projectSample.at)
    .all();
  const bucketMs = spans[range] / POINTS;
  const buckets = new Map<number, typeof rows>();
  for (const row of rows) {
    const index = Math.floor((row.at.getTime() - from) / bucketMs);
    buckets.set(index, [...(buckets.get(index) ?? []), row]);
  }
  return [...buckets.entries()]
    .sort(([a], [b]) => a - b)
    .map(([, group]) => {
      const last = group[group.length - 1];
      const memory = mean(group.map((row) => row.memoryBytes));
      return {
        at: (last?.at ?? now).toISOString(),
        cpuPercent: mean(group.map((row) => row.cpuPercent)),
        memoryBytes: memory === null ? null : Math.round(memory),
        diskUsedBytes: last?.diskUsedBytes ?? null,
      };
    });
}
