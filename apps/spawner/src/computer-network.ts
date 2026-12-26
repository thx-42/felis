import type Docker from "dockerode";
import type { NetworkCreateOptions } from "dockerode";
import { failed, statusCodeOf } from "./docker-runtime.ts";
import { BRIDGE_NAME_OPTION } from "./project-network.ts";

/**
 * The network of the computers cut from the local one (D-396). Its interface
 * starts with `chp`, so the rule of the cut projects covers it (D-156).
 */
export const cutNetwork: NetworkCreateOptions & { Name: string } = {
  Name: "felis-computers-cut",
  Driver: "bridge",
  Labels: { "felis.computers": "cut" },
  CheckDuplicate: true,
  Options: { [BRIDGE_NAME_OPTION]: "chpcomputers" },
};

/** The network a computer belongs on, made first when it is ours to make. */
export async function ensureComputerNetwork(
  docker: Docker,
  localNetwork: boolean,
  openNetwork: string,
): Promise<string> {
  if (localNetwork) return openNetwork;
  try {
    await docker.getNetwork(cutNetwork.Name).inspect();
    return cutNetwork.Name;
  } catch (error) {
    if (statusCodeOf(error) !== 404) {
      throw failed("inspecting the computers' network", error);
    }
  }
  try {
    await docker.createNetwork(cutNetwork);
  } catch (error) {
    if (statusCodeOf(error) !== 409) {
      throw failed("creating the computers' network", error);
    }
  }
  return cutNetwork.Name;
}
