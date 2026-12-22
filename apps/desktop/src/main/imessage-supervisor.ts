import { execFile } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";
import {
  chatDbPath,
  createImessageBridgeLoop,
  type FetchFn,
  type ReadRows,
} from "./imessage-bridge.ts";
import { logger } from "./log.ts";
import { macFiles } from "./mac-link.ts";

/** The newest message row, where a new bridge starts so it replays no history. */
export async function latestRowId(db: string): Promise<number> {
  const query = "SELECT COALESCE(MAX(ROWID), 0) AS rowId FROM message";
  const { stdout } = await promisify(execFile)("sqlite3", [
    "-readonly",
    "-json",
    db,
    query,
  ]);
  const rows = z
    .array(z.object({ rowId: z.coerce.number().int().nonnegative() }))
    .parse(JSON.parse(stdout.trim() || "[]"));
  return rows[0]?.rowId ?? 0;
}

type Loop = ReturnType<typeof createImessageBridgeLoop>;

const cursorFile = (dir: string, id: string) =>
  join(dir, `imessage-${encodeURIComponent(id)}.cursor`);

/** Where a bridge resumes: its saved row, or the newest one on a first run. */
async function startingRow(
  dir: string,
  id: string,
  latest: () => Promise<number>,
): Promise<number> {
  const saved = await readFile(cursorFile(dir, id), "utf8").catch(() => "");
  const parsed = z.coerce.number().int().nonnegative().safeParse(saved.trim());
  if (saved.trim() !== "" && parsed.success) return parsed.data;
  return latest();
}

/**
 * Runs one iMessage bridge per connection the instance gives this Mac, and
 * follows connections added, paused or removed in the settings.
 */
export class ImessageSupervisor {
  readonly #loops = new Map<string, Loop>();
  readonly #doFetch: FetchFn;
  readonly #latest: () => Promise<number>;
  readonly #readRows: ReadRows | undefined;
  #timer: NodeJS.Timeout | undefined;
  #syncing = false;

  constructor(
    deps: {
      fetch?: FetchFn;
      latest?: () => Promise<number>;
      readRows?: ReadRows;
    } = {},
  ) {
    this.#readRows = deps.readRows;
    this.#doFetch = deps.fetch ?? fetch;
    this.#latest = deps.latest ?? (() => latestRowId(chatDbPath()));
  }

  #generation = 0;

  start(origin: string, dir: string, everyMs = 30_000): void {
    this.stop();
    const generation = this.#generation;
    const sync = () => void this.#sync(origin, dir, generation);
    sync();
    this.#timer = setInterval(sync, everyMs);
    this.#timer.unref();
  }

  stop(): void {
    this.#generation += 1;
    // A sync still in flight belongs to the old generation: it blocks nothing.
    this.#syncing = false;
    clearInterval(this.#timer);
    this.#timer = undefined;
    for (const loop of this.#loops.values()) loop.stop();
    this.#loops.clear();
  }

  get running(): string[] {
    return [...this.#loops.keys()];
  }

  async #sync(origin: string, dir: string, generation: number): Promise<void> {
    if (this.#syncing || generation !== this.#generation) return;
    this.#syncing = true;
    try {
      await this.syncOnce(origin, dir, generation);
    } catch (error: unknown) {
      logger.warn({ err: error }, "could not list iMessage connections");
    } finally {
      if (generation === this.#generation) this.#syncing = false;
    }
  }

  async syncOnce(
    origin: string,
    dir: string,
    generation = this.#generation,
  ): Promise<void> {
    const token = (await readFile(macFiles(dir).token, "utf8")).trim();
    if (generation !== this.#generation) return;
    const response = await this.#doFetch(
      new URL("/gateway/imessage", origin).toString(),
      { headers: { authorization: `Bearer ${token}` } },
    );
    if (generation !== this.#generation) return;
    if (!response.ok) throw new Error(`list HTTP ${response.status}`);
    const ids = z.array(z.string()).parse(await response.json());
    if (generation !== this.#generation) return;
    for (const [id, loop] of this.#loops) {
      if (ids.includes(id)) continue;
      loop.stop();
      this.#loops.delete(id);
    }
    for (const id of ids) {
      if (this.#loops.has(id)) continue;
      const since = await startingRow(dir, id, this.#latest);
      if (generation !== this.#generation) return;
      const loop = createImessageBridgeLoop({
        origin,
        connectionId: id,
        machineToken: token,
        sinceRowId: since,
        fetch: this.#doFetch,
        ...(this.#readRows ? { readRows: this.#readRows } : {}),
        onCursor: (row) =>
          void writeFile(cursorFile(dir, id), String(row)).catch(
            (error: unknown) =>
              logger.warn({ err: error }, "could not save iMessage cursor"),
          ),
      });
      this.#loops.set(id, loop);
      loop.start();
    }
  }
}
