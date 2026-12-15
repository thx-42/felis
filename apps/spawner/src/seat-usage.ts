import type { SeatUsage } from "@felis/shared";
import type Docker from "dockerode";
import { DriverError, runCommand, stderrText } from "./docker-runtime.ts";
import { containerName } from "./names.ts";
import { FIRST_SEAT_UID } from "./seats.ts";

/**
 * One line per process of a seat: user id, memory of its own in kB, processor
 * time in clock ticks, and name. `RssAnon` leaves out the files and buffers that
 * programs share, which would be counted once per process.
 */
const script = `for p in /proc/[0-9]*; do
  awk -v first=${FIRST_SEAT_UID} '
    FILENAME ~ /status$/ && /^Uid:/ { uid = $2 }
    FILENAME ~ /status$/ && /^RssAnon:/ { kb += $2 }
    FILENAME ~ /stat$/ { name = $0; sub(/^[^(]*\\(/, "", name); sub(/\\)[^)]*$/, "", name); sub(/^.*\\) /, ""); ticks = $12 + $13 }
    END { if (uid >= first) printf "%d %d %d %s\\n", uid, kb, ticks, name }
  ' "$p/status" "$p/stat" 2>/dev/null
done; true`;

/** Linux's clock ticks last 10 ms on every architecture the image has. */
const TICK_MS = 10;

export function parseSeatUsage(output: string): SeatUsage[] {
  const seats = new Map<number, SeatUsage>();
  for (const line of output.split("\n")) {
    const found = /^(\d+) (\d+) (\d+) (.*)$/.exec(line);
    if (!found) continue;
    const [uid, kb, ticks] = found.slice(1, 4).map(Number) as [
      number,
      number,
      number,
    ];
    const seat = Math.floor((uid - FIRST_SEAT_UID) / 2);
    const usage = seats.get(seat) ?? {
      seat,
      memoryBytes: 0,
      cpuMs: 0,
      browser: false,
    };
    usage.memoryBytes += kb * 1024;
    usage.cpuMs += ticks * TICK_MS;
    usage.browser ||= found[4]?.startsWith("chromium") === true;
    seats.set(seat, usage);
  }
  return [...seats.values()].filter((usage) => usage.seat > 0);
}

export async function seatUsage(
  docker: Docker,
  computerId: string,
): Promise<{ seats: SeatUsage[] }> {
  const outcome = await runCommand(docker, {
    container: docker.getContainer(containerName(computerId)),
    cmd: ["sh", "-c", script],
    user: "root",
    cwd: "/",
    stdoutLimit: 1024 * 1024,
  });
  if (outcome.exitCode !== 0) {
    throw new DriverError(
      "DOCKER_FAILED",
      `The computer's usage cannot be read: ${stderrText(outcome)}`,
    );
  }
  return { seats: parseSeatUsage(outcome.stdout.bytes.toString("utf8")) };
}
