import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import { z } from "zod";

/** Encrypts with the Mac keychain in the app (Electron `safeStorage`). */
export type Cipher = {
  encrypt(plain: string): Buffer;
  decrypt(sealed: Buffer): string;
};

const instanceSchema = z.object({
  origin: z.url(),
  lastUsedAt: z.number(),
  /** The session token, sealed by the keychain, in base64. */
  sealedToken: z.string().optional(),
});
const fileSchema = z.object({
  current: z.url().optional(),
  instances: z.array(instanceSchema).default([]),
});
type InstancesFile = z.infer<typeof fileSchema>;

export type Instance = {
  origin: string;
  lastUsedAt: number;
  signedIn: boolean;
};

/** The instances this Mac has used, kept in the app's data folder. */
export class InstanceStore {
  readonly #path: string;
  readonly #cipher: Cipher | undefined;

  /** Changes run one after the other: each reads what the last one wrote. */
  #changes: Promise<unknown> = Promise.resolve();

  constructor(path: string, cipher: Cipher | undefined) {
    this.#path = path;
    this.#cipher = cipher;
  }

  async #read(): Promise<InstancesFile> {
    let text: string;
    try {
      text = await readFile(this.#path, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        return { instances: [] };
      }
      throw error;
    }
    return fileSchema.parse(JSON.parse(text));
  }

  async #write(file: InstancesFile): Promise<void> {
    await mkdir(dirname(this.#path), { recursive: true });
    const temporary = `${this.#path}.tmp`;
    await writeFile(temporary, JSON.stringify(file, null, 2), { mode: 0o600 });
    await rename(temporary, this.#path);
  }

  #change(edit: (file: InstancesFile) => InstancesFile): Promise<void> {
    const done = this.#changes.then(async () =>
      this.#write(edit(await this.#read())),
    );
    // The caller has the failure; the next change still runs.
    this.#changes = done.catch(() => undefined);
    return done;
  }

  /** Most recently used first. */
  async list(): Promise<Instance[]> {
    const file = await this.#read();
    return file.instances
      .toSorted((a, b) => b.lastUsedAt - a.lastUsedAt)
      .map(({ origin, lastUsedAt, sealedToken }) => ({
        origin,
        lastUsedAt,
        signedIn: sealedToken !== undefined,
      }));
  }

  /** The instance opened last, with its token, if it is still signed in. */
  async current(): Promise<{ origin: string; token: string } | undefined> {
    const { current: origin } = await this.#read();
    if (origin === undefined) return undefined;
    const token = await this.token(origin);
    return token === undefined ? undefined : { origin, token };
  }

  /** The token kept for an instance, if it is still signed in. */
  async token(origin: string): Promise<string | undefined> {
    const file = await this.#read();
    const entry = file.instances.find((item) => item.origin === origin);
    if (!this.#cipher || entry?.sealedToken === undefined) return undefined;
    return this.#cipher.decrypt(Buffer.from(entry.sealedToken, "base64"));
  }

  /** Remembers a signed-in instance and makes it the current one. */
  signIn(origin: string, token: string, now = Date.now()): Promise<void> {
    return this.#change((file) => {
      const sealedToken = this.#cipher?.encrypt(token).toString("base64");
      const others = file.instances.filter((item) => item.origin !== origin);
      return {
        current: origin,
        instances: [
          ...others,
          { origin, lastUsedAt: now, ...(sealedToken ? { sealedToken } : {}) },
        ],
      };
    });
  }

  /** Forgets the token (signed out or refused by the server); keeps the address. */
  signOut(origin: string): Promise<void> {
    return this.#change((file) => {
      const instances = file.instances.map((item) => {
        if (item.origin !== origin) return item;
        const { sealedToken: _forgotten, ...kept } = item;
        return kept;
      });
      return { ...file, instances };
    });
  }
}
