import type { ComputerSeat } from "@felis/shared";
import type Docker from "dockerode";
import type { Container, ContainerInspectInfo } from "dockerode";
import type { FilesContext } from "./docker-files.ts";
import {
  DriverError,
  failed,
  MAX_OUTPUT_BYTES,
  notFound,
  runCommand,
  statusCodeOf,
  stderrText,
} from "./docker-runtime.ts";
import { containerName } from "./names.ts";

/** One agent's seat in one computer. */
export type SeatTarget = { computerId: string; seat: ComputerSeat };

/** The first user id of the seats; `felis-seat`, in the image, counts the same. */
export const FIRST_SEAT_UID = 20_000;
/** Displays below are left to whatever else the image may run. */
const FIRST_DISPLAY = 100;

/** Users, folders and environment of a seat, as `felis-seat` makes them. */
export function seatPlaces(seat: ComputerSeat) {
  const uid = FIRST_SEAT_UID + 2 * seat.number;
  const home = `/seats/${seat.number}/home`;
  const mcpHome = `/seats/${seat.number}/mcp`;
  const run = `/run/felis/${seat.number}`;
  const display = [
    `FELIS_SEAT=${seat.number}`,
    `DISPLAY=:${FIRST_DISPLAY + seat.number}`,
    `XAUTHORITY=${run}/Xauthority`,
  ];
  return {
    user: String(uid),
    home,
    env: [...display, `HOME=${home}`, `TMPDIR=${run}/tmp`],
    mcpUser: String(uid + 1),
    mcpHome,
    mcpEnv: [...display, `HOME=${mcpHome}`, `TMPDIR=${run}/mcp-tmp`],
  };
}

async function asRoot(
  docker: Docker,
  container: Container,
  cmd: string[],
): Promise<void> {
  const outcome = await runCommand(docker, {
    container,
    cmd,
    user: "root",
    cwd: "/",
    stdoutLimit: MAX_OUTPUT_BYTES,
  });
  if (outcome.exitCode !== 0) {
    throw new DriverError(
      "DOCKER_FAILED",
      `"${cmd.join(" ")}" failed in the computer: ${stderrText(outcome)}`,
    );
  }
}

async function runningContainer(docker: Docker, computerId: string) {
  const container = docker.getContainer(containerName(computerId));
  let info: ContainerInspectInfo;
  try {
    info = await container.inspect();
  } catch (error) {
    if (statusCodeOf(error) === 404) throw notFound(computerId);
    throw failed("inspecting the container", error);
  }
  if (!info.State.Running) {
    throw new DriverError(
      "NOT_FOUND",
      `Computer "${computerId}" is not running: start it before this action.`,
    );
  }
  return { container, info };
}

/**
 * container id → seat → its preparation, under the name it was given. A
 * container made again, as after an update, has none of its seats' users.
 */
const prepared = new Map<
  string,
  Map<number, { name: string; done: Promise<void> }>
>();

/** The running container, with the seat's users and folders in place. */
export async function seatContainer(
  docker: Docker,
  { computerId, seat }: SeatTarget,
): Promise<Container> {
  const { container, info } = await runningContainer(docker, computerId);
  const seats = prepared.get(info.Id) ?? new Map();
  prepared.set(info.Id, seats);
  const known = seats.get(seat.number);
  if (known?.name === seat.name) {
    await known.done;
    return container;
  }
  const done = asRoot(docker, container, [
    "felis-seat",
    "add",
    String(seat.number),
    seat.name,
    ...(seat.inherits ? ["inherit"] : []),
  ]);
  seats.set(seat.number, { name: seat.name, done });
  try {
    await done;
  } catch (error) {
    seats.delete(seat.number);
    throw error;
  }
  return container;
}

/** Where the agent's commands and files are. */
export async function filesOf(
  docker: Docker,
  target: SeatTarget,
): Promise<FilesContext> {
  const container = await seatContainer(docker, target);
  const { user, home, env } = seatPlaces(target.seat);
  return { docker, container, user, cwd: home, env };
}

/** Starts the seat's desktop if needed; returns once its display answers. */
export async function startDesktop(
  docker: Docker,
  container: Container,
  seat: ComputerSeat,
): Promise<void> {
  const { user, home, env } = seatPlaces(seat);
  const outcome = await runCommand(docker, {
    container,
    cmd: ["felis-desktop"],
    user,
    cwd: home,
    env,
    stdoutLimit: MAX_OUTPUT_BYTES,
  });
  if (outcome.exitCode !== 0) {
    throw new DriverError(
      "TIMEOUT",
      `The desktop did not start: ${stderrText(outcome)}`,
    );
  }
}

export async function sleepSeats(
  docker: Docker,
  computerId: string,
  seats: readonly number[],
): Promise<void> {
  const { container } = await runningContainer(docker, computerId);
  for (const seat of seats) {
    await asRoot(docker, container, ["felis-seat", "sleep", String(seat)]);
  }
}
