import { join } from "node:path";
import type { UpdateOutcome } from "@felis/shared";
import type Docker from "dockerode";
import type { Container, ContainerInspectInfo } from "dockerode";
import type { Log } from "../connection.ts";
import { runCommand, statusCodeOf } from "../docker-runtime.ts";
import { copyData, hasRoom, restoreData } from "./data-copy.ts";
import {
  type Places,
  type Plan,
  readJournal,
  writeJournal,
  writeWhole,
} from "./plan.ts";
import { onImage } from "./recreate.ts";
import { standIn } from "./stand-in.ts";
import { removeUnusedImages } from "./unused-images.ts";

const previousSuffix = "-previous";
const stopSeconds = 30;

export type ReplaceDeps = {
  docker: Docker;
  places: Places;
  log: Log;
  /** How long the new felis may take to answer, its migrations included. */
  healthyWithinMs?: number;
};

const nameOf = (info: ContainerInspectInfo) =>
  info.Name.replace(/^\//, "").replace(new RegExp(`${previousSuffix}$`), "");

/** Runs a Docker call, taking "already so" (304) and "not there" (404) as done. */
async function settled(call: Promise<unknown>): Promise<void> {
  try {
    await call;
  } catch (error) {
    const code = statusCodeOf(error);
    if (code !== 304 && code !== 404) throw error;
  }
}

async function tagAs(docker: Docker, image: string, ref: string) {
  const at = ref.lastIndexOf(":");
  await docker
    .getImage(image)
    .tag({ repo: ref.slice(0, at), tag: ref.slice(at + 1) });
}

/** Sets the container aside and creates the same one on the new image. */
async function recreate(
  docker: Docker,
  id: string,
  next: { ref: string; id: string },
): Promise<Container> {
  const info = await docker.getContainer(id).inspect();
  const oldImage = await docker.getImage(info.Image).inspect();
  const { options, otherNetworks } = onImage(info, oldImage, next);
  await docker
    .getContainer(id)
    .rename({ name: `${nameOf(info)}${previousSuffix}` });
  const created = await docker.createContainer(options);
  for (const [network, endpoint] of otherNetworks) {
    await docker
      .getNetwork(network)
      .connect({ Container: created.id, EndpointConfig: endpoint });
  }
  return created;
}

const probe =
  "fetch('http://127.0.0.1:8787/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))";

/** Throws unless the container still runs and never had to start again. */
async function assertSteady(container: Container, what: string) {
  const { State: state, RestartCount: restarts } = await container.inspect();
  if (!state.Running || restarts > 0) {
    throw new Error(`The new ${what} stopped (exit code ${state.ExitCode}).`);
  }
}

async function answers(
  deps: ReplaceDeps,
  server: Container,
  spawner: Container,
): Promise<void> {
  const until = Date.now() + (deps.healthyWithinMs ?? 5 * 60_000);
  for (;;) {
    await assertSteady(server, "server");
    await assertSteady(spawner, "spawner");
    const { exitCode } = await runCommand(deps.docker, {
      container: server,
      cmd: ["node", "-e", probe],
      user: "",
      cwd: "/app",
      stdoutLimit: 1024,
    });
    if (exitCode === 0) return;
    if (Date.now() > until) throw new Error("The new server never answered.");
    await new Promise((done) => setTimeout(done, 1000));
  }
}

async function writeOutcome(
  places: Places,
  plan: Plan,
  result: Pick<UpdateOutcome, "ok" | "noSpace">,
): Promise<void> {
  const outcome: UpdateOutcome = {
    version: plan.version,
    from: plan.from,
    at: new Date().toISOString(),
    ...result,
  };
  await writeWhole(join(places.data, "update-outcome.json"), outcome);
}

/** The old containers and images go, once the new version answers. */
async function clean(deps: ReplaceDeps, plan: Plan): Promise<void> {
  const { docker, log } = deps;
  for (const id of [plan.spawner, plan.server]) {
    await settled(docker.getContainer(id).remove({ force: true }));
  }
  await removeUnusedImages(docker, plan, log);
}

/** Puts one old container back under its name, without the one that took it. */
async function putBack(docker: Docker, id: string): Promise<void> {
  const old = docker.getContainer(id);
  const info = await old.inspect();
  const name = nameOf(info);
  if (info.Name.endsWith(previousSuffix)) {
    await settled(docker.getContainer(name).remove({ force: true }));
    await old.rename({ name });
  }
}

/** The old version and its data, exactly as they were. */
async function rollBack(
  deps: ReplaceDeps,
  plan: Plan,
  copied: boolean,
): Promise<void> {
  const { docker, places } = deps;
  await standIn(docker, plan.server).remove();
  for (const id of [plan.spawner, plan.server]) await putBack(docker, id);
  if (copied) await restoreData(places);
  const { Image: oldImage } = await docker.getContainer(plan.server).inspect();
  await tagAs(docker, oldImage, plan.images.server.tag);
  await writeOutcome(places, plan, { ok: false, noSpace: false });
  await writeJournal(places, { plan, stage: "undone" });
  await restart(docker, plan);
}

async function restart(docker: Docker, plan: Plan): Promise<void> {
  for (const id of [plan.server, plan.spawner]) {
    await settled(docker.getContainer(id).start());
  }
}

async function install(deps: ReplaceDeps, plan: Plan): Promise<void> {
  const { docker, places } = deps;
  const { server: image } = plan.images;
  const { Id: id } = await docker.getImage(image.pinned).inspect();
  const page = standIn(docker, plan.server);
  for (const container of [plan.spawner, plan.server]) {
    await settled(docker.getContainer(container).stop({ t: stopSeconds }));
  }
  await page.start(image.pinned).catch((error: unknown) => {
    deps.log("No waiting page during the update.", error);
  });
  await copyData(places);
  await writeJournal(places, { plan, stage: "copied" });
  await page.installing();
  await tagAs(docker, image.pinned, image.tag);
  const next = { ref: image.tag, id };
  const server = await recreate(docker, plan.server, next);
  const spawner = await recreate(docker, plan.spawner, next);
  // Read by the first page that reaches the new version; a failure rewrites it.
  await writeOutcome(places, plan, { ok: true, noSpace: false });
  await page.remove();
  await server.start();
  await spawner.start();
  await answers(deps, server, spawner);
}

/** The update is committed: point the computer tag at it, then clean the old version. */
async function finish(deps: ReplaceDeps, plan: Plan): Promise<void> {
  await tagAs(
    deps.docker,
    plan.images.computer.pinned,
    plan.images.computer.tag,
  );
  await clean(deps, plan);
}

/**
 * Replaces felis and its spawner by a version already downloaded (D-237): stop,
 * copy the data, start the new one. Anything that fails brings back the old
 * version and the copy. Run again after a cut, it first undoes what was begun.
 */
export async function replaceInstance(
  deps: ReplaceDeps,
  plan: Plan,
): Promise<void> {
  const { docker, places, log } = deps;
  const cut = await readJournal(places);
  if (cut?.stage === "started" || cut?.stage === "copied") {
    log("The update was cut: the previous version comes back.");
    return rollBack(deps, cut.plan, cut.stage === "copied");
  }
  // This container started again after its work: only its last calls may miss.
  if (cut?.plan.id === plan.id) {
    return cut.stage === "undone" ? restart(docker, plan) : finish(deps, plan);
  }
  if (!(await hasRoom(places))) {
    log("Not enough room on the disk to copy the data: nothing was changed.");
    return writeOutcome(places, plan, { ok: false, noSpace: true });
  }
  await writeJournal(places, { plan, stage: "started" });
  try {
    await install(deps, plan);
  } catch (error) {
    log("The update failed: the previous version comes back.", error);
    const reached = await readJournal(places);
    await rollBack(deps, plan, reached?.stage === "copied");
    return;
  }
  await writeJournal(places, { plan, stage: "committed" });
  await finish(deps, plan);
  log(`felis ${plan.version} is installed.`);
}
