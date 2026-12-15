import type { VmSize } from "@felis/shared";

/** What a new server needs: its size and place, and how felis will reach it. */
export type VmCreateInput = {
  /** A valid host name (RFC 1123). */
  name: string;
  size: string;
  region?: string | undefined;
  /** The OpenSSH public line of the key felis connects with. */
  sshPublicKey: string;
  /** The OpenSSH public line of the host key felis generated (D-149). */
  hostKey: string;
  /** The cloud-init document, for providers that run it. */
  userData: string;
};

/** A created server; `host` stays null until the provider gives it an address. */
export type VmServer = { externalId: string; host: string | null };

/** Where a server stands, as its provider reports it. */
export type VmStatus = {
  state: "starting" | "running" | "stopped";
  host: string | null;
};

/**
 * A VM provider, as felis uses it (D-149): every server it creates ends up
 * an SSH machine. Each call resolves the account's key only for itself.
 */
export type VmProvider = {
  /** The sizes offered, with their prices by region. */
  sizes(): Promise<VmSize[]>;
  create(input: VmCreateInput): Promise<VmServer>;
  /** Finds a server by the unique name felis gave it, if it still exists. */
  find?(name: string): Promise<VmServer | undefined>;
  status(externalId: string): Promise<VmStatus>;
  stop(externalId: string): Promise<void>;
  resume(externalId: string): Promise<void>;
  remove(externalId: string): Promise<void>;
  /** A disk image that outlives the server. */
  snapshot(externalId: string): Promise<{ imageId: string }>;
  createFromImage(
    input: VmCreateInput & { imageId: string },
  ): Promise<VmServer>;
  /** Deletes a disk image, once a server woke from it. */
  removeImage(imageId: string): Promise<void>;
};
