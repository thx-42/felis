import { arch, hostname, release, totalmem } from "node:os";
import type { PickedFolder, ThisMac } from "@felis/shared";
import {
  app,
  dialog,
  shell,
  systemPreferences,
  type WebContents,
} from "electron";
import { z } from "zod";
import { bridgeChannels } from "../bridge-api.ts";
import { handleBridge, type Signed } from "./bridge-handler.ts";
import { ChosenFolders } from "./chosen-folders.ts";
import { hostReplyTo } from "./host/host-requests.ts";
import type { HostScreen } from "./host/host-screen.ts";
import type { PermissionGuide } from "./host/permission-guide.ts";
import { ImessageSupervisor } from "./imessage-supervisor.ts";
import { opensAtLogin, setOpenAtLogin } from "./login.ts";
import {
  LinkError,
  linkMac,
  loadLink,
  localMacDir,
  macDir,
  macFiles,
} from "./mac-link.ts";
import { NodeService } from "./node-service.ts";

const idSchema = z.string().min(1).max(100);
const permissionSchema = z.enum(["microphone", "screen", "accessibility"]);

/**
 * Réglages › Ce Mac, on the Mac's side (D-196): the page asks, this answers
 * only to the instance's own main frame, and only the person picks folders.
 */
export class ThisMacController {
  readonly #page: WebContents;
  readonly #signed: () => Signed | undefined;
  readonly #node: NodeService;
  /** iMessage through this Mac's Messages app (D-257), only on macOS. */
  readonly #imessage = new ImessageSupervisor();
  readonly #screen: HostScreen;
  readonly #guide: PermissionGuide;
  #localOrigin: string | undefined;
  #folders: ChosenFolders | undefined;
  #machineId: string | null = null;

  constructor(
    page: WebContents,
    signed: () => Signed | undefined,
    screen: HostScreen,
    guide: PermissionGuide,
  ) {
    this.#page = page;
    this.#signed = signed;
    this.#screen = screen;
    this.#node = new NodeService(
      () => void this.#changed(),
      (message) => hostReplyTo(screen, message),
    );
    screen.onChange = () => void this.#changed();
    this.#guide = guide;
    guide.onGranted = () => void this.#changed();
  }

  #generation = 0;

  /**
   * On sign-in: the Mac's link to this instance, and felis-node if linked.
   * This Mac's own instance links itself: there is nothing to choose (D-202).
   */
  async open(origin: string, linkItself = false): Promise<void> {
    const generation = ++this.#generation;
    this.#node.stop();
    this.#imessage.stop();
    this.#localOrigin = linkItself ? origin : undefined;
    const dir = this.#dir(origin);
    this.#folders = new ChosenFolders(macFiles(dir).folders);
    const link = await loadLink(dir);
    if (generation !== this.#generation) return;
    this.#machineId = link?.machineId ?? null;
    if (link !== undefined) this.#startServices(origin, dir);
    else if (linkItself) await this.#link();
  }

  /** How many folders of this Mac are open to the agents. */
  async folderCount(): Promise<number> {
    return (await this.#folders?.list())?.length ?? 0;
  }

  #startServices(origin: string, dir: string): void {
    this.#node.start(origin, dir);
    if (process.platform === "darwin") this.#imessage.start(origin, dir);
  }

  close(): void {
    this.#generation += 1;
    this.#guide.close();
    this.#node.stop();
    this.#imessage.stop();
    this.#folders = undefined;
    this.#machineId = null;
  }

  install(): void {
    this.#handle(bridgeChannels.thisMac, () => this.#state());
    this.#handle(bridgeChannels.link, () => this.#link());
    this.#handle(bridgeChannels.pick, () => this.#pick());
    this.#handle(bridgeChannels.openAtLogin, async (on) => {
      await setOpenAtLogin(z.boolean().parse(on));
      return this.#changed();
    });
    this.#handle(bridgeChannels.drop, (path) =>
      this.#need().pick(z.string().min(1).parse(path)),
    );
    this.#handle(bridgeChannels.attach, async (ticket, projectId) => {
      await this.#need().attach(
        idSchema.parse(ticket),
        idSchema.parse(projectId),
      );
      return this.#changed();
    });
    this.#handle(bridgeChannels.forget, async (projectId) => {
      await this.#need().forget(idSchema.parse(projectId));
      return this.#changed();
    });
    this.#handle(bridgeChannels.permission, async (kind) => {
      if (process.platform === "linux") return;
      await this.#guide.open(permissionSchema.parse(kind));
    });
    this.#handle(bridgeChannels.show, async (projectId) => {
      const path = await this.#need().pathOf(idSchema.parse(projectId));
      if (path !== undefined) await shell.openPath(path);
    });
  }

  #handle(
    channel: string,
    run: (...args: unknown[]) => Promise<unknown>,
  ): void {
    handleBridge(this.#page, this.#signed, channel, run);
  }

  #need(): ChosenFolders {
    if (this.#folders === undefined) throw new LinkError("unreachable");
    return this.#folders;
  }

  #dir(origin: string) {
    const root = app.getPath("userData");
    return this.#localOrigin === origin
      ? localMacDir(root)
      : macDir(root, origin);
  }

  async #link(): Promise<ThisMac> {
    const signed = this.#signed();
    if (signed === undefined) throw new LinkError("unreachable");
    const dir = this.#dir(signed.origin);
    const link = await linkMac({
      dir,
      origin: signed.origin,
      bearer: signed.token,
      computerName: computerName(),
    });
    this.#machineId = link.machineId;
    this.#startServices(signed.origin, dir);
    return this.#changed();
  }

  async #pick(): Promise<PickedFolder | null> {
    const chosen = await dialog.showOpenDialog({
      properties: ["openDirectory", "createDirectory"],
    });
    const path = chosen.filePaths[0];
    if (chosen.canceled || path === undefined) return null;
    return this.#need().pick(path);
  }

  async #state(): Promise<ThisMac> {
    return {
      appVersion: app.getVersion(),
      computerName: computerName(),
      system: {
        version:
          process.platform === "linux" ? release() : process.getSystemVersion(),
        platform: process.platform === "linux" ? "linux" : "darwin",
        arch: arch(),
        memoryBytes: totalmem(),
      },
      machineId: this.#machineId,
      openAtLogin: opensAtLogin(),
      node: this.#node.state,
      folders: (await this.#folders?.list()) ?? [],
      permissions:
        process.platform === "linux"
          ? {
              microphone: "unknown",
              screen: "restricted",
              accessibility: "restricted",
            }
          : {
              microphone: systemPreferences.getMediaAccessStatus("microphone"),
              screen: systemPreferences.getMediaAccessStatus("screen"),
              accessibility: systemPreferences.isTrustedAccessibilityClient(
                false,
              )
                ? "granted"
                : "denied",
            },
      screenSessions: this.#screen.history(),
    };
  }

  /** Tells the page, which redraws Ce Mac. */
  async #changed(): Promise<ThisMac> {
    const state = await this.#state();
    if (!this.#page.isDestroyed()) {
      this.#page.send(bridgeChannels.changed, state);
    }
    return state;
  }
}

/** `MacBook-Air-de-Teo.local` reads `MacBook-Air-de-Teo`. */
function computerName(): string {
  return hostname().replace(/\.local$/, "");
}
