import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { ComputerAccess } from "./access.ts";

/**
 * A computer for tests: real bash and real files, in a folder per agent under
 * `root`, without Docker.
 */
export function folderComputers(root: string): ComputerAccess & {
  calls: string[];
} {
  const calls: string[] = [];
  const home = (agentId: string) => resolve(root, agentId);
  const inside = (agentId: string, path: string) =>
    resolve(home(agentId), path);
  return {
    calls,
    async exec(agentId, { command, cwd }) {
      calls.push(command);
      const started = Date.now();
      await mkdir(home(agentId), { recursive: true });
      const child = spawn("bash", ["-c", command], {
        cwd: inside(agentId, cwd ?? "."),
        // Nothing of the test's environment, such as a real provider's key.
        env: { PATH: process.env.PATH, HOME: home(agentId) },
      });
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      const exitCode = await new Promise<number>((done) =>
        child.on("close", (code) => done(code ?? 1)),
      );
      const durationMs = Date.now() - started;
      return {
        exitCode,
        stdout,
        stderr,
        truncated: false,
        timedOut: false,
        durationMs,
      };
    },
    async readFile(agentId, { path, maxBytes, encoding }) {
      const bytes = await readFile(inside(agentId, path));
      const content = bytes.subarray(0, maxBytes).toString(encoding ?? "utf8");
      return { content, truncated: bytes.length > maxBytes };
    },
    async writeFile(agentId, { path, content }) {
      const target = inside(agentId, path);
      await mkdir(dirname(target), { recursive: true });
      await writeFile(target, content);
      return { bytes: Buffer.byteLength(content) };
    },
  };
}
