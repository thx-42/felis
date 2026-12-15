import type Docker from "dockerode";
import type { Container } from "dockerode";
import { z } from "zod";
import { ensureImage } from "./computer-image.ts";
import { failed, statusCodeOf } from "./docker-runtime.ts";

/** The interfaces of every project whose local network is cut (D-156). */
export const CUT_INTERFACES = "chp+";

const privateRanges = [
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "169.254.0.0/16",
  "100.64.0.0/10",
];

const privateRangesV6 = ["fc00::/7", "fe80::/10"];

const inputChain = "FELIS-LAN";

/** Adds a rule unless it is already there: running twice changes nothing. */
function idempotent(tool: string, chain: string, rule: string): string {
  return `${tool} -C ${chain} ${rule} 2>/dev/null || ${tool} -I ${chain} ${rule}`;
}

/**
 * The shell script that cuts the local network of `chp…` bridges, on the
 * host's own iptables: private ranges dropped on the way out (DOCKER-USER),
 * the host itself unreachable but for replies (INPUT). IPv6 when available.
 */
function inputRules(tool: string): string[] {
  return [
    `${tool} -N ${inputChain} 2>/dev/null || true`,
    `${tool} -F ${inputChain}`,
    `${tool} -A ${inputChain} -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT`,
    `${tool} -A ${inputChain} -j DROP`,
    idempotent(tool, "INPUT", `-i ${CUT_INTERFACES} -j ${inputChain}`),
  ];
}

export function lanRulesScript(): string {
  const forward = privateRanges.map((range) =>
    idempotent(
      "iptables",
      "DOCKER-USER",
      `-i ${CUT_INTERFACES} -d ${range} -j DROP`,
    ),
  );
  const input = inputRules("iptables");
  const v6Input = inputRules("ip6tables").map(
    (line) => `{ ${line}; } 2>/dev/null || true`,
  );
  const v6 = privateRangesV6.map(
    (range) =>
      `{ ${idempotent("ip6tables", "DOCKER-USER", `-i ${CUT_INTERFACES} -d ${range} -j DROP`)}; } 2>/dev/null || true`,
  );
  return ["set -e", ...forward, ...input, ...v6, ...v6Input].join("\n");
}

const waitSchema = z.object({ StatusCode: z.number().int() });

async function runToEnd(container: Container): Promise<void> {
  try {
    await container.start();
    const { StatusCode } = waitSchema.parse(await container.wait());
    if (StatusCode !== 0) {
      throw new Error(`the rules script exited with ${StatusCode}`);
    }
  } catch (error) {
    throw failed("setting the local network rules", error);
  }
}

/**
 * Runs the script in a privileged helper on the host's namespaces, then removes
 * it. The helper only needs `nsenter`, which the computers' image has: it is
 * the one image every install is sure to have.
 */
async function applyRules(docker: Docker, image: string): Promise<void> {
  let container: Container;
  try {
    container = await docker.createContainer({
      Image: image,
      User: "root",
      Labels: { "felis.lan-guard": "1" },
      Entrypoint: ["nsenter"],
      Cmd: ["-t", "1", "-m", "-n", "--", "sh", "-c", lanRulesScript()],
      HostConfig: { Privileged: true, PidMode: "host", NetworkMode: "host" },
    });
  } catch (error) {
    throw failed("creating the local network guard", error);
  }
  const outcome = runToEnd(container);
  await outcome.catch(() => undefined);
  try {
    await container.remove({ force: true, v: true });
  } catch (error) {
    if (statusCodeOf(error) !== 404) {
      throw failed("removing the local network guard", error);
    }
  }
  await outcome;
}

export type LanGuard = {
  /** Sets the rules unless they already are; true when the machine is isolated. */
  ensure(): Promise<boolean>;
  /** Whether the rules are set, waiting for an attempt under way. */
  isolated(): Promise<boolean>;
};

/** Sets the local network rules once, tried again until they hold. */
export function createLanGuard(
  apply: () => Promise<void>,
  onFailure: (error: unknown) => void,
): LanGuard {
  let applied = false;
  let attempt: Promise<boolean> | undefined;
  const ensure = (): Promise<boolean> => {
    if (applied) return Promise.resolve(true);
    attempt ??= apply()
      .then(
        () => {
          applied = true;
          return true;
        },
        (error: unknown) => {
          onFailure(error);
          return false;
        },
      )
      .finally(() => {
        attempt = undefined;
      });
    return attempt;
  };
  return {
    ensure,
    isolated: () => attempt ?? Promise.resolve(applied),
  };
}

/** The guard of this machine, by a helper container on Docker's host. */
export function dockerLanGuard(
  docker: Docker,
  image: string,
  onFailure: (error: unknown) => void,
): LanGuard {
  return createLanGuard(async () => {
    await ensureImage(docker, image);
    await applyRules(docker, image);
  }, onFailure);
}
