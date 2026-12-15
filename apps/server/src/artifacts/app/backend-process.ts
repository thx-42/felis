import { randomUUID } from "node:crypto";
import type { DatabaseSync } from "node:sqlite";
import {
  getQuickJS,
  type QuickJSContext,
  shouldInterruptAfterDeadline,
} from "quickjs-emscripten";
import { migrate, openAppDatabase, runQuery } from "./backend-database.ts";
import {
  type BackendAnswer,
  type BackendTask,
  backendLimits,
  backendTaskSchema,
} from "./backend-protocol.ts";

/**
 * Around the app's server: what it is given, and how its answer comes out.
 * The task is read from text, never written into the code.
 */
const harness = `import * as app from "app";
const { query, id, task } = globalThis.__felis;
delete globalThis.__felis;
const ask = (how, sql, values) => {
  const answer = JSON.parse(query(JSON.stringify({ how, sql, values })));
  if (answer.error !== undefined) throw new Error(answer.error);
  return JSON.parse(answer.value);
};
const db = Object.freeze({
  all: (sql, ...values) => ask("all", sql, values),
  get: (sql, ...values) => ask("get", sql, values),
  run: (sql, ...values) => ask("run", sql, values),
});
const main = async () => {
  const call = JSON.parse(task);
  if (call === null) return Object.keys(app).filter((name) => typeof app[name] === "function");
  if (!Object.hasOwn(app, call.name) || typeof app[call.name] !== "function") {
    throw new Error("no function " + call.name + " in server.ts");
  }
  return app[call.name](Object.freeze({ db, user: call.user, id }), JSON.parse(call.input));
};
main().then(
  (value) => { globalThis.__answer = JSON.stringify({ value: JSON.stringify(value ?? null) }); },
  (error) => { globalThis.__answer = JSON.stringify({ error: String(error?.message ?? error) }); },
);`;

/** Quiet: what the app's server logs has nowhere to go. */
const quiet = `const log = () => {};
globalThis.console = { log, info: log, warn: log, error: log, debug: log };`;

const rolledBack = "the call's transaction was rolled back: nothing is kept";

/** What felis lends the app's code: its database, and random ids. */
function lend(vm: QuickJSContext, database: DatabaseSync, task: string) {
  const query = vm.newFunction("query", (text) => {
    try {
      // Rolled back under the app's feet (`OR ROLLBACK`): what followed
      // would be written outside the call, even from a thumbnail.
      if (!database.isTransaction) throw new Error(rolledBack);
      const value = runQuery(database, vm.getString(text));
      return vm.newString(JSON.stringify({ value }));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return vm.newString(JSON.stringify({ error: message }));
    }
  });
  const id = vm.newFunction("id", () => vm.newString(randomUUID()));
  const given = vm.newString(task);
  const felis = vm.newObject();
  vm.setProp(felis, "query", query);
  vm.setProp(felis, "id", id);
  vm.setProp(felis, "task", given);
  vm.setProp(vm.global, "__felis", felis);
  for (const handle of [query, id, given, felis]) handle.dispose();
}

/** Runs code in the sandbox; its own failure comes back as words. */
function evaluate(vm: QuickJSContext): string | undefined {
  const runtime = vm.runtime;
  for (const [code, name] of [
    [quiet, "quiet.js"],
    [harness, "felis.js"],
  ] as const) {
    const result = vm.evalCode(code, name, { type: "module" });
    if (result.error) {
      const error = vm.dump(result.error) as { message?: string };
      result.error.dispose();
      return error.message ?? "server.ts does not start";
    }
    result.value.dispose();
  }
  const jobs = runtime.executePendingJobs();
  if (jobs.error) {
    const error = vm.dump(jobs.error) as { message?: string };
    jobs.error.dispose();
    return error.message ?? "server.ts failed";
  }
  return undefined;
}

async function runCode(
  database: DatabaseSync,
  task: BackendTask,
): Promise<Omit<BackendAnswer, "id">> {
  const runtime = (await getQuickJS()).newRuntime();
  runtime.setMemoryLimit(backendLimits.memoryBytes);
  runtime.setMaxStackSize(1_000_000);
  runtime.setInterruptHandler(
    shouldInterruptAfterDeadline(
      Date.now() + (task.codeMs ?? backendLimits.codeMs),
    ),
  );
  runtime.setModuleLoader((name) =>
    name === "app" ? task.server : { error: new Error(`no module ${name}`) },
  );
  const vm = runtime.newContext();
  try {
    lend(vm, database, JSON.stringify(task.call));
    const failure = evaluate(vm);
    if (failure !== undefined) return { error: failure };
    const handle = vm.getProp(vm.global, "__answer");
    const text: unknown = vm.dump(handle);
    handle.dispose();
    if (typeof text !== "string") {
      return { error: "server.ts did not answer in time" };
    }
    const answer = JSON.parse(text) as Omit<BackendAnswer, "id">;
    const sent = answer.value ?? answer.error ?? "";
    if (Buffer.byteLength(sent) > backendLimits.outputBytes) {
      return { error: "the answer is too large" };
    }
    return answer;
  } finally {
    vm.dispose();
    runtime.dispose();
  }
}

/** A call is one transaction: whole, or not at all. */
async function perform(task: BackendTask): Promise<Omit<BackendAnswer, "id">> {
  const database = openAppDatabase(task.file);
  try {
    database.exec("BEGIN IMMEDIATE");
    migrate(database, task.migrations);
    const answer = await runCode(database, task);
    database.setAuthorizer(null);
    if (!database.isTransaction) return { error: answer.error ?? rolledBack };
    const kept = !task.dry && answer.error === undefined;
    database.exec(kept ? "COMMIT" : "ROLLBACK");
    return answer;
  } catch (error) {
    // Closing the database drops the transaction left open.
    return { error: error instanceof Error ? error.message : String(error) };
  } finally {
    database.close();
  }
}

process.on("message", async (message: unknown) => {
  const task = backendTaskSchema.parse(message);
  const answer: BackendAnswer = { id: task.id, ...(await perform(task)) };
  process.send?.(answer);
});
// felis is gone: nobody is left to answer.
process.on("disconnect", () => process.exit(0));
