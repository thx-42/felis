import { DriverError } from "./docker-runtime.ts";

/** Only lowercase letters, digits and dashes, so names stay safe for Docker. */
export const COMPUTER_ID_PATTERN = /^[a-z0-9-]{1,64}$/;

export const COMPUTER_LABEL = "felis.computer";

const prefix = "felis-computer-";

export function isValidComputerId(id: string): boolean {
  return COMPUTER_ID_PATTERN.test(id);
}

export function assertComputerId(id: string): void {
  if (!isValidComputerId(id)) {
    throw new DriverError(
      "NOT_FOUND",
      `Invalid computer "${id}": the id must have 1 to 64 characters among a-z, 0-9 and -`,
    );
  }
}

export function containerName(id: string): string {
  assertComputerId(id);
  return prefix + id;
}

/** What its agents share; the home of its only user before the seats. */
export function volumeName(id: string): string {
  return containerName(id);
}

/** The seats of its agents: their homes and their MCP servers' (D-241). */
export function seatsVolumeName(id: string): string {
  return `${containerName(id)}-seats`;
}

/** The MCP home of before the seats: read only to hand its sessions down. */
export function mcpVolumeName(id: string): string {
  return `${containerName(id)}-mcp`;
}

export function computerLabels(id: string): Record<string, string> {
  assertComputerId(id);
  return { [COMPUTER_LABEL]: id };
}
